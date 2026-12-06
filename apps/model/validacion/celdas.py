"""Arma las celdas de tiempo de bus de un corte de etapas bip! (ADATRAP) que lee `buses.py`.

    python3 apps/model/validacion/celdas.py --etapas data/raw/adatrap/Etapas_Nov_2025.zip --corte 2025-11 \
        --gtfs data/raw/GTFS_20261114_v2.zip [--zonas conchali santa-lucia el-cortijo] [--salida data/raw/adatrap/celdas]

Necesita DuckDB, polars y pyproj (`requirements-validacion.txt`). Por cada corte:

1. Lee las etapas de bus en día laboral con bajada inferida y subida o bajada cerca de los paraderos de las zonas.
   No se lee el identificador de tarjeta, y las etapas filtradas solo pasan por una carpeta temporal.
2. Empareja cada servicio con un trazado GTFS por la geometría de sus paraderos y ubica la subida y la bajada en el
   trazado.
3. Calza cada par de paraderos consecutivos de los trazados de cada zona sobre los tramos de su `network.json`.
4. Agrupa las etapas por trazado, par y período, y escribe `celdas_<corte>.csv` con las columnas que describe el
   README.
"""

import argparse
import bisect
import csv
import datetime
import gzip
import io
import json
import math
import re
import shutil
import sys
import tempfile
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import duckdb
import polars as pl
from pyproj import Transformer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from zona import cargar_zona  # noqa: E402

ZONAS = ("conchali", "santa-lucia", "el-cortijo")
# Coordenadas planas de Santiago (UTM 19S), las mismas de las etapas de ADATRAP.
A_UTM = Transformer.from_crs(4326, 32719, always_xy=True)
# Margen de la caja de extracción alrededor de los paraderos de las zonas.
MARGEN_CAJA_M = 100
# Nombres de columna de los cortes anteriores a 2024 y su nombre actual.
COLUMNA_ANTIGUA_A_ACTUAL = {
    "op": "operador", "f_exp_servicioperiodots": "fExpansionServicioPeriodoTS", "mh_subida": "media_hora_subida",
    "mh_bajada": "media_hora_bajada", "par_subida": "parada_subida", "par_bajada": "parada_bajada",
}
# Día de la semana desde el que se salta un archivo diario (0 = lunes).
SABADO = 5
# Servicio GTFS de día laboral.
SERVICIO_LABORAL = "L"
TIPO_PARADERO_BUS = "bus"
# Un paradero de las etapas es candidato a un paradero GTFS a esta distancia o menos.
RADIO_PARADERO_M = 60
CELDA_GRILLA_M = 60
# Un servicio se empareja con el trazado si esta parte de sus etapas sube o baja en paraderos del trazado...
PRECISION_MIN = 0.6
# ...y esta parte de sus etapas avanza en el orden del trazado.
ORDEN_MIN = 0.8
TRAZADOS_CANDIDATOS = 4
# Etapas creíbles: duración, velocidad y distancia de ADATRAP parecida al largo del trazado entre los paraderos.
ETAPA_MIN_S, ETAPA_MAX_S = 30, 3 * 3600
VELOCIDAD_MIN_KMH, VELOCIDAD_MAX_KMH = 2, 70
TOLERANCIA_DISTANCIA_M, TOLERANCIA_DISTANCIA_PARTE = 200, 0.2
FACTOR_EXPANSION_MIN = 1e-3
# Calce de los trazados sobre la red: un punto cada PASO_M, al tramo más cercano a RADIO_TRAMO_M o menos cuyo
# sentido no se aleje más de 45° del trazado.
PASO_M = 10
RADIO_TRAMO_M = 15
COS_SENTIDO_MIN = math.cos(math.radians(45))
# Ventana donde se busca el siguiente paradero a lo largo del trazado.
VENTANA_PROYECCION_M = 8000
PAR_MIN_M = 20
DISTANCIA_PARADERO_MAX_M = 40
COBERTURA_MIN = 0.9
ETAPAS_MIN = 10
# Medias horas (0 = 00:00–00:30) de cada período de `buses.py`.
PERIODO_A_MEDIAS_HORAS = {"07-09": range(14, 18), "11-14": range(22, 28), "18-20": range(36, 40), "21-23": range(42, 46)}
# Campos que una etapa debe traer para ubicarla en su trazado.
COLUMNAS_REQUERIDAS = ("xs", "ys", "xb", "yb", "t_subida", "t_bajada", "dist_ruta_m")
COLUMNAS = ("zona", "trazado", "recorrido", "k0", "k1", "periodo", "etapas", "tiempo_s", "dist_m", "tramos")


def _paraderos_bus(zona):
    return [p for p in json.loads(zona.paraderos.read_text())["stops"] if p.get("kind", TIPO_PARADERO_BUS) == TIPO_PARADERO_BUS]


def _en_cajas(x, y, cajas):
    return " OR ".join(f"({x} BETWEEN {a} AND {b} AND {y} BETWEEN {c} AND {d})" for a, b, c, d in cajas)


def caja_de_paraderos(zonas):
    """Caja UTM de cada zona alrededor de sus paraderos de bus, con MARGEN_CAJA_M.

    Args:
        zonas: las `Zona` del corte.

    Returns:
        Lista de (x mín, x máx, y mín, y máx), una por zona.
    """
    cajas = []
    for zona in zonas:
        puntos = [A_UTM.transform(p["lon"], p["lat"]) for p in _paraderos_bus(zona)]
        xs, ys = [x for x, _ in puntos], [y for _, y in puntos]
        cajas.append((min(xs) - MARGEN_CAJA_M, max(xs) + MARGEN_CAJA_M, min(ys) - MARGEN_CAJA_M, max(ys) + MARGEN_CAJA_M))
    return cajas


def _filtrar_archivo(conexion, ruta, cajas, primero):
    abrir = gzip.open if ruta.suffix == ".gz" else open
    with abrir(ruta, "rt", encoding="latin-1") as archivo:
        primera = archivo.readline().strip()
    separador = ";" if primera.count(";") > primera.count("|") else "|"
    comillas = '"' if separador == ";" else ""
    encabezado = [h.strip('"') for h in primera.split(separador)]
    actual_a_original = {COLUMNA_ANTIGUA_A_ACTUAL.get(h, h).lower(): h for h in encabezado}

    def c(nombre):
        return f'"{actual_a_original[nombre.lower()]}"'

    def numero(nombre):
        return f"TRY_CAST({c(nombre)} AS DOUBLE)"

    def tiempo(nombre):
        return f"TRY_CAST({c(nombre)} AS TIMESTAMP)"

    consulta = f"""
      {"CREATE TABLE etapas AS" if primero else "INSERT INTO etapas"}
      SELECT {c('servicio_subida')} AS servicio, {c('servicio_bajada')} AS servicio_bajada,
             {c('parada_subida')} AS parada_subida, {c('parada_bajada')} AS parada_bajada,
             {numero('x_subida')} AS xs, {numero('y_subida')} AS ys, {numero('x_bajada')} AS xb, {numero('y_bajada')} AS yb,
             {tiempo('tiempo2')} AS t_subida, {tiempo('tiempo_bajada')} AS t_bajada,
             {numero('dist_ruta_paraderos')} AS dist_ruta_m, {numero('fExpansionServicioPeriodoTS')} AS fexp
      FROM read_csv('{ruta}', delim='{separador}', header=true, all_varchar=true, nullstr=['-', ''], quote='{comillas}',
                    ignore_errors=true, strict_mode=false)
      WHERE upper({c('tipo_transporte')}) = 'BUS' AND {c('tipo_dia')} = 'LABORAL' AND {c('tiene_bajada')} = '1'
        AND isodow({tiempo('tiempo_subida')}) <= 5
        AND (({_en_cajas(numero('x_subida'), numero('y_subida'), cajas)}) OR ({_en_cajas(numero('x_bajada'), numero('y_bajada'), cajas)}))
    """
    conexion.execute(consulta)


def leer_etapas(ruta_zip, cajas):
    """Paso 1: etapas de bus de día laboral con bajada inferida que suben o bajan dentro de las cajas.

    Cada archivo diario del zip se copia a una carpeta temporal, se filtra con DuckDB y se borra. Las etapas filtradas
    pasan a polars por un parquet de la misma carpeta temporal.

    Args:
        ruta_zip: tabla de etapas de un corte, como la publica DTPM.
        cajas: cajas UTM de `caja_de_paraderos`.

    Returns:
        DataFrame de polars con servicio, paraderos y coordenadas de subida y bajada, tiempos, distancia en ruta y
        factor de expansión de cada etapa. Sin identificador de tarjeta.
    """
    conexion = duckdb.connect()
    primero = True
    with zipfile.ZipFile(ruta_zip) as archivo_zip, tempfile.TemporaryDirectory() as temporal:
        for info in archivo_zip.infolist():
            dia = re.search(r"(\d{4}-\d{2}-\d{2})", info.filename)
            semana_completa = info.filename.endswith(".csv")
            if not (semana_completa or (dia and info.filename.endswith(".gz"))):
                continue
            if dia and datetime.date.fromisoformat(dia.group(1)).weekday() >= SABADO:
                continue
            copia = Path(temporal) / Path(info.filename).name
            with archivo_zip.open(info) as origen, copia.open("wb") as destino:
                shutil.copyfileobj(origen, destino, 1 << 22)
            _filtrar_archivo(conexion, copia, cajas, primero)
            primero = False
            copia.unlink()
            acumuladas = conexion.execute("SELECT count(*) FROM etapas").fetchone()[0]
            print(f"  {Path(info.filename).name}: {acumuladas} etapas acumuladas", flush=True)
        parquet = Path(temporal) / "etapas.parquet"
        conexion.execute(f"COPY etapas TO '{parquet}' (FORMAT parquet)")
        return pl.read_parquet(parquet)


def _filas_gtfs(archivo_zip, nombre):
    with archivo_zip.open(nombre) as archivo:
        yield from csv.DictReader(io.TextIOWrapper(archivo, encoding="utf-8-sig"))


def _cadenamiento(puntos):
    distancias = [0.0]
    for (ax, ay), (bx, by) in zip(puntos, puntos[1:]):
        distancias.append(distancias[-1] + math.hypot(bx - ax, by - ay))
    return distancias


def _proyectar(puntos, cadena, punto, desde):
    """Distancia a lo largo del trazado del punto más cercano a `punto` desde `desde` en adelante, y a qué distancia queda."""
    mejor, mejor_d = None, math.inf
    for i in range(len(puntos) - 1):
        if cadena[i + 1] < desde - 1:
            continue
        if cadena[i] > desde + VENTANA_PROYECCION_M:
            break
        (ax, ay), (bx, by) = puntos[i], puntos[i + 1]
        dx, dy = bx - ax, by - ay
        largo2 = dx * dx + dy * dy
        t = 0 if largo2 == 0 else max(0, min(1, ((punto[0] - ax) * dx + (punto[1] - ay) * dy) / largo2))
        s = cadena[i] + t * math.sqrt(largo2)
        d = math.hypot(punto[0] - ax - t * dx, punto[1] - ay - t * dy)
        if s >= desde - 1 and d < mejor_d:
            mejor, mejor_d = s, d
    return mejor, mejor_d


def leer_trazados(ruta_gtfs, ids_trazado):
    """Trazados GTFS en UTM con sus paraderos de día laboral y la posición de cada paradero a lo largo del trazado.

    Args:
        ruta_gtfs: zip del GTFS de DTPM.
        ids_trazado: `shape_id` que se leen.

    Returns:
        (trazado -> {"recorrido", "puntos", "paraderos", "s_paraderos"}, paradero -> (x, y)). `s_paraderos` trae,
        por paradero, (metros desde el inicio o None, distancia al trazado).
    """
    with zipfile.ZipFile(ruta_gtfs) as gtfs:
        recorridos = {r["route_id"]: r["route_short_name"] for r in _filas_gtfs(gtfs, "routes.txt")}
        viajes = {v["trip_id"]: v for v in _filas_gtfs(gtfs, "trips.txt")
                  if v["service_id"] == SERVICIO_LABORAL and v["shape_id"] in ids_trazado}
        viaje_a_paradas = defaultdict(list)
        for r in _filas_gtfs(gtfs, "stop_times.txt"):
            if r["trip_id"] in viajes:
                viaje_a_paradas[r["trip_id"]].append((int(r["stop_sequence"]), r["stop_id"]))
        paradero_a_xy = {r["stop_id"]: A_UTM.transform(float(r["stop_lon"]), float(r["stop_lat"]))
                         for r in _filas_gtfs(gtfs, "stops.txt") if r["stop_lon"]}
        trazado_a_puntos = defaultdict(list)
        for r in _filas_gtfs(gtfs, "shapes.txt"):
            if r["shape_id"] in ids_trazado:
                trazado_a_puntos[r["shape_id"]].append((int(r["shape_pt_sequence"]), float(r["shape_pt_lon"]), float(r["shape_pt_lat"])))
    trazado_a_viajes = defaultdict(list)
    for id_viaje, viaje in viajes.items():
        trazado_a_viajes[viaje["shape_id"]].append(id_viaje)
    trazados = {}
    for trazado, ids_viaje in trazado_a_viajes.items():
        puntos = [A_UTM.transform(lon, lat) for _, lon, lat in sorted(trazado_a_puntos[trazado])]
        cadena = _cadenamiento(puntos)
        referencia = max(ids_viaje, key=lambda v: len(viaje_a_paradas[v]))
        paraderos = [p for _, p in sorted(viaje_a_paradas[referencia])]
        s_paraderos, desde = [], 0.0
        for paradero in paraderos:
            s, d = _proyectar(puntos, cadena, paradero_a_xy[paradero], desde)
            s_paraderos.append((s, d))
            desde = s if s is not None else desde
        trazados[trazado] = {"recorrido": recorridos[viajes[referencia]["route_id"]], "puntos": puntos,
                             "paraderos": paraderos, "s_paraderos": s_paraderos}
    return trazados, paradero_a_xy


def _celdas_grilla(desde, hasta):
    return range(math.floor((desde - RADIO_TRAMO_M) / CELDA_GRILLA_M), math.floor((hasta + RADIO_TRAMO_M) / CELDA_GRILLA_M) + 1)


def _indice_tramos(tramos):
    indice = defaultdict(list)
    for tramo in tramos:
        puntos = [A_UTM.transform(lon, lat) for lon, lat in zip(tramo["coords"][0::2], tramo["coords"][1::2])]
        for a, b in zip(puntos, puntos[1:]):
            for cx in _celdas_grilla(min(a[0], b[0]), max(a[0], b[0])):
                for cy in _celdas_grilla(min(a[1], b[1]), max(a[1], b[1])):
                    indice[(cx, cy)].append((tramo["id"], a, b))
    return indice


def _tramo_cercano(indice, x, y, ux, uy):
    mejor, mejor_d = None, RADIO_TRAMO_M
    for id_tramo, (ax, ay), (bx, by) in indice.get((math.floor(x / CELDA_GRILLA_M), math.floor(y / CELDA_GRILLA_M)), ()):
        dx, dy = bx - ax, by - ay
        largo2 = dx * dx + dy * dy
        if largo2 == 0 or (dx * ux + dy * uy) / math.sqrt(largo2) < COS_SENTIDO_MIN:
            continue
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / largo2))
        d = math.hypot(x - ax - t * dx, y - ay - t * dy)
        if d < mejor_d:
            mejor, mejor_d = id_tramo, d
    return mejor


def _punto_en(puntos, cadena, s):
    i = min(max(bisect.bisect_right(cadena, s) - 1, 0), len(cadena) - 2)
    largo = cadena[i + 1] - cadena[i] or 1e-9
    t = (s - cadena[i]) / largo
    (ax, ay), (bx, by) = puntos[i], puntos[i + 1]
    return ax + t * (bx - ax), ay + t * (by - ay), (bx - ax) / largo, (by - ay) / largo


def calzar_pares(trazados, ruta_red, ids_trazado):
    """Paso 3: tramos de la red bajo cada par de paraderos consecutivos de los trazados de una zona.

    Args:
        trazados: los de `leer_trazados`.
        ruta_red: `network.json` de la zona.
        ids_trazado: trazados de la zona (los recorridos de su `buses.json`).

    Returns:
        trazado -> lista, por par consecutivo k, de {"cobertura", "tramo_a_m"} o None si el par no se puede calzar.
    """
    indice = _indice_tramos(json.loads(Path(ruta_red).read_text())["segments"])
    trazado_a_pares = {}
    for trazado in sorted(ids_trazado & set(trazados)):
        t = trazados[trazado]
        cadena = _cadenamiento(t["puntos"])
        pares = []
        for (s0, d0), (s1, d1) in zip(t["s_paraderos"], t["s_paraderos"][1:]):
            if s0 is None or s1 is None or s1 - s0 < PAR_MIN_M or max(d0, d1) > DISTANCIA_PARADERO_MAX_M:
                pares.append(None)
                continue
            muestras = []
            s = s0 + PASO_M / 2
            while s < s1:
                muestras.append(_tramo_cercano(indice, *_punto_en(t["puntos"], cadena, s)))
                s += PASO_M
            tramo_a_m = defaultdict(float)
            for id_tramo in muestras:
                if id_tramo is not None:
                    tramo_a_m[id_tramo] += (s1 - s0) / len(muestras)
            pares.append({"cobertura": sum(tramo_a_m.values()) / (s1 - s0), "tramo_a_m": dict(tramo_a_m)})
        trazado_a_pares[trazado] = pares
    return trazado_a_pares


def _indice_paraderos(trazados, paradero_a_xy):
    indice = defaultdict(list)
    for trazado, t in trazados.items():
        for k, paradero in enumerate(t["paraderos"]):
            x, y = paradero_a_xy[paradero]
            indice[(math.floor(x / CELDA_GRILLA_M), math.floor(y / CELDA_GRILLA_M))].append((trazado, k, x, y))
    return indice


def _candidatos(indice, x, y):
    cx, cy = math.floor(x / CELDA_GRILLA_M), math.floor(y / CELDA_GRILLA_M)
    return [(trazado, k, math.hypot(px - x, py - y))
            for dx in (-1, 0, 1) for dy in (-1, 0, 1) for trazado, k, px, py in indice.get((cx + dx, cy + dy), ())
            if math.hypot(px - x, py - y) <= RADIO_PARADERO_M]


def _posicion(indice, trazado, x, y):
    en_trazado = [(d, k) for t, k, d in _candidatos(indice, x, y) if t == trazado]
    return min(en_trazado)[1] if en_trazado else None


def ubicar_etapas(etapas, trazados, paradero_a_xy):
    """Paso 2: empareja cada servicio con un trazado y ubica la subida y la bajada de sus etapas en él.

    Un servicio toma, entre los trazados con más etapas en sus paraderos, el que tiene precisión de al menos
    PRECISION_MIN y más etapas en el orden del trazado (al menos ORDEN_MIN).

    Args:
        etapas: las de `leer_etapas`.
        trazados: los de `leer_trazados`.
        paradero_a_xy: paraderos GTFS en UTM.

    Returns:
        (etapas creíbles con trazado, recorrido, k0, k1, dist_m (largo del trazado entre los paraderos), tiempo_s y
        media_hora; servicios leídos; servicios emparejados).
    """
    indice = _indice_paraderos(trazados, paradero_a_xy)
    etapas = etapas.filter(pl.col("servicio") == pl.col("servicio_bajada"),
                           pl.all_horizontal(pl.col(c).is_not_null() for c in COLUMNAS_REQUERIDAS))
    puntos = (pl.concat([etapas.select("servicio", parada="parada_subida", x="xs", y="ys"),
                         etapas.select("servicio", parada="parada_bajada", x="xb", y="yb")])
              .group_by("servicio", "parada").agg(pl.col("x").median(), pl.col("y").median(), n=pl.len()).sort("servicio", "parada"))
    servicio_a_puntos = defaultdict(list)
    for servicio, parada, x, y, n in puntos.iter_rows():
        servicio_a_puntos[servicio].append((parada, x, y, n))
    parada_a_xy = {(s, p): (x, y) for s, ps in servicio_a_puntos.items() for p, x, y, _ in ps}
    servicio_a_pares = defaultdict(list)
    pares = etapas.group_by("servicio", "parada_subida", "parada_bajada").agg(n=pl.len()).sort("servicio", "parada_subida", "parada_bajada")
    for servicio, a, b, n in pares.iter_rows():
        servicio_a_pares[servicio].append((parada_a_xy[(servicio, a)], parada_a_xy[(servicio, b)], n))

    servicio_a_trazado = {}
    for servicio, ps in servicio_a_puntos.items():
        total = sum(n for *_, n in ps)
        aciertos = Counter()
        for _, x, y, n in ps:
            for trazado in {t for t, _, _ in _candidatos(indice, x, y)}:
                aciertos[trazado] += n
        mejor = None
        for trazado, n in sorted(aciertos.items(), key=lambda par: (-par[1], par[0]))[:TRAZADOS_CANDIDATOS]:
            if n / total < PRECISION_MIN:
                continue
            ordenadas = [(_posicion(indice, trazado, *a), _posicion(indice, trazado, *b), m) for a, b, m in servicio_a_pares[servicio]]
            ambas = [(k0, k1, m) for k0, k1, m in ordenadas if k0 is not None and k1 is not None]
            en_orden = sum(m for k0, k1, m in ambas if k1 > k0) / max(1, sum(m for *_, m in ambas))
            if en_orden >= ORDEN_MIN and (mejor is None or n / total * en_orden > mejor[1]):
                mejor = (trazado, n / total * en_orden)
        if mejor:
            servicio_a_trazado[servicio] = mejor[0]

    filas = [(s, p, servicio_a_trazado[s], k) for s, ps in servicio_a_puntos.items() if s in servicio_a_trazado
             for p, x, y, _ in ps if (k := _posicion(indice, servicio_a_trazado[s], x, y)) is not None]
    posiciones = pl.DataFrame(filas, schema=["servicio", "parada", "trazado", "k"], orient="row")
    cadena = pl.DataFrame([(t, k, s) for t, d in trazados.items() for k, (s, _) in enumerate(d["s_paraderos"])],
                          schema={"trazado": pl.Utf8, "k": pl.Int64, "s": pl.Float64}, orient="row")
    recorridos = pl.DataFrame([(t, d["recorrido"]) for t, d in trazados.items()], schema=["trazado", "recorrido"], orient="row")
    ubicadas = (etapas
                .join(posiciones.rename({"parada": "parada_subida", "k": "k0"}), on=["servicio", "parada_subida"])
                .join(posiciones.rename({"parada": "parada_bajada", "k": "k1", "trazado": "trazado_bajada"}),
                      on=["servicio", "parada_bajada"])
                .filter(pl.col("trazado") == pl.col("trazado_bajada"), pl.col("k1") > pl.col("k0"))
                .join(cadena.rename({"k": "k0", "s": "s0"}), on=["trazado", "k0"])
                .join(cadena.rename({"k": "k1", "s": "s1"}), on=["trazado", "k1"])
                .join(recorridos, on="trazado")
                .with_columns(dist_m=pl.col("s1") - pl.col("s0"), tiempo_s=(pl.col("t_bajada") - pl.col("t_subida")).dt.total_seconds()))
    tolerancia_m = pl.max_horizontal(pl.lit(TOLERANCIA_DISTANCIA_M), pl.col("dist_m") * TOLERANCIA_DISTANCIA_PARTE)
    creibles = (ubicadas
                .filter(pl.col("tiempo_s").is_between(ETAPA_MIN_S, ETAPA_MAX_S),
                        (pl.col("dist_ruta_m") - pl.col("dist_m")).abs() <= tolerancia_m,
                        (pl.col("dist_ruta_m") / pl.col("tiempo_s") * 3.6).is_between(VELOCIDAD_MIN_KMH, VELOCIDAD_MAX_KMH))
                .with_columns(media_hora=(pl.col("t_subida").dt.hour() * 2 + pl.col("t_subida").dt.minute() // 30).cast(pl.Int32),
                              fexp=pl.col("fexp").fill_null(FACTOR_EXPANSION_MIN).clip(lower_bound=FACTOR_EXPANSION_MIN))
                .select("trazado", "recorrido", "k0", "k1", "dist_m", "tiempo_s", "media_hora", "fexp"))
    return creibles, len(servicio_a_puntos), len(servicio_a_trazado)


def _mediana_ponderada(columna, peso):
    acumulado = pl.col(peso).sort_by(columna).cum_sum() / pl.col(peso).sum()
    return pl.col(columna).sort().filter(acumulado >= 0.5).first()


def armar_celdas(etapas, zona_id, ids_paradero, trazados, trazado_a_pares):
    """Paso 4: celdas de una zona, una por trazado, par de paraderos y período, con ETAPAS_MIN etapas o más.

    Una etapa es de la zona si su trazado es de la zona y sube o baja en uno de sus paraderos. Un par entra si todos
    sus pares consecutivos cubren COBERTURA_MIN de su largo con tramos de la red.

    Args:
        etapas: las de `ubicar_etapas`.
        zona_id: id de la zona.
        ids_paradero: paraderos de bus de la zona.
        trazados: los de `leer_trazados`.
        trazado_a_pares: los de `calzar_pares` para la zona.

    Returns:
        Lista de filas con las COLUMNAS de `celdas_<corte>.csv`.
    """
    medias_hora = pl.DataFrame([(h, p) for p, hs in PERIODO_A_MEDIAS_HORAS.items() for h in hs],
                               schema={"media_hora": pl.Int32, "periodo": pl.Utf8}, orient="row")
    de_la_zona = pl.DataFrame([(t, k) for t in trazado_a_pares for k, p in enumerate(trazados[t]["paraderos"]) if p in ids_paradero],
                              schema={"trazado": pl.Utf8, "k": pl.Int64}, orient="row")
    grupos = (etapas.join(medias_hora, on="media_hora")
              .filter(pl.col("trazado").is_in(list(trazado_a_pares)))
              .join(de_la_zona.rename({"k": "k0"}).with_columns(sube=pl.lit(True)), on=["trazado", "k0"], how="left")
              .join(de_la_zona.rename({"k": "k1"}).with_columns(baja=pl.lit(True)), on=["trazado", "k1"], how="left")
              .filter(pl.col("sube").is_not_null() | pl.col("baja").is_not_null())
              .group_by("trazado", "recorrido", "k0", "k1", "periodo")
              .agg(etapas=pl.len(), tiempo_s=_mediana_ponderada("tiempo_s", "fexp"), dist_m=pl.col("dist_m").first())
              .filter(pl.col("etapas") >= ETAPAS_MIN)
              .sort("trazado", "k0", "k1", "periodo"))
    filas = []
    for c in grupos.iter_rows(named=True):
        pares = trazado_a_pares[c["trazado"]][c["k0"]:c["k1"]]
        if not all(p and p["cobertura"] >= COBERTURA_MIN for p in pares):
            continue
        tramo_a_m = defaultdict(float)
        for p in pares:
            for id_tramo, m in p["tramo_a_m"].items():
                tramo_a_m[id_tramo] += m
        filas.append({**c, "zona": zona_id, "tiempo_s": round(c["tiempo_s"], 1), "dist_m": round(c["dist_m"], 1),
                      "tramos": ";".join(f"{t}:{m:.1f}" for t, m in tramo_a_m.items())})
    return filas


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--etapas", type=Path, required=True, help="Zip de la tabla de etapas de ADATRAP de un corte")
    parser.add_argument("--corte", required=True, help="Nombre del corte en el archivo de salida, por ejemplo 2025-11")
    parser.add_argument("--gtfs", type=Path, required=True, help="Zip del GTFS de DTPM")
    parser.add_argument("--zonas", nargs="+", default=ZONAS)
    parser.add_argument("--salida", type=Path, default=Path("data/raw/adatrap/celdas"))
    args = parser.parse_args()
    for ruta in (args.etapas, args.gtfs):
        if not ruta.is_file():
            parser.error(f"no existe {ruta}")

    zonas = [cargar_zona(z) for z in args.zonas]
    zona_a_trazados = {z.id: {r["id"] for r in json.loads(z.buses.read_text())["routes"]} for z in zonas}
    trazados, paradero_a_xy = leer_trazados(args.gtfs, set().union(*zona_a_trazados.values()))
    print(f"{args.corte}: {len(trazados)} trazados GTFS; leyendo etapas de {args.etapas.name}", flush=True)
    etapas = leer_etapas(args.etapas, caja_de_paraderos(zonas))
    ubicadas, servicios, emparejados = ubicar_etapas(etapas, trazados, paradero_a_xy)
    print(f"{args.corte}: {etapas.height} etapas en las cajas, {ubicadas.height} ubicadas en su trazado; "
          f"{emparejados} de {servicios} servicios emparejados", flush=True)
    filas = []
    for zona in zonas:
        pares = calzar_pares(trazados, zona.red, zona_a_trazados[zona.id])
        ids_paradero = {p["id"] for p in _paraderos_bus(zona)}
        filas_zona = armar_celdas(ubicadas, zona.id, ids_paradero, trazados, pares)
        print(f"{args.corte} {zona.id}: {len(filas_zona)} celdas", flush=True)
        filas += filas_zona
    args.salida.mkdir(parents=True, exist_ok=True)
    ruta = args.salida / f"celdas_{args.corte}.csv"
    with ruta.open("w", newline="", encoding="utf-8") as archivo:
        escritor = csv.DictWriter(archivo, fieldnames=COLUMNAS, extrasaction="ignore")
        escritor.writeheader()
        escritor.writerows(filas)
    print(f"Escrito {ruta}")


if __name__ == "__main__":
    main()
