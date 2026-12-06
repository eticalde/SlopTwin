import csv
import json
import math
import re
import sys
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path
from statistics import median

from fetch import ZONES

ROOT = Path(__file__).resolve().parents[2]
IMIV = ROOT / "data" / "imiv"
RAW = ROOT / "data" / "raw"
CALLES_OSM = "osm_roads.json"
NETWORKS = {
    "conchali": ROOT / "apps/front/public/data/network.json",
    "santa-lucia": ROOT / "apps/front/public/data/areas/santa-lucia/network.json",
    "el-cortijo": ROOT / "apps/front/public/data/areas/el-cortijo/network.json",
}

# Abreviaturas que usan las consultoras, a la forma de OSM.
EXPAND = {
    "av": "avenida", "avda": "avenida", "avd": "avenida", "pdte": "presidente", "pte": "presidente",
    "gral": "general", "gnral": "general", "sta": "santa", "sto": "santo", "stgo": "santiago",
    "pje": "pasaje", "psje": "pasaje", "cnel": "coronel", "cap": "capitan", "dr": "doctor",
    "mons": "monsenor", "fco": "francisco", "jose": "jose", "ma": "maria", "vicuna": "vicuna",
}
DROP = {"avenida", "calle", "pasaje", "de", "del", "la", "las", "los", "el", "y", "caletera", "lateral"}
ALIAS = {"alameda": "libertador bernardo o higgins"}
# Letras que necesita alguna palabra del nombre para identificar la calle: «Calle G» o «Pasaje 1» no las tienen.
MIN_LETRAS_NOMBRE = 2

# Acceso numérico sin leyenda en su informe ni convención en convenciones_acceso.csv: se lee con la numeración más común de los IMIV.
ACCESO_NUMERICO_TO_LETRA = {"1": "N", "2": "S", "3": "P", "4": "O"}
# Hacia dónde queda el acceso visto desde el cruce, en (este, norte).
SIDE = {"N": (0, 1), "S": (0, -1), "P": (-1, 0), "O": (1, 0)}

M_LAT = 111_320.0

# Candidatos a menos de esta distancia entre sí son una sola esquina, como las calzadas dobles.
RADIO_CRUCE_M = 100
# Lejos del ancla lo más probable es un homónimo.
DISTANCIA_MAX_ANCLA_M = 2500
# Cruces seguros que necesita un informe para elegir sus cruces ambiguos cerca de ellos y no del catálogo.
MIN_CRUCES_ANCLA = 2
# Columnas que deben coincidir en todas las filas para que dos informes traigan la misma medición de un cruce.
CAMPOS_CONTEO = ("fecha", "dia_tipo", "hora_inicio", "minutos", "movimiento", "acceso", "veh", "veh_eq")


@dataclass(frozen=True)
class Ubicacion:
    punto: tuple[float, float] | None
    metodo: str
    confianza: str
    calles: list[str]
    # Las calles del cruce también se tocan lejos del punto elegido.
    ambiguo: bool = False

    @property
    def segura(self) -> bool:
        """Ubicada por el nodo que comparten las dos calles, en un solo lugar."""
        return self.metodo == "nodo_osm" and not self.ambiguo


def tokens(name: str) -> list[str]:
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"[^a-z0-9 ]", " ", text.replace(".", ". "))
    words = [EXPAND.get(w, w) for w in text.split()]
    joined = " ".join(words)
    for short, full in ALIAS.items():
        joined = re.sub(rf"\b{short}\b", full, joined)
    kept = [w for w in joined.split() if w not in DROP]
    return kept


def es_generico(palabras: list[str]) -> bool:
    return not any(sum(not c.isdigit() for c in w) >= MIN_LETRAS_NOMBRE for w in palabras)


def same_street(count_name: str, osm_name: str) -> float:
    a, b = tokens(count_name), tokens(osm_name)
    if es_generico(a) or es_generico(b):
        return 0.0
    # Iniciales como «A. Vespucio» calzan con cualquier palabra que empiece igual.
    full = [w for w in a if len(w) > 1]
    initials = [w for w in a if len(w) == 1]
    if full and all(w in b for w in full) and all(any(x.startswith(i) for x in b) for i in initials):
        return 1.0
    if all(w in a for w in b if len(w) > 1):
        return 0.95
    return SequenceMatcher(None, " ".join(a), " ".join(b)).ratio()


def meters(a, b, lat0):
    dx = (a[0] - b[0]) * M_LAT * math.cos(math.radians(lat0))
    dy = (a[1] - b[1]) * M_LAT
    return math.hypot(dx, dy)


def load_ways(area):
    data = json.load(open(RAW / area / CALLES_OSM))
    ways = []
    for el in data["elements"]:
        name = el.get("tags", {}).get("name")
        if el.get("type") == "way" and name and el.get("geometry"):
            pts = [(p["lon"], p["lat"]) for p in el["geometry"]]
            ways.append({"name": name, "pts": pts})
    return ways


def report_points(zona):
    """Coordenadas del proyecto de cada informe, según el catálogo."""
    catalog = {}
    for row in csv.DictReader(open(IMIV / "catalogo.csv", encoding="utf-8")):
        if row["lat"] and row["lon"]:
            catalog[(row["nombre"], row["fecha"])] = (float(row["lon"]), float(row["lat"]))
    points = {}
    for row in csv.DictReader(open(IMIV / f"archivos_{zona}.csv", encoding="utf-8")):
        folder = row["archivo"].split("/")[1]
        if folder not in points and (row["informe"], row["fecha"]) in catalog:
            points[folder] = catalog[(row["informe"], row["fecha"])]
    return points


def street_parts(cruce: str) -> list[str]:
    parts = re.split(r"\s*/\s*|\s+con\s+|\s*-\s*|\s+y\s+", cruce, flags=re.I)
    kept = [p.strip() for p in parts if len(p.strip()) > 2]
    return kept


def candidates(ways, name):
    scored = [(same_street(name, w["name"]), w) for w in ways]
    best = max((s for s, _ in scored), default=0)
    if best < 0.85:
        return []
    chosen = [w for s, w in scored if s >= best - 0.02]
    return chosen


def junctions(ways_a, ways_b, lat0):
    """Puntos donde se tocan dos calles: nodo compartido, o el par de vértices más cercano."""
    shared = []
    nodes_b = {(round(x, 6), round(y, 6)) for w in ways_b for x, y in w["pts"]}
    for w in ways_a:
        for x, y in w["pts"]:
            if (round(x, 6), round(y, 6)) in nodes_b:
                shared.append((x, y))
    if shared:
        return shared, "nodo_osm", "alta"
    best, pair = 1e9, None
    for wa in ways_a:
        for pa in wa["pts"]:
            for wb in ways_b:
                for pb in wb["pts"]:
                    d = meters(pa, pb, lat0)
                    if d < best:
                        best, pair = d, (pa, pb)
    if pair and best <= 40:
        mid = ((pair[0][0] + pair[1][0]) / 2, (pair[0][1] + pair[1][1]) / 2)
        return [mid], "vertice_cercano", "media"
    return [], "", ""


def locate(cruce, ways, anchor, lat0) -> Ubicacion:
    """Ubica un cruce en las calles OSM; entre varios candidatos elige el más cercano al ancla.

    Args:
        cruce: nombre del cruce en el informe, como «Vespucio - San Martín».
        ways: calles OSM con nombre de la zona.
        anchor: punto (lon, lat) de referencia, o None si no hay.
        lat0: latitud para pasar grados a metros.

    Returns:
        La ubicación, con `metodo=sin_ubicar` y sin punto si no se encuentra.
    """
    parts = street_parts(cruce)
    found = [(p, candidates(ways, p)) for p in parts]
    found = [(p, c) for p, c in found if c]
    for i in range(len(found)):
        for j in range(i + 1, len(found)):
            points, metodo, confianza = junctions(found[i][1], found[j][1], lat0)
            if not points:
                continue
            if anchor:
                points.sort(key=lambda p: meters(p, anchor, lat0))
                if meters(points[0], anchor, lat0) > DISTANCIA_MAX_ANCLA_M:
                    continue
            ambiguo = any(meters(p, points[0], lat0) > RADIO_CRUCE_M for p in points)
            return Ubicacion(points[0], metodo, confianza, [found[i][0], found[j][0]], ambiguo)
    return Ubicacion(None, "sin_ubicar", "", [p for p, _ in found])


def ancla(informe, cruce, informe_to_seguras, informe_to_catalogo):
    """Punto desde el que se elige entre los candidatos de un cruce.

    Args:
        informe: carpeta del informe.
        cruce: nombre del cruce, que no cuenta para su propia ancla.
        informe_to_seguras: por informe, el punto de cada cruce ubicado con seguridad.
        informe_to_catalogo: punto del proyecto de cada informe según el catálogo.

    Returns:
        La mediana de los otros cruces seguros del informe si hay al menos MIN_CRUCES_ANCLA;
        si no, el punto del catálogo, o None si el informe no lo tiene.
    """
    otros = [p for c, p in informe_to_seguras.get(informe, {}).items() if c != cruce]
    if len(otros) >= MIN_CRUCES_ANCLA:
        return (median(p[0] for p in otros), median(p[1] for p in otros))
    return informe_to_catalogo.get(informe)


def compartir_mediciones(pair_to_ubicacion, pair_to_ancla, rows, lat0):
    """Da a un cruce medido con los mismos conteos en varios informes una sola ubicación.

    Gana la del informe cuyo cruce queda más cerca de su propia ancla.

    Args:
        pair_to_ubicacion: ubicación de cada (informe, cruce); se modifica en el lugar.
        pair_to_ancla: ancla con que se ubicó cada (informe, cruce).
        rows: filas de conteos de la zona.
        lat0: latitud para pasar grados a metros.
    """
    pair_to_filas = defaultdict(list)
    for r in rows:
        pair_to_filas[(r["informe"], r["cruce"])].append(tuple(r[c] for c in CAMPOS_CONTEO))
    medicion_to_pairs = defaultdict(list)
    for (informe, cruce), filas in sorted(pair_to_filas.items()):
        medicion_to_pairs[(cruce, tuple(sorted(filas)))].append((informe, cruce))

    def distancia_ancla(pair):
        punto, anchor = pair_to_ubicacion[pair].punto, pair_to_ancla[pair]
        return meters(punto, anchor, lat0) if anchor else math.inf

    for pairs in medicion_to_pairs.values():
        ubicados = [p for p in pairs if pair_to_ubicacion[p].punto]
        if len(pairs) < 2 or not ubicados:
            continue
        mejor = min(ubicados, key=distancia_ancla)
        for p in pairs:
            pair_to_ubicacion[p] = pair_to_ubicacion[mejor]


def approach_segment(point, side, streets, segments, lat0):
    """Tramo de la red que entra al cruce desde ese lado."""
    sx, sy = SIDE[side]
    best, best_id = 0.0, None
    for seg in segments:
        c = seg["coords"]
        pts = list(zip(c[0::2], c[1::2]))
        dists = [meters(p, point, lat0) for p in pts]
        i = min(range(len(pts)), key=dists.__getitem__)
        if dists[i] > 35:
            continue
        # Vértice anterior al cruce en el sentido de circulación del tramo.
        if i == 0:
            continue
        prev = pts[max(0, i - 2)] if dists[i] < 5 and i >= 2 else pts[i - 1]
        vx = (prev[0] - point[0]) * math.cos(math.radians(lat0))
        vy = prev[1] - point[1]
        norm = math.hypot(vx, vy)
        if norm == 0:
            continue
        align = (vx * sx + vy * sy) / norm
        if align < 0.6:
            continue
        name_bonus = 0.3 if any(same_street(s, seg.get("name") or "") >= 0.85 for s in streets) else 0
        score = align + name_bonus - dists[i] / 200
        if score > best:
            best, best_id = score, seg["id"]
    return best_id


def main(zonas):
    for zona in zonas:
        if not (RAW / zona / CALLES_OSM).exists():
            print(
                f"{zona}: se omite, falta data/raw/{zona}/{CALLES_OSM}. Bájalo con "
                f"bash apps/front/scripts/fetch_raw.sh {zona}"
            )
            continue
        rows = list(csv.DictReader(open(IMIV / f"conteos_{zona}.csv", encoding="utf-8")))
        ways = load_ways(zona)
        informe_to_catalogo = report_points(zona)
        segments = json.load(open(NETWORKS[zona]))["segments"]
        lat0 = sum(p[1] for w in ways for p in w["pts"][:1]) / max(1, len(ways))

        pairs = sorted({(r["informe"], r["cruce"]) for r in rows})
        accesos = defaultdict(set)
        for r in rows:
            if r["acceso"]:
                accesos[(r["informe"], r["cruce"])].add(ACCESO_NUMERICO_TO_LETRA.get(r["acceso"], r["acceso"]))

        pair_to_ubicacion = {
            (informe, cruce): locate(cruce, ways, informe_to_catalogo.get(informe), lat0) for informe, cruce in pairs
        }
        informe_to_seguras = defaultdict(dict)
        for (informe, cruce), ubicacion in pair_to_ubicacion.items():
            if ubicacion.segura:
                informe_to_seguras[informe][cruce] = ubicacion.punto
        pair_to_ancla = {
            (informe, cruce): ancla(informe, cruce, informe_to_seguras, informe_to_catalogo)
            for informe, cruce in pairs
        }
        for pair, ubicacion in pair_to_ubicacion.items():
            if not ubicacion.segura:
                pair_to_ubicacion[pair] = locate(pair[1], ways, pair_to_ancla[pair], lat0)
        compartir_mediciones(pair_to_ubicacion, pair_to_ancla, rows, lat0)

        cruces_out, accesos_out = [], []
        for informe, cruce in pairs:
            ubicacion = pair_to_ubicacion[(informe, cruce)]
            point = ubicacion.punto
            cruces_out.append({
                "informe": informe,
                "cruce": cruce,
                "lon": f"{point[0]:.6f}" if point else "",
                "lat": f"{point[1]:.6f}" if point else "",
                "metodo": ubicacion.metodo,
                "confianza": ubicacion.confianza,
            })
            if not point:
                continue
            for side in sorted(accesos[(informe, cruce)]):
                if side not in SIDE:
                    continue
                seg = approach_segment(point, side, ubicacion.calles, segments, lat0)
                accesos_out.append({
                    "informe": informe, "cruce": cruce, "acceso": side, "segmento": seg or "",
                })

        with open(IMIV / f"cruces_{zona}.csv", "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=["informe", "cruce", "lon", "lat", "metodo", "confianza"])
            writer.writeheader()
            writer.writerows(cruces_out)
        with open(IMIV / f"accesos_{zona}.csv", "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=["informe", "cruce", "acceso", "segmento"])
            writer.writeheader()
            writer.writerows(accesos_out)

        located = sum(1 for c in cruces_out if c["lon"])
        assigned = sum(1 for a in accesos_out if a["segmento"])
        print(f"{zona}: {located} de {len(cruces_out)} cruces ubicados, {assigned} de {len(accesos_out)} accesos con tramo")


if __name__ == "__main__":
    main(sys.argv[1:] or list(ZONES))
