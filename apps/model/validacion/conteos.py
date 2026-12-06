"""M2 y M3: flujo de hoy de la red contra los conteos de cada estudio IMIV, calibrando sin ese estudio.

    python3 apps/model/validacion/conteos.py [--salida conteos.json]

Para cada estudio, arma de nuevo el flujo de hoy de su zona con las funciones de `build_demo_data.py` y los conteos
de los demás estudios, con el método de calibración de la zona, y compara ese flujo con lo que el estudio contó en
sus tramos y horas. Deja fuera los tramos que otro estudio también cuenta, porque su flujo sigue saliendo de un conteo.

- M2: Σ modelo / Σ conteo de cada estudio con 5 o más tramos, y en conjunto la media de |ln(modelo/conteo)| y su sesgo.
- M3: horas-tramo con GEH < 5, sobre todos los estudios dejados fuera.

La demanda estimada de cada tramo no se guarda en `network.json`, y `fetch_raw.sh` baja el OSM de hoy, que ya no es
el que armó la red publicada. Por eso los tramos de OSM se reconstruyen desde `network.json` y pasan por
`build_segments` con la misma semilla: así salen los mismos sorteos y la misma demanda que en la red publicada.
"""

import argparse
import csv
import json
import math
import random
import shutil
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(RAIZ / "apps" / "front" / "scripts"))

import build_demo_data as construccion  # noqa: E402

CARPETA_IMIV = RAIZ / "data" / "imiv"
DATA_FRONT = RAIZ / "apps" / "front" / "public" / "data"
SEMILLA = 7
DIA_LABORAL = "laboral"
MIN_TRAMOS_ESTUDIO = 5
TOLERANCIA_ESTUDIO = 0.15
META_LN_MEDIO_PCT = 16
META_SESGO_PCT = 5
GEH_MAX = 5
# Estudios que comparten los mismos conteos: se dejan fuera juntos.
INFORME_A_ESTUDIO = {
    "2017-10-05_EISTU_Mirador_de_Lo_Campino_2": "2017-10-05_EISTU_Condominio_Parcela_2_Hijuela_6_Fundo_Lo_Campino",
}
ARCHIVOS_CONTEOS = ("conteos", "accesos", "cruces")


def elementos_osm(tramos):
    """Vías de OSM que dan los tramos publicados al pasar por `build_segments`.

    Args:
        tramos: tramos de `network.json`, en su orden.

    Returns:
        Lista de elementos con el formato de Overpass, en el mismo orden que los armó la red.
    """
    elementos = []
    i = 0
    while i < len(tramos):
        ida = tramos[i]
        vuelta = tramos[i + 1] if i + 1 < len(tramos) and tramos[i + 1]["osm_id"] == ida["osm_id"] else None
        highway = "primary_link" if ida["cls"] == "link" else ida["cls"]
        etiquetas = {"highway": highway, "maxspeed": str(ida["vf"]), "name": ida["name"]}
        if vuelta:
            etiquetas.update({"lanes:forward": str(ida["lanes"]), "lanes:backward": str(vuelta["lanes"])})
        else:
            etiquetas.update({"oneway": "yes", "lanes": str(ida["lanes"])})
        coordenadas = list(zip(ida["coords"][0::2], ida["coords"][1::2]))
        elementos.append({"id": ida["osm_id"], "tags": etiquetas, "geometry": [{"lon": x, "lat": y} for x, y in coordenadas]})
        i += 2 if vuelta else 1
    return elementos


def tramos_con_demanda(zona_id, carpeta_temporal):
    """Tramos de la zona con la demanda estimada que les dio `build_segments`.

    Args:
        zona_id: id de la zona en `areas.json`.
        carpeta_temporal: carpeta donde escribir las vías reconstruidas.

    Returns:
        (tramos publicados, tramos con `demand`).
    """
    construccion.AREA.clear()
    construccion.AREA.update(construccion.AREAS[zona_id])
    ruta_red = DATA_FRONT / construccion.AREAS[zona_id].get("path", f"areas/{zona_id}") / "network.json"
    publicados = json.loads(ruta_red.read_text())["segments"]
    ruta_vias = carpeta_temporal / f"vias_{zona_id}.json"
    ruta_vias.write_text(json.dumps({"elements": elementos_osm(publicados)}))
    tramos = construccion.build_segments(ruta_vias, random.Random(SEMILLA))
    if [t["id"] for t in tramos] != [t["id"] for t in publicados]:
        raise ValueError(f"{zona_id}: los tramos reconstruidos no son los de network.json")
    return publicados, tramos


def flujo_de_hoy(tramos, carpeta_conteos, zona_id):
    """Flujo por hora de cada tramo, calibrado con los conteos de una carpeta como lo hace `build_area`.

    Args:
        tramos: tramos con su demanda estimada; no se modifican.
        carpeta_conteos: carpeta con `conteos_`, `accesos_` y `cruces_<zona>.csv`.
        zona_id: id de la zona.

    Returns:
        (tramo -> lista de 24 flujos horarios, tramos con conteo).
    """
    copia = [{**t, "demand": list(t["demand"])} for t in tramos]
    medidos, _ = construccion.hourly_counts(carpeta_conteos, zona_id)
    ajuste = {**construccion.CALIBRACION_POR_DEFECTO, **construccion.AREAS[zona_id].get("calibracion", {})}
    construccion.calibrate(copia, medidos, ajuste["metodo"], ajuste["factor_min"])
    construccion.finish_segments(copia)
    por_bin = construccion.BINS // 24
    return {t["id"]: [sum(t["flow"][h * por_bin:(h + 1) * por_bin]) / por_bin for h in range(24)] for t in copia}, set(medidos)


def _escribir_conteos(carpeta, zona_id, filas, columnas):
    carpeta.mkdir(parents=True, exist_ok=True)
    with (carpeta / f"conteos_{zona_id}.csv").open("w", newline="", encoding="utf-8") as archivo:
        escritor = csv.DictWriter(archivo, columnas)
        escritor.writeheader()
        escritor.writerows(filas)
    for nombre in ARCHIVOS_CONTEOS[1:]:
        shutil.copy(CARPETA_IMIV / f"{nombre}_{zona_id}.csv", carpeta / f"{nombre}_{zona_id}.csv")


def dejar_fuera(zona_id, tramos, carpeta_temporal):
    """Compara el flujo calibrado sin cada estudio con lo que ese estudio contó.

    Args:
        zona_id: id de la zona.
        tramos: tramos con su demanda estimada.
        carpeta_temporal: carpeta de trabajo.

    Returns:
        Diccionario estudio -> {tramos, pares (modelo, conteo) por hora-tramo}.
    """
    with (CARPETA_IMIV / f"conteos_{zona_id}.csv").open(newline="", encoding="utf-8") as archivo:
        lector = csv.DictReader(archivo)
        columnas = lector.fieldnames
        filas = [f for f in lector if f["dia_tipo"] == DIA_LABORAL]
    estudio_a_filas = defaultdict(list)
    for fila in filas:
        estudio_a_filas[INFORME_A_ESTUDIO.get(fila["informe"], fila["informe"])].append(fila)
    resultados = {}
    for estudio, propias in sorted(estudio_a_filas.items()):
        carpeta = carpeta_temporal / zona_id / "sin"
        _escribir_conteos(carpeta, zona_id, [f for f in filas if f not in propias], columnas)
        flujo, medidos = flujo_de_hoy(tramos, carpeta, zona_id)
        carpeta = carpeta_temporal / zona_id / "solo"
        _escribir_conteos(carpeta, zona_id, propias, columnas)
        contados, _ = construccion.hourly_counts(carpeta, zona_id)
        prueba = sorted(set(contados) - medidos)
        pares = [(flujo[t][h], conteo) for t in prueba for h, conteo in sorted(contados[t].items())]
        if pares:
            resultados[estudio] = {"zona": zona_id, "tramos": len(prueba), "pares": pares}
    return resultados


def geh(modelo, conteo):
    """Estadístico GEH entre dos flujos horarios.

    Args:
        modelo: autos por hora del modelo.
        conteo: autos por hora contados.

    Returns:
        √(2 (M − C)² / (M + C)), o 0 si ambos son cero.
    """
    return math.sqrt(2 * (modelo - conteo) ** 2 / (modelo + conteo)) if modelo + conteo > 0 else 0.0


def puntuar(estudio_a_resultado):
    """M2 por estudio y en conjunto, y M3.

    Args:
        estudio_a_resultado: salida de `dejar_fuera` de todas las zonas.

    Returns:
        Diccionario con la razón de cada estudio, el resumen de M2 y M3.
    """
    estudios = {}
    for estudio, r in estudio_a_resultado.items():
        if r["tramos"] >= MIN_TRAMOS_ESTUDIO:
            razon = sum(m for m, _ in r["pares"]) / sum(c for _, c in r["pares"])
            estudios[estudio] = {"zona": r["zona"], "tramos": r["tramos"], "razon": round(razon, 3)}
    logaritmos = [math.log(e["razon"]) for e in estudios.values()]
    dentro = sum(abs(e["razon"] - 1) <= TOLERANCIA_ESTUDIO for e in estudios.values())
    ln_medio = 100 * sum(map(abs, logaritmos)) / len(logaritmos)
    sesgo = 100 * sum(logaritmos) / len(logaritmos)
    pares = [p for r in estudio_a_resultado.values() for p in r["pares"]]
    return {
        "estudios": estudios,
        "M2": {
            "dentro": dentro, "estudios": len(estudios), "ln_medio_pct": round(ln_medio, 1), "sesgo_pct": round(sesgo, 1),
            "cumple_por_estudio": 3 * dentro >= 2 * len(estudios),
            "cumple_en_conjunto": ln_medio <= META_LN_MEDIO_PCT and abs(sesgo) <= META_SESGO_PCT,
        },
        "M3": {"horas_tramo": len(pares), "geh_bajo_5_pct": round(100 * sum(geh(m, c) < GEH_MAX for m, c in pares) / len(pares))},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--salida", type=Path, default=Path("conteos.json"))
    args = parser.parse_args()

    estudio_a_resultado = {}
    with tempfile.TemporaryDirectory() as temporal:
        for zona_id in construccion.AREAS:
            if not (CARPETA_IMIV / f"conteos_{zona_id}.csv").exists():
                continue
            publicados, tramos = tramos_con_demanda(zona_id, Path(temporal))
            flujo, _ = flujo_de_hoy(tramos, CARPETA_IMIV, zona_id)
            por_bin = construccion.BINS // 24
            iguales = sum(
                all(abs(flujo[t["id"]][h] - sum(t["flow"][h * por_bin:(h + 1) * por_bin]) / por_bin) <= 1 for h in range(24))
                for t in publicados
            )
            print(f"{zona_id}: {iguales}/{len(publicados)} tramos reconstruidos dan el flujo de network.json", flush=True)
            estudio_a_resultado.update(dejar_fuera(zona_id, tramos, Path(temporal)))
    resultado = puntuar(estudio_a_resultado)
    args.salida.write_text(json.dumps(resultado, ensure_ascii=False, indent=1))
    for estudio, e in sorted(resultado["estudios"].items(), key=lambda x: x[1]["zona"]):
        print(f"{e['zona']:12s} {estudio[:60]:60s} {e['tramos']:3d} tramos  modelo/conteo {e['razon']:.3f}")
    m2, m3 = resultado["M2"], resultado["M3"]
    print(f"M2  {m2['dentro']}/{m2['estudios']} estudios dentro de ±15 %; |ln| medio {m2['ln_medio_pct']} %, sesgo {m2['sesgo_pct']} %")
    print(f"M3  {m3['geh_bajo_5_pct']} % de {m3['horas_tramo']} horas-tramo con GEH < 5")


if __name__ == "__main__":
    main()
