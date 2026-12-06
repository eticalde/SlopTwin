"""M4: tiempo de bus del modelo contra el tiempo observado en las etapas bip! de varios cortes.

    python3 apps/model/validacion/buses.py --celdas <carpeta> [--ajuste 2025-11] [--salida buses.json] [--escribir-factor]

Lee `celdas_<corte>.csv` de la carpeta, una fila por par de paraderos de un trazado y período con 10 etapas o más:
zona, trazado, recorrido, k0 y k1 (posición de los paraderos en el trazado), periodo, etapas, tiempo_s (mediana del
tiempo observado), dist_m y tramos (`id:metros;id:metros`, los tramos de `network.json` bajo el par). El README
dice cómo se arman.

Une los pares en rutas de 3 a 15 km. El tiempo de bus del modelo es el tiempo de auto de la situación sin proyecto
por un factor por zona y período, ajustado en el corte de ajuste (mediana de observado sobre modelo). Cuenta, en
cada corte, las rutas dentro de 15 % o 1 minuto del tiempo observado. El techo es la misma cuenta usando como
predicción el tiempo observado de los mismos pares en el corte de ajuste.

Con `--escribir-factor`, escribe además el `factor_bus.json` de cada zona con el factor del corte de ajuste, medido
sobre la velocidad de `network.json`, que es la que el modelo multiplica por el factor.
"""

import argparse
import csv
import json
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from red import Red  # noqa: E402
from zona import cargar_zona  # noqa: E402

CORTE_AJUSTE = "2025-11"
PERIODO_A_BINS = {"07-09": range(28, 36), "11-14": range(44, 56), "18-20": range(72, 80), "21-23": range(84, 92)}
RUTA_MIN_M = 3000
RUTA_MAX_M = 15000
TOLERANCIA_RELATIVA = 0.15
TOLERANCIA_S = 60
# La meta de M4 es esta parte del techo de los datos.
META_PARTE_DEL_TECHO = 0.9
KMH_A_MS = 1 / 3.6
# Período de las celdas y período de `factor_bus.json`.
PERIODO_A_PERIODO_FACTOR = {"07-09": "am", "11-14": "mediodia", "18-20": "pm", "21-23": "noche"}
MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre")


def leer_celdas(ruta):
    """Celdas de un corte.

    Args:
        ruta: `celdas_<corte>.csv`.

    Returns:
        Lista de celdas con sus campos numéricos convertidos y `tramos` como diccionario id -> metros.
    """
    with ruta.open(newline="", encoding="utf-8") as archivo:
        celdas = list(csv.DictReader(archivo))
    for c in celdas:
        c["k0"], c["k1"], c["etapas"] = int(c["k0"]), int(c["k1"]), int(c["etapas"])
        c["tiempo_s"], c["dist_m"] = float(c["tiempo_s"]), float(c["dist_m"])
        c["tramos"] = {t: float(m) for t, m in (par.rsplit(":", 1) for par in c["tramos"].split(";"))}
    return celdas


def tiempo_auto(celda, tramo_a_velocidad):
    """Tiempo de auto del modelo sobre los tramos de una celda, promediado en los intervalos de su período.

    Args:
        celda: celda con `periodo` y `tramos`.
        tramo_a_velocidad: id de tramo -> velocidad sin proyecto en km/h por intervalo de 15 minutos.

    Returns:
        Segundos. Los tramos que la red no trae no suman.
    """
    bins = PERIODO_A_BINS[celda["periodo"]]
    return sum(
        sum(m / (tramo_a_velocidad[t][b] * KMH_A_MS) for t, m in celda["tramos"].items() if t in tramo_a_velocidad)
        for b in bins
    ) / len(bins)


def rutas(celdas):
    """Rutas de 3 a 15 km: pares que no se traslapan de un trazado y período, unidos en el orden de sus paraderos.

    Entre pares que se traslapan queda el de más etapas. Los pares se juntan hasta pasar RUTA_MIN_M; un resto corto
    se suma a la ruta anterior si no pasa RUTA_MAX_M.

    Args:
        celdas: celdas de un corte.

    Returns:
        Lista de (zona, trazado, periodo, celdas de la ruta).
    """
    grupos = defaultdict(list)
    for c in celdas:
        grupos[(c["zona"], c["trazado"], c["periodo"])].append(c)
    salida = []
    for clave, grupo in grupos.items():
        elegidas = []
        for c in sorted(grupo, key=lambda c: -c["etapas"]):
            if all(c["k1"] <= o["k0"] or c["k0"] >= o["k1"] for o in elegidas):
                elegidas.append(c)
        actual = []
        for c in sorted(elegidas, key=lambda c: c["k0"]):
            actual.append(c)
            if sum(x["dist_m"] for x in actual) >= RUTA_MIN_M:
                salida.append((*clave, actual))
                actual = []
        if actual and salida and salida[-1][:3] == clave and sum(x["dist_m"] for x in salida[-1][3] + actual) <= RUTA_MAX_M:
            salida[-1] = (*clave, salida[-1][3] + actual)
    return [r for r in salida if sum(c["dist_m"] for c in r[3]) <= RUTA_MAX_M]


def rutas_con_auto(celdas, tramo_a_velocidad):
    """Rutas de un corte con su tiempo observado y su tiempo de auto del modelo.

    Args:
        celdas: celdas de un corte.
        tramo_a_velocidad: id de tramo -> velocidad en km/h por intervalo de 15 minutos.

    Returns:
        Lista de {"zona", "periodo", "observado", "auto"}, en segundos.
    """
    return [
        {"zona": z, "periodo": p, "observado": sum(c["tiempo_s"] for c in cs), "auto": sum(tiempo_auto(c, tramo_a_velocidad) for c in cs)}
        for z, _, p, cs in rutas(celdas)
    ]


def dentro(prediccion, observado):
    """Si una predicción queda dentro de 15 % o de 1 minuto del tiempo observado.

    Args:
        prediccion: segundos predichos.
        observado: segundos observados.

    Returns:
        True si cumple alguna de las dos tolerancias.
    """
    return abs(prediccion / observado - 1) <= TOLERANCIA_RELATIVA or abs(prediccion - observado) <= TOLERANCIA_S


def factores(rutas_ajuste):
    """Factor de bus por zona y período: mediana de tiempo observado sobre tiempo de auto del modelo.

    Una zona sin rutas en un período usa la mediana de todas las zonas en ese período.

    Args:
        rutas_ajuste: rutas del corte de ajuste, con `observado` y `auto`.

    Returns:
        Diccionario (zona, periodo) -> factor.
    """
    periodo_a_razones = defaultdict(list)
    clave_a_razones = defaultdict(list)
    for r in rutas_ajuste:
        periodo_a_razones[r["periodo"]].append(r["observado"] / r["auto"])
        clave_a_razones[(r["zona"], r["periodo"])].append(r["observado"] / r["auto"])
    zonas = {r["zona"] for r in rutas_ajuste}
    return {
        (z, p): statistics.median(clave_a_razones.get((z, p)) or razones)
        for z in zonas for p, razones in periodo_a_razones.items()
    }


def techo(celdas_corte, celdas_ajuste):
    """Parte de las rutas de un corte dentro de tolerancia si se predicen con lo observado en el corte de ajuste.

    Args:
        celdas_corte: celdas del corte que se prueba.
        celdas_ajuste: celdas del corte de ajuste.

    Returns:
        (parte dentro, rutas cuyos pares existen en ambos cortes).
    """
    anterior = {(c["zona"], c["trazado"], c["k0"], c["k1"], c["periodo"]): c["tiempo_s"] for c in celdas_ajuste}
    resultados = []
    for zona, trazado, periodo, cs in rutas(celdas_corte):
        claves = [(zona, trazado, c["k0"], c["k1"], periodo) for c in cs]
        if all(k in anterior for k in claves):
            resultados.append(dentro(sum(anterior[k] for k in claves), sum(c["tiempo_s"] for c in cs)))
    return sum(resultados) / len(resultados), len(resultados)


def escribir_factores(celdas_ajuste, tramos, corte):
    """Escribe el `factor_bus.json` de cada zona de las celdas, ajustado sobre la velocidad de `network.json`.

    Args:
        celdas_ajuste: celdas del corte de ajuste.
        tramos: tramos de las redes de las zonas, con `id` y `vel_red`.
        corte: nombre del corte de ajuste, como `2025-11`.

    Returns:
        Diccionario zona -> período de `factor_bus.json` -> factor.
    """
    clave_a_factor = factores(rutas_con_auto(celdas_ajuste, {t.id: t.vel_red for t in tramos}))
    ano, mes = corte.split("-")
    zona_a_factor = {}
    for zona_id in sorted({z for z, _ in clave_a_factor}):
        zona = cargar_zona(zona_id)
        factor = {PERIODO_A_PERIODO_FACTOR[p]: round(clave_a_factor[(zona_id, p)], 2) for p in PERIODO_A_BINS if (zona_id, p) in clave_a_factor}
        fuente = (
            f"Etapas bip! de {MESES[int(mes) - 1]} de {ano} (DTPM, ADATRAP) en {zona.nombre}: mediana, en rutas de "
            f"{RUTA_MIN_M // 1000} a {RUTA_MAX_M // 1000} km, del tiempo de bus observado sobre el tiempo de auto de network.json, por período"
        )
        zona.factor_bus.write_text(json.dumps({"fuente": fuente, "factor": factor}, ensure_ascii=False, indent=1) + "\n")
        zona_a_factor[zona_id] = factor
    return zona_a_factor


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--celdas", type=Path, required=True, help="Carpeta con celdas_<corte>.csv")
    parser.add_argument("--ajuste", default=CORTE_AJUSTE, help="Corte donde se ajusta el factor")
    parser.add_argument("--salida", type=Path, default=Path("buses.json"))
    parser.add_argument("--escribir-factor", action="store_true", help="Escribe factor_bus.json de cada zona con el corte de ajuste")
    args = parser.parse_args()

    corte_a_celdas = {r.stem.removeprefix("celdas_"): leer_celdas(r) for r in sorted(args.celdas.glob("celdas_*.csv"))}
    zonas = {c["zona"] for celdas in corte_a_celdas.values() for c in celdas}
    tramos = [t for z in sorted(zonas) for t in Red(cargar_zona(z).red).tramos]
    tramo_a_velocidad = {t.id: t.vel_base for t in tramos}
    corte_a_rutas = {corte: rutas_con_auto(celdas, tramo_a_velocidad) for corte, celdas in corte_a_celdas.items()}
    clave_a_factor = factores(corte_a_rutas[args.ajuste])
    resultado = {"ajuste": args.ajuste, "factores": {f"{z}|{p}": round(f, 2) for (z, p), f in sorted(clave_a_factor.items())}, "cortes": {}}
    for corte, rs in corte_a_rutas.items():
        aciertos = [dentro(r["auto"] * clave_a_factor[(r["zona"], r["periodo"])], r["observado"]) for r in rs]
        fila = {"rutas": len(rs), "dentro_pct": round(100 * sum(aciertos) / len(aciertos), 1)}
        if corte != args.ajuste:
            parte, n = techo(corte_a_celdas[corte], corte_a_celdas[args.ajuste])
            fila.update({"techo_pct": round(100 * parte, 1), "rutas_techo": n, "meta_pct": round(100 * META_PARTE_DEL_TECHO * parte, 1)})
        resultado["cortes"][corte] = fila
    args.salida.write_text(json.dumps(resultado, ensure_ascii=False, indent=1))
    print("Factor de bus:", resultado["factores"])
    for corte, f in resultado["cortes"].items():
        extra = f"  techo {f['techo_pct']} % ({f['rutas_techo']} rutas), meta {f['meta_pct']} %" if "techo_pct" in f else "  (ajuste)"
        print(f"{corte}: {f['dentro_pct']} % de {f['rutas']} rutas dentro de 15 % o 1 min{extra}")
    if args.escribir_factor:
        for zona_id, factor in escribir_factores(corte_a_celdas[args.ajuste], tramos, args.ajuste).items():
            print(f"factor_bus.json de {zona_id}: {factor}")


if __name__ == "__main__":
    main()
