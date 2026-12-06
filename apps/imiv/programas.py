"""Lee los programas de semáforos de la UOCT que traen los informes y escribe `data/imiv/programas_<zona>.csv`.

Una fila por cruce, plan y fase: ciclo, inicio y tiempo de verde, entreverdes y los horarios en que rige el plan.
"""

import argparse
import csv
import datetime as dt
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
    "zona", "informe", "archivo", "hoja", "codigo", "cruce", "comuna", "version", "plan", "ciclo_s", "fase",
    "inicio_fase_s", "inicio_verde_s", "verde_s", "entreverde_veh_s", "verde_peatonal_s",
    "entreverde_peatonal_s", "inicio_sistema_s", "vigencia",
]
EXTENSIONES = {".xlsx", ".xlsm"}
FILAS_ENCABEZADO = 80
COLUMNAS_LEIDAS = 60

# Encabezados de grupo de la tabla de programación, en las dos variantes del formulario UOCT.
GRUPO_TO_COLUMNA = [
    (re.compile(r"^(inicio transyt|i\. ?fase)"), "inicio_fase_s"),
    (re.compile(r"^(entreverde veh|ent\. ?veh)"), "entreverde_veh_s"),
    (re.compile(r"^(inicio verde|i\. ?verde)"), "inicio_verde_s"),
    (re.compile(r"^(tiempo verde|t\.? ?v\.? veh)"), "verde_s"),
    (re.compile(r"^t\.? ?v\.? pea"), "verde_peatonal_s"),
    (re.compile(r"^(entrev\w* peat|ent\. ?peat)"), "entreverde_peatonal_s"),
    (re.compile(r"^(inicio sistema|i\. ?sistema)"), "inicio_sistema_s"),
]
# «F2aF1» es el entreverde que termina en la fase 1; «F1» es la fase 1.
FASE_RE = re.compile(r"^f(\d+)(?:\s*a\s*f(\d+))?$")
CODIGO_RE = re.compile(r"\b([JX]\d{5,6}(?:-\d+)*)\b", re.I)
ETIQUETA_TO_CAMPO = {"cruce": "cruce", "junction": "codigo", "codigo": "codigo", "comuna": "comuna"}


def sin_tildes(valor):
    """Texto de una celda en minúsculas, sin tildes y con los espacios colapsados."""
    texto = unicodedata.normalize("NFKD", str(valor)).encode("ascii", "ignore").decode().lower()
    return " ".join(texto.split())


def entero(valor):
    """Número entero de una celda, o None si la celda no trae un número."""
    if isinstance(valor, (int, float)) and not isinstance(valor, bool):
        return int(round(valor))
    if isinstance(valor, str) and re.fullmatch(r"\s*\d+\s*", valor):
        return int(valor)
    return None


def texto_celda(valor):
    """Valor de una celda como texto, sin el «:» con que el formulario separa etiqueta y valor."""
    if valor is None:
        return ""
    if isinstance(valor, dt.time):
        return valor.strftime("%H:%M")
    if isinstance(valor, dt.datetime):
        return valor.strftime("%H:%M") if valor.year < 1901 else valor.strftime("%Y-%m-%d")
    return str(valor).strip().lstrip(":").strip()


def siguiente_valor(fila, desde, con_separador=False):
    """Primer valor no vacío a la derecha de la columna `desde`.

    Con `con_separador`, solo vale si la celda empieza con el «:» del formulario; así una etiqueta de
    columna como «CÓDIGO | INTERSECCIÓN» no se confunde con un dato.
    """
    for valor in fila[desde + 1:]:
        if texto_celda(valor):
            if con_separador and not str(valor).lstrip().startswith(":"):
                return ""
            return texto_celda(valor)
    return ""


def metadatos(filas, nombre_hoja, nombre_archivo):
    """Cruce, código, comuna y versión del encabezado del formulario.

    Si el formulario no trae el código del cruce, lo toma del nombre de la hoja o del archivo.
    """
    datos = {"cruce": "", "codigo": "", "comuna": "", "version": ""}
    for fila in filas[:FILAS_ENCABEZADO]:
        for j, valor in enumerate(fila):
            etiqueta = sin_tildes(valor).rstrip(":").strip() if isinstance(valor, str) else ""
            if etiqueta in ETIQUETA_TO_CAMPO and not datos[ETIQUETA_TO_CAMPO[etiqueta]]:
                datos[ETIQUETA_TO_CAMPO[etiqueta]] = siguiente_valor(fila, j, con_separador=True)
            elif etiqueta.startswith("version") and not datos["version"]:
                en_la_celda = str(valor).partition(":")[2].strip()
                datos["version"] = en_la_celda or siguiente_valor(fila, j)
    if not CODIGO_RE.search(datos["codigo"]):
        codigo = CODIGO_RE.search(nombre_hoja) or CODIGO_RE.search(nombre_archivo)
        datos["codigo"] = codigo.group(1).upper() if codigo else ""
    return datos


def vigencias(filas):
    """Horarios de cada plan, de la tabla de periodización.

    Returns:
        dict plan -> lista de textos «DÍA HORA» tal como los imprime el formulario.
    """
    plan_to_horarios = {}
    for i, fila in enumerate(filas):
        bloques = [j for j, v in enumerate(fila) if isinstance(v, str) and sin_tildes(v) == "dia"]
        if not bloques or not any(isinstance(v, str) and sin_tildes(v) == "hora" for v in fila):
            continue
        for siguiente in filas[i + 1:i + 40]:
            if any(isinstance(v, str) and "programaci" in sin_tildes(v) for v in siguiente):
                break
            for j in bloques:
                dia, hora = texto_celda(siguiente[j]), texto_celda(siguiente[j + 1])
                plan = next((entero(v) for v in siguiente[j + 2:j + 4] if entero(v) is not None), None)
                if dia and hora and plan is not None:
                    plan_to_horarios.setdefault(plan, []).append(f"{dia} {hora}")
        break
    return plan_to_horarios


def columnas_de_fase(grupos, fases):
    """Asigna cada columna de fase a su grupo, arrastrando el encabezado de grupo hacia la derecha."""
    columna_to_campo, grupo = {}, None
    for j, valor in enumerate(fases):
        texto = sin_tildes(grupos[j]) if j < len(grupos) and grupos[j] is not None else ""
        if texto:
            grupo = next((campo for patron, campo in GRUPO_TO_COLUMNA if patron.match(texto)), None)
        fase = FASE_RE.match(sin_tildes(valor)) if valor is not None else None
        if grupo and fase:
            columna_to_campo[j] = (grupo, int(fase.group(2) or fase.group(1)))
    return columna_to_campo


def leer_hoja(filas, nombre_hoja, nombre_archivo):
    """Lee las tablas de programación de una hoja.

    Args:
        filas: celdas de la hoja como listas.
        nombre_hoja: nombre de la hoja, de donde sale el código si el formulario no lo trae.
        nombre_archivo: nombre de la planilla, el último lugar donde se busca el código.

    Returns:
        Lista de dicts, uno por cruce, plan y fase, sin las columnas de zona, informe, archivo y hoja.
    """
    datos = metadatos(filas, nombre_hoja, nombre_archivo)
    plan_to_horarios = vigencias(filas)
    resultado = []
    for i, fila in enumerate(filas[:-1]):
        textos = [sin_tildes(v) if isinstance(v, str) else "" for v in fila]
        if "ciclo" not in textos:
            continue
        columna_to_campo = columnas_de_fase(fila, filas[i + 1])
        if not columna_to_campo:
            continue
        j_ciclo = textos.index("ciclo")
        j_plan = textos.index("plan") if "plan" in textos else None
        # Las columnas de código e intersección pueden estar en la fila del encabezado o en la de las fases.
        etiquetas = [t or (sin_tildes(f) if isinstance(f, str) else "") for t, f in zip(textos, filas[i + 1])]
        j_codigo = next((j for j, t in enumerate(etiquetas) if t in ("codigo", "junction")), None)
        j_cruce = next((j for j, t in enumerate(etiquetas) if t.startswith("interseccion")), None)
        for dato in filas[i + 2:]:
            ciclo = entero(dato[j_ciclo]) if j_ciclo < len(dato) else None
            if not ciclo:
                break
            plan = entero(dato[j_plan]) if j_plan is not None else None
            codigo = texto_celda(dato[j_codigo]) if j_codigo is not None else datos["codigo"]
            cruce = texto_celda(dato[j_cruce]) if j_cruce is not None else datos["cruce"]
            fase_to_fila = {}
            for j, (campo, fase) in columna_to_campo.items():
                valor = entero(dato[j]) if j < len(dato) else None
                if valor is not None:
                    fase_to_fila.setdefault(fase, {})[campo] = valor
            horarios = plan_to_horarios.get(plan, []) if plan is not None else []
            for fase, valores in sorted(fase_to_fila.items()):
                resultado.append({
                    **datos, "codigo": codigo, "cruce": cruce, "plan": "" if plan is None else plan,
                    "ciclo_s": ciclo, "fase": fase, **valores, "vigencia": "; ".join(horarios),
                })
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
            filas.extend({**comun, **fila} for fila in leer_hoja(celdas, hoja.title, path.name))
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
        destino = OUT / f"programas_{zona}.csv"
        with destino.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=COLUMNAS)
            writer.writeheader()
            writer.writerows(filas)
        cruces = len({(f["informe"], f["codigo"], f["cruce"]) for f in filas})
        planes = len({(f["informe"], f["codigo"], f["cruce"], f["plan"], f["ciclo_s"]) for f in filas})
        informes = len({f["informe"] for f in filas})
        print(f"{zona}: {leidas} planillas, {cruces} cruces y {planes} planes de {informes} informes, "
              f"{len(filas)} filas -> {destino.relative_to(ROOT)}")
        programas_xls = [x for x in xls if CODIGO_RE.search(Path(x).name) or "program" in x.lower()]
        print(f"  {len(xls)} planillas .xls omitidas (openpyxl no las lee); con nombre de programa: "
              f"{len(programas_xls)}")
        for archivo in programas_xls:
            print(f"    {archivo}")
        for error in fallidas:
            print(f"  no abre: {error}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zonas", nargs="*", default=list(ZONES))
    parser.add_argument("--docs", type=Path, default=DOCS, help="carpeta con una subcarpeta por zona")
    args = parser.parse_args()
    main(args.zonas, args.docs)
