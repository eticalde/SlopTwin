"""Lee las salidas de TRANSYT 8S (`.prt`) de los informes y escribe `data/imiv/transyt_<zona>.csv`.

Una fila por arco de cada corrida: flujo, flujo de saturación, grado de saturación, demoras, detenciones,
cola máxima media y verdes, tal como los imprime la tabla de arcos del último ajuste de la corrida.
"""

import argparse
import csv
import re
import sys
import unicodedata
from pathlib import Path

# `python3 -I` no agrega la carpeta del script a sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch import ZONES  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "imiv"
OUT = ROOT / "data" / "imiv"

COLUMNAS = [
    "zona", "informe", "archivo", "titulo", "escenario", "periodo", "corte", "ajuste", "ciclo_s",
    "arco", "bus", "nodo", "flujo_veq_h", "flujo_limitado", "flujo_saturacion_veq_h", "comparte_con",
    "grado_saturacion_pct", "tiempo_crucero_s", "demora_media_s", "demora_uniforme_veq_h_h",
    "demora_aleatoria_sobresaturacion_veq_h_h", "detenciones_pct", "cola_max_media_veq", "cola_excede",
    "indice_desempeno", "verde_inicio_s", "verde_fin_s", "verde_s", "verde2_inicio_s", "verde2_fin_s",
]

TITULO_RE = re.compile(r"TITLE :-\s*(?P<titulo>.*?)\s*$")
TARJETA_CICLO_RE = re.compile(r"^\s*\(\s*2\)=\s+1\s+(?P<ciclo>\d+)")
AJUSTE_RE = re.compile(r"(?P<ajuste>INITIAL|FINAL) SETTINGS")
ENCABEZADO_TABLA_RE = re.compile(r"LINK\s+FLOW\s+SAT\s+DEGREE")
FIN_TABLA_RE = re.compile(r"^0\s+TOTAL\s")
NUMERO = r"(?:\d*\.\d+|\d+|\*+)"
# Columnas de la tabla de arcos: arco, flujo, flujo de saturación (o arco con que comparte la línea de
# detención, en los buses), grado de saturación, tiempo de crucero, demora media por veq, demora uniforme
# + aleatoria y de sobresaturación (costo), detenciones (costo), cola máxima media, exceso, índice de
# desempeño y, en los arcos semaforizados, nodo de salida e inicio y fin de cada verde.
FILA_ARCO_RE = re.compile(
    rf"^\s*(?P<arco>\d+)(?P<bus>BUS)?\s+(?P<flujo>\d+)(?P<limitado><)?\s+(?P<saturacion>\d+)(?P<marca>[SL])?"
    rf"\s+(?P<grado>{NUMERO})\s+(?P<crucero>{NUMERO})\s+(?P<demora>{NUMERO})"
    rf"\s+(?P<uniforme>{NUMERO})\s*\+\s*(?P<aleatoria>{NUMERO})\s*\(\s*{NUMERO}\s*\)"
    rf"\s+(?P<detenciones>{NUMERO})\s*\(\s*{NUMERO}\s*\)\s+(?P<cola>{NUMERO})\s*(?P<excede>\+)?"
    rf"\s+(?P<indice>{NUMERO})(?P<verdes>(?:\s+\d+)*)\s*$"
)
FILA_CANDIDATA_RE = re.compile(r"^\s+\d+(BUS)?\s+\d")
# Columnas de ancho fijo donde un valor grande se pega al siguiente: tras el flujo de saturación
# («900S1000.0») y tras el tiempo de crucero («88.31054.2» es 88.3 s de crucero y 1054.2 s de demora).
FINES_DE_COLUMNA_PEGADA = (34, 22)
ANO_RE = re.compile(r"(?<!\d)((?:19|20)\d\d)(?!\d)")

# Lo Campino nombra las corridas T + escenario + período + año: TBPM20 (base), TPPT21 (proyecto), TMPM26 (mejorado).
NOMBRE_LO_CAMPINO_RE = re.compile(r"^t(?P<escenario>[bpm])(?P<periodo>pm|pt)\d\d")
LETRA_TO_ESCENARIO = {"b": "base", "p": "proyecto", "m": "mitigado"}
# Se revisan en orden: «PROY MEJ» es mitigado antes que proyecto.
TITULO_TO_ESCENARIO = [
    (re.compile(r"\bmej|mitig|pmej"), "mitigado"),
    (re.compile(r"\bproy"), "proyecto"),
    (re.compile(r"\bbase\b"), "base"),
    (re.compile(r"\bactual\b|situacion actual"), "actual"),
]
PALABRA_TO_ESCENARIO = {
    "actual": "actual", "ac": "actual", "a": "actual",
    "base": "base", "ba": "base",
    "proy": "proyecto", "proyecto": "proyecto", "pr": "proyecto",
    "pmej": "mitigado", "mitigado": "mitigado", "mitigado2": "mitigado", "mitigado3": "mitigado",
    "mi": "mitigado", "mi2": "mitigado", "mi3": "mitigado",
}
# Códigos de período de los IMIV: L laboral; S y F fin de semana. Un «PMD» sin sufijo es mediodía laboral.
CODIGO_TO_PERIODO = {
    "pm": "punta_manana", "pml": "punta_manana", "ml": "punta_manana",
    "pmd": "mediodia", "pmdl": "mediodia",
    "pt": "punta_tarde", "ptl": "punta_tarde",
    "pmds": "sabado", "pmdf": "sabado", "pts": "sabado", "ptf": "sabado", "pms": "sabado", "pmf": "sabado",
}


def sin_tildes(texto):
    """Pasa el texto a minúsculas sin tildes."""
    return unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()


def palabras(texto):
    """Divide un nombre de archivo o carpeta en palabras alfanuméricas en minúsculas."""
    return [p for p in re.split(r"[^a-z0-9]+", sin_tildes(texto)) if p]


def escenario_de(relativa, titulo):
    """Escenario de la corrida, del título, del nombre del archivo o de las carpetas.

    Algunas corridas copiadas entre carpetas conservan un título o un nombre viejo, así que gana
    `mitigado` si el título o el nombre lo dicen; si no, el título, después el nombre y al final las carpetas.
    """
    titulo = sin_tildes(titulo)
    del_titulo = next((esc for patron, esc in TITULO_TO_ESCENARIO if patron.search(titulo)), "")
    lo_campino = NOMBRE_LO_CAMPINO_RE.match(sin_tildes(relativa.stem))
    del_nombre = LETRA_TO_ESCENARIO[lo_campino["escenario"]] if lo_campino else next(
        (PALABRA_TO_ESCENARIO[p] for p in palabras(relativa.stem) if p in PALABRA_TO_ESCENARIO), "")
    if "mitigado" in (del_titulo, del_nombre):
        return "mitigado"
    if del_titulo or del_nombre:
        return del_titulo or del_nombre
    for parte in reversed(relativa.parent.parts):
        for palabra in palabras(parte):
            if palabra in PALABRA_TO_ESCENARIO:
                return PALABRA_TO_ESCENARIO[palabra]
    return ""


def periodo_de(relativa, titulo):
    """Período de la corrida: primero el nombre del archivo y las carpetas, después el título."""
    nombre = sin_tildes(relativa.stem)
    lo_campino = NOMBRE_LO_CAMPINO_RE.match(nombre)
    if lo_campino:
        return CODIGO_TO_PERIODO[lo_campino["periodo"]]
    for parte in [relativa.stem, *reversed(relativa.parent.parts), titulo]:
        for palabra in palabras(parte):
            if palabra in CODIGO_TO_PERIODO:
                return CODIGO_TO_PERIODO[palabra]
    return ""


def corte_de(relativa, titulo):
    """Año modelado: el del título o, si no lo trae, el de la carpeta más cercana al archivo."""
    for texto in [titulo, *reversed(relativa.parent.parts)]:
        ano = ANO_RE.search(texto)
        if ano:
            return ano.group(1)
    return ""


def numero(texto):
    """Convierte un número impreso por TRANSYT; los desbordes «****» quedan vacíos."""
    if texto is None or "*" in texto:
        return ""
    return str(float(texto)) if "." in texto else texto


def separar_columnas(linea):
    """Inserta un espacio en los bordes de columna donde TRANSYT puede pegar dos valores."""
    for fin in FINES_DE_COLUMNA_PEGADA:
        linea = linea[:fin] + " " + linea[fin:]
    return linea


def fila_de(fila, ciclo):
    """Convierte una fila de la tabla de arcos en las columnas del CSV."""
    bus = bool(fila["bus"])
    verdes = [int(v) for v in fila["verdes"].split()]
    nodo, tramos = (verdes[0], verdes[1:]) if verdes else ("", [])
    inicio, fin = (tramos[0], tramos[1]) if len(tramos) >= 2 else ("", "")
    inicio2, fin2 = (tramos[2], tramos[3]) if len(tramos) >= 4 else ("", "")
    verde = (fin - inicio) % ciclo if ciclo and inicio != "" else ""
    if verde != "" and inicio2 != "":
        verde += (fin2 - inicio2) % ciclo
    comparte = fila["saturacion"] if fila["marca"] == "L" else ""
    return {
        "arco": fila["arco"],
        "bus": "si" if bus else "no",
        "nodo": nodo,
        "flujo_veq_h": fila["flujo"],
        "flujo_limitado": "si" if fila["limitado"] else "no",
        "flujo_saturacion_veq_h": "" if comparte else fila["saturacion"],
        "comparte_con": comparte,
        "grado_saturacion_pct": numero(fila["grado"]),
        "tiempo_crucero_s": numero(fila["crucero"]),
        "demora_media_s": numero(fila["demora"]),
        "demora_uniforme_veq_h_h": numero(fila["uniforme"]),
        "demora_aleatoria_sobresaturacion_veq_h_h": numero(fila["aleatoria"]),
        "detenciones_pct": numero(fila["detenciones"]),
        "cola_max_media_veq": numero(fila["cola"]),
        "cola_excede": "si" if fila["excede"] else "no",
        "indice_desempeno": numero(fila["indice"]),
        "verde_inicio_s": inicio,
        "verde_fin_s": fin,
        "verde_s": verde,
        "verde2_inicio_s": inicio2,
        "verde2_fin_s": fin2,
    }


def leer_corrida(path):
    """Lee un `.prt` de TRANSYT 8S.

    Args:
        path: archivo `.prt`.

    Returns:
        (título, ciclo en segundos, ajuste, filas de arcos como dict, líneas de arco que no se pudieron leer).
        El ajuste es `inicial` o `optimizado`; las filas salen de la tabla del último ajuste impreso.
    """
    lineas = path.read_text(encoding="latin-1").splitlines()
    titulo = next((m["titulo"] for m in map(TITULO_RE.search, lineas) if m), "")
    ciclo = next((m["ciclo"] for m in map(TARJETA_CICLO_RE.match, lineas) if m), "")
    inicios = [(i, m["ajuste"]) for i, m in ((i, AJUSTE_RE.search(l)) for i, l in enumerate(lineas)) if m]
    if not inicios:
        return titulo, ciclo, "", [], 0
    inicio, ajuste = inicios[-1]
    filas, ilegibles, en_tabla = [], 0, False
    for linea in lineas[inicio:]:
        if ENCABEZADO_TABLA_RE.search(linea):
            en_tabla = True
            continue
        if FIN_TABLA_RE.match(linea):
            break
        if not en_tabla:
            continue
        fila = FILA_ARCO_RE.match(separar_columnas(linea))
        if fila:
            filas.append(fila_de(fila, int(ciclo) if ciclo else None))
        elif FILA_CANDIDATA_RE.match(linea):
            ilegibles += 1
    return titulo, ciclo, "optimizado" if ajuste == "FINAL" else "inicial", filas, ilegibles


def leer_zona(zona, carpeta):
    """Lee todas las corridas `.prt` de una zona.

    Args:
        zona: nombre de la zona.
        carpeta: `data/raw/imiv/<zona>/`, con una carpeta por informe.

    Returns:
        (filas del CSV ordenadas, archivos leídos, archivos sin tabla de arcos, líneas ilegibles).
    """
    filas, sin_tabla, ilegibles_total = [], [], 0
    archivos = sorted(p for p in carpeta.rglob("*") if p.is_file() and p.suffix.lower() == ".prt")
    for path in archivos:
        relativa = path.relative_to(carpeta)
        informe, dentro = relativa.parts[0], Path(*relativa.parts[1:])
        titulo, ciclo, ajuste, arcos, ilegibles = leer_corrida(path)
        ilegibles_total += ilegibles
        if not arcos:
            sin_tabla.append(str(relativa))
            continue
        comun = {
            "zona": zona, "informe": informe, "archivo": str(dentro), "titulo": titulo,
            "escenario": escenario_de(dentro, titulo), "periodo": periodo_de(dentro, titulo),
            "corte": corte_de(dentro, titulo), "ajuste": ajuste, "ciclo_s": ciclo,
        }
        filas.extend({**comun, **arco} for arco in arcos)
    return filas, len(archivos), sin_tabla, ilegibles_total


def main(zonas, raw):
    for zona in zonas:
        carpeta = raw / zona
        if not carpeta.is_dir():
            print(f"{zona}: sin {carpeta}; bajar los archivos de modelación con "
                  f"`python3 apps/imiv/fetch.py --zones {zona}` o pasar --raw")
            continue
        filas, leidos, sin_tabla, ilegibles = leer_zona(zona, carpeta)
        if not leidos:
            print(f"{zona}: sin archivos .prt en {carpeta}")
            continue
        destino = OUT / f"transyt_{zona}.csv"
        with destino.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=COLUMNAS)
            writer.writeheader()
            writer.writerows(filas)
        informes = len({f["informe"] for f in filas})
        corridas = len({(f["informe"], f["archivo"]) for f in filas})
        print(f"{zona}: {leidos} .prt, {corridas} corridas de {informes} informes, {len(filas)} arcos, "
              f"{len(sin_tabla)} sin tabla, {ilegibles} líneas ilegibles -> {destino.relative_to(ROOT)}")
        for archivo in sin_tabla:
            print(f"  sin tabla de arcos: {archivo}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zonas", nargs="*", default=list(ZONES))
    parser.add_argument("--raw", type=Path, default=RAW, help="carpeta con una subcarpeta por zona")
    args = parser.parse_args()
    main(args.zonas, args.raw)
