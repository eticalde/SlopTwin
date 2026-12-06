import json
import math
from pathlib import Path

RADIO_PLAZA_M = 400
AREA_MIN_PLAZA_M2 = 450
META_VERDE_M2_HAB = 10
RESIDENCIAL = {"house", "apartments", "residential", "detached", "terrace"}
FUENTE_CNDU = "Estándar CNDU, medido por el INE en el SIEDU"


class Plano:
    def __init__(self, lat0):
        self.kx = 111_320 * math.cos(math.radians(lat0))
        self.ky = 110_540

    def xy(self, punto):
        return punto[0] * self.kx, punto[1] * self.ky


def area_m2(puntos):
    total = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(puntos, puntos[1:] + puntos[:1]))
    return abs(total) / 2


def lados(puntos):
    return list(zip(puntos, puntos[1:] + puntos[:1]))


def adentro(p, segmentos):
    """Prueba par-impar; sirve también para un límite dado como segmentos sueltos."""
    x, y = p
    dentro = False
    for (x0, y0), (x1, y1) in segmentos:
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            dentro = not dentro
    return dentro


def distancia_a_segmento(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    largo2 = dx * dx + dy * dy
    t = 0.0 if largo2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / largo2))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)


def distancia_a_poligono(p, puntos):
    segmentos = lados(puntos)
    if adentro(p, segmentos):
        return 0.0
    return min(distancia_a_segmento(p, a, b) for a, b in segmentos)


class Bienestar:
    """Áreas verdes, edificios y paraderos de la comuna, precalculados para medir cada proyecto."""

    def __init__(self, ruta_osm, ruta_limite, ruta_paraderos, poblacion, fuente_poblacion, valor_tiempo):
        self.poblacion = poblacion
        self.fuente_poblacion = fuente_poblacion
        self.valor_tiempo = valor_tiempo
        osm = json.loads(Path(ruta_osm).read_text())["elements"]
        nodos = {e["id"]: (e["lon"], e["lat"]) for e in osm if e["type"] == "node" and "lon" in e}
        limite = json.loads(Path(ruta_limite).read_text())["features"][0]["geometry"]["coordinates"]
        self.plano = Plano(limite[0][0][1])
        segmentos = [(self.plano.xy(a), self.plano.xy(b)) for linea in limite for a, b in zip(linea, linea[1:])]

        verdes, edificios = [], []
        for e in osm:
            etiquetas = e.get("tags", {})
            es_verde = etiquetas.get("leisure") == "park" or etiquetas.get("landuse") == "recreation_ground"
            es_residencial = etiquetas.get("building") in RESIDENCIAL
            if not (es_verde or es_residencial):
                continue
            if "geometry" in e:
                lonlat = [(g["lon"], g["lat"]) for g in e["geometry"]]
            else:
                lonlat = [nodos[n] for n in e.get("nodes", []) if n in nodos]
            if len(lonlat) < 3:
                continue
            puntos = [self.plano.xy(p) for p in lonlat]
            centro = (sum(p[0] for p in puntos) / len(puntos), sum(p[1] for p in puntos) / len(puntos))
            if not adentro(centro, segmentos):
                continue
            if es_verde:
                area = area_m2(puntos)
                if area >= AREA_MIN_PLAZA_M2:
                    verdes.append(puntos)
                    continue
            if es_residencial:
                lon = sum(p[0] for p in lonlat) / len(lonlat)
                lat = sum(p[1] for p in lonlat) / len(lonlat)
                edificios.append({"xy": centro, "lonlat": (round(lon, 6), round(lat, 6))})

        self.verde_m2 = sum(area_m2(v) for v in verdes)
        for edificio in edificios:
            edificio["cerca"] = any(distancia_a_poligono(edificio["xy"], v) <= RADIO_PLAZA_M for v in verdes)
        self.edificios = edificios
        paraderos = json.loads(Path(ruta_paraderos).read_text())["stops"]
        self.paraderos = [self.plano.xy((s["lon"], s["lat"])) for s in paraderos]
        cerca = sum(e["cerca"] for e in edificios)
        print(f"Bienestar: {len(verdes)} áreas verdes ({self.verde_m2 / 1e4:.1f} ha), {cerca}/{len(edificios)} edificios cerca")

    def medir(self, poligono, area_verde_m2, veh_h_adicionales):
        puntos = [self.plano.xy(p) for p in poligono]
        kpis = []
        ganan = []
        if area_verde_m2:
            antes = self.verde_m2 / self.poblacion
            despues = (self.verde_m2 + area_verde_m2) / self.poblacion
            kpis.append(
                {
                    "id": "area_verde",
                    "nombre": "Área verde por habitante",
                    "antes": round(antes, 1),
                    "despues": round(despues, 1),
                    "unidad": "m²/hab",
                    "meta": f"{META_VERDE_M2_HAB} m²/hab",
                    "fuente": f"Áreas verdes OSM de {AREA_MIN_PLAZA_M2} m² o más dentro de la comuna; {self.fuente_poblacion}. {FUENTE_CNDU}",
                }
            )
            ganan = [e for e in self.edificios if not e["cerca"] and distancia_a_poligono(e["xy"], puntos) <= RADIO_PLAZA_M]
            cerca = sum(e["cerca"] for e in self.edificios)
            total = len(self.edificios)
            kpis.append(
                {
                    "id": "cercania_verde",
                    "nombre": f"Edificios residenciales a {RADIO_PLAZA_M} m o menos de un área verde",
                    "antes": round(100 * cerca / total, 1),
                    "despues": round(100 * (cerca + len(ganan)) / total, 1),
                    "unidad": "%",
                    "meta": f"{RADIO_PLAZA_M} m a una plaza",
                    "fuente": f"{total} edificios OSM con etiqueta residencial, distancia en línea recta. {FUENTE_CNDU}",
                }
            )
            kpis.append(
                {
                    "id": "ganan_acceso",
                    "nombre": f"Edificios que pasan a tener un área verde a {RADIO_PLAZA_M} m o menos",
                    "antes": 0,
                    "despues": len(ganan),
                    "unidad": "edificios",
                    "meta": "Más es mejor",
                    "fuente": "Edificios OSM con etiqueta residencial; OSM no tiene todas las casas",
                }
            )
        paraderos = sum(distancia_a_poligono(p, puntos) <= RADIO_PLAZA_M for p in self.paraderos)
        kpis.append(
            {
                "id": "paraderos",
                "nombre": f"Paraderos de bus a {RADIO_PLAZA_M} m o menos",
                "antes": None,
                "despues": paraderos,
                "unidad": "paraderos",
                "meta": "Por calibrar",
                "fuente": "GTFS DTPM, distancia en línea recta al terreno",
            }
        )
        valor_tiempo = self.valor_tiempo
        valor_texto = f"{valor_tiempo.valor_h:,}".replace(",", ".")
        kpis.append(
            {
                "id": "tiempo",
                "nombre": "Costo del tiempo que pierden los que ya circulan, en las puntas",
                "antes": None,
                "despues": round(max(veh_h_adicionales, 0) * valor_tiempo.valor_h),
                "unidad": f"{valor_tiempo.moneda} por día laboral, como mínimo",
                "meta": "Lo menor posible",
                "fuente": f"Veh·h adicionales del modelo × 1 persona por auto × {valor_texto} {valor_tiempo.moneda}/h. {valor_tiempo.fuente}. La ocupación real es mayor y está por calibrar",
            }
        )
        resultado = {
            "radio_m": RADIO_PLAZA_M,
            "kpis": kpis,
            "ganan_acceso": [e["lonlat"] for e in ganan],
        }
        return resultado
