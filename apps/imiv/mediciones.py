"""Lee las tablas de calibración «observado vs modelado» de los informes y escribe `data/imiv/mediciones_<zona>.csv`.

Una fila por punto medido, período y variable (largo de cola o tiempo de viaje), con el valor medido en
terreno y el que entrega el modelo calibrado.
"""

import argparse
import csv
import re
import sys
import unicodedata
import warnings
from pathlib import Path

import openpyxl

# `python3 -I` no agrega la carpeta del script a sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch import ZONES  # noqa: E402

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "data" / "imiv" / "docs"
OUT = ROOT / "data" / "imiv"

COLUMNAS = [
    "zona", "informe", "archivo", "hoja", "fila", "variable", "unidad", "periodo", "arco", "ubicacion",
    "observado", "modelado",
]
EXTENSIONES = {".xlsx", ".xlsm"}
COLUMNAS_LEIDAS = 40
FILAS_SOBRE_ENCABEZADO = 2
FILAS_VACIAS_FIN_TABLA = 3

OBSERVADO_RE = re.compile(r"observad|\bmedid[oa]s?\b|^medida$")
MODELADO_RE = re.compile(r"modelad|calibrad|simulad|\bt8s\b|transyt")
TIEMPO_RE = re.compile(r"t\.? ?viaje|tiempo|\btv\b")
COLA_RE = re.compile(r"cola")
DEMORA_RE = re.compile(r"demora")
ETIQUETA_UBICACION_RE = re.compile(r"arco|^ld$|link|^pc$|interse|rama|acceso|sentido|eje|calle|tramo|movim|nodo")
ARCO_RE = re.compile(r"^(arco|ld|link)$")
PERIODO_ETIQUETA_RE = re.compile(r"^(periodo|per)$")
# Se revisan en orden: «Punta Mediodía Sábado» es sábado antes que mediodía.
PERIODO_TEXTO = [
    (re.compile(r"sabado|fin de semana|festivo|\bp(md|t|m)[ -]?[fs]\b|\bpmdf\b"), "sabado"),
    (re.compile(r"mediodia|\bpmd(-?l)?\b|\bmd\b"), "mediodia"),
    (re.compile(r"manana|\bpm(-?l)?\b"), "punta_manana"),
    (re.compile(r"tarde|\bpt(-?l)?\b"), "punta_tarde"),
]
UNIDAD_TEXTO = [(re.compile(r"veq"), "veq"), (re.compile(r"\(m\)|metros|\[m\]"), "m"), (re.compile(r"\(s\)|seg"), "s")]


def sin_tildes(valor):
    """Texto de una celda en minúsculas, sin tildes y con los espacios colapsados."""
    if valor is None:
        return ""
    texto = unicodedata.normalize("NFKD", str(valor)).encode("ascii", "ignore").decode().lower()
    return " ".join(texto.split())


def numero(valor):
    """Número de una celda, o None si la celda no trae un número."""
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return float(valor)
    return None


def periodo_de(*textos):
    """Período del primer texto que nombra uno."""
    for texto in textos:
        for patron, periodo in PERIODO_TEXTO:
            if patron.search(texto):
                return periodo
    return ""


def encima(filas, i, j):
    """Textos de la columna `j` y, por las celdas combinadas, el primero a su izquierda, en las filas sobre `i`."""
    textos = []
    for k in range(max(0, i - FILAS_SOBRE_ENCABEZADO), i):
        fila = filas[k]
        textos.append(next((sin_tildes(fila[c]) for c in range(min(j, len(fila) - 1), -1, -1)
                            if sin_tildes(fila[c])), ""))
    return textos


def pares(encabezado):
    """Une cada columna observada con la columna modelada más cercana."""
    observadas = [j for j, t in enumerate(encabezado) if OBSERVADO_RE.search(t) and not MODELADO_RE.search(t)]
    modeladas = [j for j, t in enumerate(encabezado) if MODELADO_RE.search(t)]
    resultado = []
    for j in observadas:
        libres = [m for m in modeladas if m not in {par[1] for par in resultado}]
        if libres:
            resultado.append((j, min(libres, key=lambda m: (abs(m - j), m))))
    return resultado


def etiquetas(filas, i, hasta):
    """Columna -> etiqueta de las columnas a la izquierda de los valores, del encabezado o de las filas de arriba."""
    columna_to_etiqueta = {}
    for j in range(hasta):
        candidatas = [sin_tildes(filas[i][j]) if j < len(filas[i]) else ""]
        candidatas += [sin_tildes(filas[k][j]) for k in range(i - 1, max(-1, i - 1 - FILAS_SOBRE_ENCABEZADO), -1)
                       if j < len(filas[k])]
        etiqueta = next((c for c in candidatas if c), "")
        if etiqueta:
            columna_to_etiqueta[j] = etiqueta
    return columna_to_etiqueta


def etiquetas_por_par(filas, i, columnas, columna_to_etiqueta):
    """Etiquetas de cada par: las propias, si hay columnas de ubicación entre el par anterior y este; si no, las de la tabla."""
    par_to_etiquetas, anterior = {}, -1
    for par in sorted(columnas):
        propias = {j: e for j, e in etiquetas(filas, i, min(par)).items()
                   if j > anterior and ETIQUETA_UBICACION_RE.search(e)}
        par_to_etiquetas[par] = propias if anterior >= 0 and propias else columna_to_etiqueta
        anterior = max(par)
    return par_to_etiquetas


def variable_de(texto_pares, contexto):
    """Variable comparada, de los encabezados del par y, si no la dicen, del nombre del archivo y la hoja."""
    for texto in (texto_pares, contexto):
        if COLA_RE.search(texto):
            return "cola"
        if DEMORA_RE.search(texto):
            return "demora"
        if TIEMPO_RE.search(texto):
            return "tiempo_viaje"
    return "cola"


def leer_tabla(filas, i, contexto):
    """Lee una tabla de comparación cuyo encabezado está en la fila `i`.

    Args:
        filas: celdas de la hoja como listas.
        i: fila del encabezado con las columnas observada y modelada.
        contexto: nombre del archivo y de la hoja, para el período y la variable cuando la tabla no los dice.

    Returns:
        (filas leídas como dicts, índice de la última fila de la tabla).
    """
    encabezado = [sin_tildes(v) for v in filas[i]]
    columnas = pares(encabezado)
    if any(not isinstance(fila[j], (int, float)) and fila[j] not in (None, "")
           for fila in filas[i + 1:i + 3] for par in columnas for j in par if j < len(fila)):
        # Bajo «Observado» vienen subcolumnas (pistas, tipos de vehículo): no se sabe cuál es el total.
        return [], i
    primera = min(min(par) for par in columnas)
    columna_to_etiqueta = {j: e for j, e in etiquetas(filas, i, primera).items()
                           if ETIQUETA_UBICACION_RE.search(e) or PERIODO_ETIQUETA_RE.match(e)}
    par_to_etiquetas = etiquetas_por_par(filas, i, columnas, columna_to_etiqueta)
    texto_pares = " ".join(encabezado[j] + " " + " ".join(encima(filas, i, j)) for par in columnas for j in par)
    variable = variable_de(texto_pares, contexto)
    unidad = "s" if variable in ("tiempo_viaje", "demora") else next(
        (u for patron, u in UNIDAD_TEXTO if patron.search(texto_pares)), "")
    par_to_periodo = {
        par: periodo_de(encabezado[par[0]], encabezado[par[1]], *encima(filas, i, par[0])) for par in columnas
    }
    resultado, arrastre, vacias, k = [], {}, 0, i
    for k in range(i + 1, len(filas)):
        fila = filas[k]
        if pares([sin_tildes(v) for v in fila]):
            k -= 1
            break
        for j in set().union(*par_to_etiquetas.values()):
            if j < len(fila) and fila[j] not in (None, ""):
                arrastre[j] = str(fila[j]).strip()
        leidos = [(par, numero(fila[par[0]]), numero(fila[par[1]])) for par in columnas if max(par) < len(fila)]
        leidos = [(par, o, m) for par, o, m in leidos if o is not None and m is not None]
        if not leidos:
            vacias += 1
            if vacias >= FILAS_VACIAS_FIN_TABLA:
                break
            continue
        vacias = 0
        for par, observado, modelado in leidos:
            columna_to_texto = par_to_etiquetas[par]
            j_arco = next((j for j, e in columna_to_texto.items() if ARCO_RE.match(e)), None)
            j_periodo = next((j for j, e in columna_to_texto.items() if PERIODO_ETIQUETA_RE.match(e)), None)
            ubicacion = "; ".join(f"{columna_to_texto[j]}={arrastre[j]}" for j in sorted(columna_to_texto)
                                  if j in arrastre and j not in (j_arco, j_periodo))
            periodo = par_to_periodo[par] or periodo_de(sin_tildes(arrastre.get(j_periodo, "")), contexto)
            resultado.append({
                "fila": k + 1, "variable": variable, "unidad": unidad, "periodo": periodo,
                "arco": arrastre.get(j_arco, "") if j_arco is not None else "", "ubicacion": ubicacion,
                "observado": round(observado, 3), "modelado": round(modelado, 3),
            })
    return resultado, k


def leer_hoja(filas, contexto):
    """Lee todas las tablas de comparación de una hoja.

    Args:
        filas: celdas de la hoja como listas.
        contexto: nombre del archivo y de la hoja en minúsculas y sin tildes.

    Returns:
        Lista de dicts, uno por punto, período y variable.
    """
    resultado, i = [], 0
    while i < len(filas):
        if pares([sin_tildes(v) for v in filas[i]]):
            tabla, fin = leer_tabla(filas, i, contexto)
            resultado.extend(tabla)
            i = max(fin, i) + 1
        else:
            i += 1
    return resultado


def leer_zona(zona, carpeta):
    """Lee todas las planillas de una zona.

    Args:
        zona: nombre de la zona.
        carpeta: `data/imiv/docs/<zona>/`, con una carpeta por informe.

    Returns:
        (filas del CSV, planillas leídas, planillas .xls omitidas, planillas que no abren).
    """
    filas, leidas, xls, fallidas = [], 0, [], []
    for path in sorted(p for p in carpeta.rglob("*") if p.is_file()):
        relativa = path.relative_to(carpeta)
        if path.suffix.lower() == ".xls":
            xls.append(str(relativa))
            continue
        if path.suffix.lower() not in EXTENSIONES or path.name.startswith("~$"):
            continue
        try:
            libro = openpyxl.load_workbook(path, read_only=True, data_only=True)
        except Exception as error:  # noqa: BLE001 - una planilla dañada no detiene la zona
            fallidas.append(f"{relativa}: {error}")
            continue
        leidas += 1
        for hoja in libro.worksheets:
            celdas = [list(f) for f in hoja.iter_rows(max_col=COLUMNAS_LEIDAS, values_only=True)]
            comun = {"zona": zona, "informe": relativa.parts[0], "archivo": str(Path(*relativa.parts[1:])),
                     "hoja": hoja.title}
            contexto = sin_tildes(f"{path.stem} {hoja.title}")
            filas.extend({**comun, **fila} for fila in leer_hoja(celdas, contexto))
        libro.close()
    return filas, leidas, xls, fallidas


def main(zonas, docs):
    for zona in zonas:
        carpeta = docs / zona
        if not carpeta.is_dir():
            print(f"{zona}: sin {carpeta}; bajar los documentos con `python3 apps/imiv/fetch.py --zones {zona}` "
                  f"y `publish_docs.py`, o pasar --docs")
            continue
        filas, leidas, xls, fallidas = leer_zona(zona, carpeta)
        destino = OUT / f"mediciones_{zona}.csv"
        with destino.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=COLUMNAS)
            writer.writeheader()
            writer.writerows(filas)
        informes = len({f["informe"] for f in filas})
        por_variable = {v: sum(1 for f in filas if f["variable"] == v) for v in ("cola", "tiempo_viaje", "demora")}
        print(f"{zona}: {leidas} planillas, {len(filas)} filas de {informes} informes "
              f"({por_variable['cola']} de cola, {por_variable['tiempo_viaje']} de tiempo de viaje, "
              f"{por_variable['demora']} de demora), "
              f"{len(xls)} .xls omitidas -> {destino.relative_to(ROOT)}")
        for error in fallidas:
            print(f"  no abre: {error}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zonas", nargs="*", default=list(ZONES))
    parser.add_argument("--docs", type=Path, default=DOCS, help="carpeta con una subcarpeta por zona")
    args = parser.parse_args()
    main(args.zonas, args.docs)
