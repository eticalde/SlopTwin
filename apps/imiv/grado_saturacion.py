"""Lee de los PDF de los informes el grado de saturación por arco SATURN y los flujos de saturación por tipo de pista.

Escribe `data/imiv/grado_saturacion_<zona>.csv` y `data/imiv/flujos_saturacion_<zona>.csv`.
"""

import concurrent.futures as cf
import csv
import re
import sys
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from pathlib import Path

# `python3 -I` no agrega la carpeta del script a sys.path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch import ZONES  # noqa: E402
from informes import (  # noqa: E402
    ANO_RE, DOCS, FUENTE_RE, IMIV, INDICE_RE, MITIGADO_RE, ROOT, TITULO_CUADRO_RE,
    _celdas, _numero, _plano, _sin_repetidas, _tablas, _texto, extraer_documento,
)

RAW = ROOT / "data" / "raw" / "imiv"
HILOS = 8

COLUMNAS_GS = [
    "informe", "cuadro", "escenario", "corte", "etapa", "periodo", "arco", "a_nodo", "b_nodo", "gs",
    "pagina", "archivo",
]
COLUMNAS_FLUJOS = ["informe", "cuadro", "tipo_pista", "flujo_ade_h_pista", "nota", "pagina", "archivo"]

# Un encabezado de tabla de arcos SATURN nombra los nodos de entrada y salida, y no un tercer nodo (giros).
ENCABEZADO_NODOS_RE = re.compile(r"\bnodo\s*_?\s*a(?:\b|(?=nodo))|\bnodo\s+nodo\b")
NODO_A_RE = re.compile(r"\bnodo\s*_?\s*a(?=\b|nodo)|\bnodo\s+(?=nodo\b)")
NODO_C_RE = re.compile(r"\bnodo\s*_?\s*c\b")
ETIQUETA_GS_RE = re.compile(r"satur|gr\.?\s*sat|\bx\s*\(%\)")
MEDIDAS_RE = re.compile(r"\bcap|\bvel|flujo|demora|tpo\.|paradas|long\.")
CODIGO_PERIODO_RE = re.compile(r"^(P[MT]D?(-?[LFS])?|MD)$", re.I)
CODIGO_PERIODO_EN_TEXTO_RE = re.compile(r"(?<![\w-])(P[MT]D?(?:-?[LFS])?|MD)(?![\w-])")
PALABRAS_TO_PERIODO = [("mediod", "PMD"), ("manana", "PM"), ("tarde", "PT")]
SIT_RE = re.compile(r"sit:\s*(?P<sit>\w+),\s*ano:\s*(?P<ano>\d{4}),\s*per:\s*(?P<per>\w+)")
ETAPA_RE = re.compile(r"\betapa\s+(?P<etapa>[ivx]+|\d+)\b")
# Los títulos de sección que nombran la situación modelada: «6.2.2 Resultados Modelación Situación Base».
SECCION_RE = re.compile(r"^\s*(\d+(\.\d+)*\.?|[ivx]+\.)?\s*\D{0,60}situaci[oó]n\s+(actual|base|con proyecto|proyecto|mitigad)")
LARGO_MAX_SECCION = 100
FILA_ARCO_RE = re.compile(r"^\s*(?P<a>\d{1,6})\s+(?P<b>\d{1,6})\s+(?P<resto>-?\d.*?)\s*$")
VALOR_RE = re.compile(r"^-?\d+([.,]\d+)?%?$")
LINEAS_ENCABEZADO_ARRIBA = 4
LINEAS_HASTA_PRIMERA_FILA = 6
LINEAS_TITULO_ARRIBA = 6
# El grado de saturación se imprime en %; sobre este valor la fila está mal leída.
GS_MAX_PCT = 400.0

TITULO_FLUJOS_RE = re.compile(r"flujos?\s+de\s+saturacion(?!\s+por\s+arco)")
FLUJO_MIN_ADE, FLUJO_MAX_ADE = 800.0, 3000.0
LINEAS_MAX_TABLA_FLUJOS = 25


def _escenario(texto_plano: str):
    """Situación modelada que nombra un texto: actual, base, proyecto o mitigado; None si no nombra ninguna."""
    if MITIGADO_RE.search(texto_plano):
        return "mitigado"
    if re.search(r"con proyecto|\bproyecto\b|\bproy\b", texto_plano):
        return "proyecto"
    if re.search(r"\bbase\b|sin proyecto", texto_plano):
        return "base"
    if re.search(r"\bactual\b", texto_plano):
        return "actual"
    return None


def _periodo(texto: str):
    """Código de período impreso en un texto («PM-L», «PT»), o el que corresponde a sus palabras («punta tarde»)."""
    m = CODIGO_PERIODO_EN_TEXTO_RE.search(texto)
    if m:
        return m.group(1).upper()
    plano = _plano(texto)
    return next((codigo for palabra, codigo in PALABRAS_TO_PERIODO if palabra in plano), None)


def _gs(texto: str):
    """Grado de saturación en % de una celda («30,2%», «95.0%», «18%», «102.7»)."""
    if not VALOR_RE.match(texto):
        return None
    return float(texto.rstrip("%").replace(",", "."))


def _cuadro(titulo_plano: str) -> str:
    """Número del cuadro de un título: «Cuadro 7-6», «Tabla 137»."""
    m = re.match(r"^\s*(cuadro|tabla)\s*(n\s*[o°º]?\.?\s*)?(\d+([.-]\d+)*)", titulo_plano)
    return f"{m.group(1).capitalize()} {m.group(3)}" if m else ""


def _es_titulo(plano: str, linea: str) -> bool:
    """Si la línea es el título de un cuadro, y no una entrada del índice."""
    return bool(TITULO_CUADRO_RE.match(plano)) and not INDICE_RE.search(linea)


@dataclass
class Columna:
    """Columna de grado de saturación de un bloque: su posición en la línea y lo que dice su encabezado."""

    centro: float
    periodo: str = ""
    corte: str = ""
    etapa: str = ""
    escenario: str = ""


@dataclass
class Bloque:
    """Tramo de una tabla de arcos entre su encabezado y la última fila de la página."""

    inicio: int
    filas: list = field(default_factory=list)
    columnas: list = field(default_factory=list)
    multiperiodo: bool = False
    posiciones_nodo_a: list = field(default_factory=list)
    contexto: str = ""


def _columnas_por_periodo(encabezado):
    """Columnas de una tabla que trae un grado de saturación por período: una por código impreso.

    El año y la etapa de cada columna salen del grupo del encabezado que la cubre («Etapa I - 2026»).
    """
    linea_periodos = next(
        (linea for linea in encabezado if len(_celdas(linea)) >= 2 and all(CODIGO_PERIODO_RE.match(c) for _, c in _celdas(linea))),
        None,
    )
    if not linea_periodos:
        return []
    columnas = [Columna(centro=inicio + len(c) / 2, periodo=c.upper()) for inicio, c in _celdas(linea_periodos)]
    grupos = []
    for linea in encabezado:
        for inicio, celda in _celdas(linea):
            ano, etapa = ANO_RE.search(celda), ETAPA_RE.search(_plano(celda))
            if ano or etapa:
                grupos.append((inicio + len(celda) / 2, ano.group(1) if ano else "", etapa.group("etapa").upper() if etapa else ""))
    if grupos:
        por_grupo = len(columnas) // len(grupos) if len(columnas) % len(grupos) == 0 else 0
        for i, columna in enumerate(columnas):
            if por_grupo:
                _, columna.corte, columna.etapa = grupos[i // por_grupo]
            else:
                _, columna.corte, columna.etapa = min(grupos, key=lambda g: abs(g[0] - columna.centro))
    return columnas


def _columnas_por_bloque(encabezado, linea_nodos):
    """Columnas de una tabla con un bloque de medidas por período (el grado de saturación es la última de cada bloque).

    Un encabezado «Sit: BASE, Año: 2027, Per: PM» sobre cada bloque da su situación, año y período.
    """
    posiciones = [m.start() for m in NODO_A_RE.finditer(_plano(linea_nodos))] or [0]
    columnas = [Columna(centro=p) for p in posiciones]
    for linea in encabezado:
        for m in SIT_RE.finditer(_plano(linea)):
            columna = min(columnas, key=lambda c: abs(c.centro - m.start()))
            columna.escenario = _escenario(m.group("sit")) or ""
            columna.corte = m.group("ano")
            columna.periodo = m.group("per").upper()
    return columnas, posiciones


def _valores_de_fila(bloque: Bloque, linea: str):
    """Grado de saturación de cada columna en una fila: [(columna, a_nodo, b_nodo, gs)], o None si no se puede leer."""
    celdas = _celdas(linea)
    tokens = [(inicio + i, t) for inicio, celda in celdas for i, t in _tokens_con_posicion(celda)]
    if any(not VALOR_RE.match(t) for _, t in tokens):
        return None
    if bloque.multiperiodo:
        a, b = tokens[0][1], tokens[1][1]
        valores = tokens[2:]
        if len(valores) == len(bloque.columnas):
            pares = zip(bloque.columnas, valores)
        else:
            pares = [(min(bloque.columnas, key=lambda c: abs(c.centro - (p + len(t) / 2))), (p, t)) for p, t in valores]
            if len({id(c) for c, _ in pares}) != len(pares):
                return None
        return [(c, a, b, _gs(t)) for c, (_, t) in pares]
    tamano = _tamano_bloque(bloque)
    if not tamano or len(tokens) % tamano:
        return None
    resultado = []
    for k in range(0, len(tokens), tamano):
        grupo = tokens[k:k + tamano]
        if not (grupo[0][1].isdigit() and grupo[1][1].isdigit()):
            return None
        indice = max((i for i, p in enumerate(bloque.posiciones_nodo_a) if p <= grupo[0][0] + 6), default=0)
        resultado.append((bloque.columnas[indice], grupo[0][1], grupo[1][1], _gs(grupo[-1][1])))
    return resultado


def _tokens_con_posicion(celda: str):
    """Palabras de una celda con su desplazamiento dentro de ella."""
    return [(m.start(), m.group()) for m in re.finditer(r"\S+", celda)]


def _tamano_bloque(bloque: Bloque):
    """Número de celdas por bloque de período: el más común entre las filas completas."""
    largos = Counter(len(linea.split()) for _, linea in bloque.filas)
    completos = [n for n, _ in largos.most_common() if n % len(bloque.columnas) == 0]
    return completos[0] // len(bloque.columnas) if completos else None


def _bloques(lineas):
    """Bloques de tabla de arcos SATURN con columna de grado de saturación, en orden."""
    bloques = []
    i = 0
    while i < len(lineas):
        _, linea, plano = lineas[i]
        if not ENCABEZADO_NODOS_RE.search(plano) or NODO_C_RE.search(plano):
            i += 1
            continue
        primera = next(
            (j for j in range(i + 1, min(i + 1 + LINEAS_HASTA_PRIMERA_FILA, len(lineas))) if FILA_ARCO_RE.match(lineas[j][1])),
            None,
        )
        if primera is None:
            i += 1
            continue
        desde = max(0, i - LINEAS_ENCABEZADO_ARRIBA)
        if bloques and bloques[-1].filas:
            desde = max(desde, bloques[-1].filas[-1][0] + 1)
        encabezado = [l for _, l, _ in lineas[desde:primera]]
        texto_encabezado = _plano(" ".join(encabezado))
        if not ETIQUETA_GS_RE.search(texto_encabezado):
            i += 1
            continue
        bloque = Bloque(inicio=i, contexto=texto_encabezado)
        columnas = [] if MEDIDAS_RE.search(texto_encabezado) else _columnas_por_periodo(encabezado)
        if columnas:
            bloque.columnas, bloque.multiperiodo = columnas, True
        else:
            bloque.columnas, bloque.posiciones_nodo_a = _columnas_por_bloque(encabezado, linea)
        j = primera
        while j < len(lineas):
            _, siguiente, siguiente_plano = lineas[j]
            if FILA_ARCO_RE.match(siguiente):
                bloque.filas.append((j, siguiente))
            elif siguiente.strip():
                break
            j += 1
        bloques.append(bloque)
        i = j
    return bloques


def _titulos(lineas):
    """Índices de las líneas que son títulos de cuadro, y si cada uno va debajo de su tabla."""
    titulos = []
    for i, (_, linea, plano) in enumerate(lineas):
        if _es_titulo(plano, linea):
            anterior = next((lineas[k][1] for k in range(i - 1, max(-1, i - 4), -1) if lineas[k][1].strip()), "")
            titulos.append((i, bool(FILA_ARCO_RE.match(anterior))))
    return titulos


def _contexto_de_bloque(bloque, lineas, titulos, titulos_abajo, secciones):
    """Título, situación, período, año y etapa que valen para todo el bloque, del texto que lo rodea."""
    ultima = bloque.filas[-1][0]
    if titulos_abajo:
        titulo = next((i for i, _ in titulos if i > ultima), None)
    else:
        titulo = next((i for i, _ in reversed(titulos) if i < bloque.inicio), None)
    texto_titulo = lineas[titulo][2] if titulo is not None else ""
    seccion = next((lineas[i][2] for i in reversed(secciones) if i < bloque.inicio), "")
    previas = [lineas[k][2] for k in range(max(0, bloque.inicio - LINEAS_ENCABEZADO_ARRIBA - 2), bloque.inicio)]
    # La sección manda sobre las etiquetas de la tabla: hay informes que copian «Base» en las tablas con proyecto.
    textos = [texto_titulo, seccion, bloque.contexto, *previas]
    escenario = next((e for e in (_escenario(t) for t in textos) if e), "")
    periodo = next((p for p in (_periodo(lineas[titulo][1]) if titulo is not None else None, *(_periodo(t) for t in reversed(previas))) if p), "")
    # El año sale solo del título: las líneas previas traen la fecha del pie de página.
    ano = ANO_RE.search(texto_titulo)
    etapa = ETAPA_RE.search(texto_titulo) or ETAPA_RE.search(" ".join(previas))
    return {
        "cuadro": _cuadro(texto_titulo),
        "escenario": escenario,
        "periodo": periodo,
        "corte": ano.group(1) if ano else "",
        "etapa": etapa.group("etapa").upper() if etapa else "",
    }


def grados_de_saturacion(doc):
    """Filas de grado de saturación por arco de las tablas SATURN de un informe.

    Args:
        doc: documento con texto, de `informes.extraer_documento`.

    Returns:
        Tupla (filas, descartadas): las filas con las columnas de grado_saturacion_<zona>.csv salvo
        `informe` y `archivo`, y cuántas filas de tabla no se pudieron leer.
    """
    lineas = doc.lineas
    bloques = _bloques(lineas)
    if not bloques:
        return [], 0
    titulos = _titulos(lineas)
    # Hay consultoras que ponen el título bajo la tabla. Se decide por informe, según dónde quedan más
    # títulos pegados a una tabla de arcos: sobre su encabezado o bajo su última fila.
    arriba = sum(
        any(b.inicio - LINEAS_TITULO_ARRIBA <= i < b.inicio for i, _ in titulos) for b in bloques
    )
    titulos_abajo = sum(abajo for _, abajo in titulos) > arriba
    secciones = [
        i for i, (_, linea, plano) in enumerate(lineas)
        if len(linea.strip()) <= LARGO_MAX_SECCION and SECCION_RE.match(plano) and not INDICE_RE.search(linea)
    ]
    filas, descartadas = [], 0
    anterior = None
    for bloque in bloques:
        contexto = _contexto_de_bloque(bloque, lineas, titulos, titulos_abajo, secciones)
        # Una tabla que sigue en otra página repite el encabezado pero no el título ni la situación.
        if anterior and not contexto["periodo"] and not bloque.multiperiodo:
            contexto = {**anterior, "cuadro": contexto["cuadro"] or anterior["cuadro"]}
        anterior = contexto
        for indice, linea in bloque.filas:
            valores = _valores_de_fila(bloque, linea)
            if not valores or any(gs is None or gs > GS_MAX_PCT for *_, gs in valores):
                descartadas += 1
                continue
            for columna, a, b, gs in valores:
                filas.append({
                    "cuadro": contexto["cuadro"],
                    "escenario": columna.escenario or contexto["escenario"],
                    "corte": columna.corte or contexto["corte"],
                    "etapa": columna.etapa or contexto["etapa"],
                    "periodo": columna.periodo or contexto["periodo"],
                    "arco": f"{a}-{b}", "a_nodo": a, "b_nodo": b, "gs": gs,
                    "pagina": lineas[indice][0],
                })
    return filas, descartadas


def _flujo(celda: str):
    """Flujo de saturación en ADE/h de una celda, o None si no es un número en el rango de un flujo por pista."""
    valor = _numero(celda)
    return valor if valor is not None and FLUJO_MIN_ADE <= valor <= FLUJO_MAX_ADE else None


def _celdas_de_pista(celdas):
    """Separa las celdas de encabezado que juntan varias pistas con un solo espacio («Pista Derecha Pista Izquierda»)."""
    separadas = []
    for inicio, celda in celdas:
        cortes = [m.start() for m in re.finditer(r"(?i)\bpista\b", celda)] or [0]
        if cortes[0] != 0:
            cortes = [0] + cortes
        for desde, hasta in zip(cortes, cortes[1:] + [len(celda)]):
            separadas.append((inicio + desde, celda[desde:hasta].strip()))
    return separadas


def flujos_de_saturacion(doc):
    """Flujos de saturación por tipo de pista de los cuadros «Flujos de saturación utilizados» o «básicos».

    Una fila «Sólo Autos   2.000» da el tipo de pista y su flujo. Si una fila trae varios flujos, el tipo
    de pista es el encabezado de cada columna y la etiqueta de la fila va en `nota`.

    Args:
        doc: documento con texto, de `informes.extraer_documento`.

    Returns:
        Filas con las columnas de flujos_saturacion_<zona>.csv salvo `informe` y `archivo`.
    """
    filas = []
    for titulo, pagina, cuerpo in _tablas(doc.lineas, TITULO_FLUJOS_RE):
        nota = "basico" if "basico" in titulo else "base" if re.search(r"\bbase\b", titulo) else "utilizado"
        encabezado = None
        for linea in cuerpo[:LINEAS_MAX_TABLA_FLUJOS]:
            celdas = _celdas(linea)
            flujos = [(inicio, celda, _flujo(celda)) for inicio, celda in celdas if _flujo(celda) is not None]
            etiquetas = [celda for inicio, celda in celdas if _numero(celda) is None]
            if not flujos:
                if len(celdas) >= 2 and not any(_numero(c) is not None for _, c in celdas):
                    encabezado = _celdas_de_pista(celdas)
                continue
            if len(flujos) == 1 and etiquetas:
                filas.append({"tipo_pista": " ".join(etiquetas), "flujo_ade_h_pista": flujos[0][2], "nota": nota})
            elif encabezado:
                for inicio, celda, valor in flujos:
                    columna = min(encabezado, key=lambda c: abs(c[0] + len(c[1]) / 2 - (inicio + len(celda) / 2)))[1]
                    filas.append({"tipo_pista": columna, "flujo_ade_h_pista": valor, "nota": f"{nota}; {' '.join(etiquetas)}".strip("; ")})
        for fila in filas:
            fila.setdefault("cuadro", _cuadro(titulo))
            fila.setdefault("pagina", pagina)
    return filas


def _carpeta_documentos(zona: str):
    """Carpeta con los informes de la zona: la copia versionada en docs/ o, si no está, la descarga completa."""
    for carpeta in (DOCS / zona, RAW / zona):
        if carpeta.is_dir():
            return carpeta
    return None


def _parecido_al_informe(carpeta: str, archivo: str) -> int:
    """Palabras del nombre de la carpeta que aparecen en el nombre del PDF.

    Hay carpetas que traen el informe de otro proyecto del mismo titular; este puntaje lo deja atrás.
    """
    palabras = {p for p in re.findall(r"[a-z]{4,}", _plano(carpeta))}
    return sum(p in _plano(archivo) for p in palabras)


def _escribir(nombre, columnas, filas):
    """Escribe un CSV de data/imiv/ con encabezado."""
    with open(IMIV / nombre, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columnas)
        writer.writeheader()
        writer.writerows({c: _texto(f.get(c)) for c in columnas} for f in filas)


def procesar_zona(zona: str, raiz: Path) -> None:
    """Lee los PDF de los informes de una zona y escribe sus dos CSV.

    De cada informe se usa, para el grado de saturación, un solo PDF: una carpeta suele traer varias versiones
    del mismo informe con resultados distintos. Gana el que comparte más palabras con el nombre de la carpeta,
    después el que da más filas y después el último por nombre.

    Args:
        zona: nombre de la zona de `ZONES`.
        raiz: carpeta con una subcarpeta por informe.

    Returns:
        Nada. Escribe grado_saturacion_<zona>.csv y flujos_saturacion_<zona>.csv e imprime la cobertura.
    """
    carpetas = sorted(p for p in raiz.iterdir() if p.is_dir())
    pdfs = [(c, p) for c in carpetas for p in sorted(c.rglob("*")) if p.is_file() and p.suffix.lower() == ".pdf"]
    with cf.ThreadPoolExecutor(HILOS) as pool:
        documentos = list(pool.map(lambda cp: extraer_documento(*cp), pdfs))
    carpeta_to_documentos = defaultdict(list)
    for (carpeta, _), doc in zip(pdfs, documentos):
        carpeta_to_documentos[carpeta].append(doc)

    grados, flujos = [], []
    informe_to_resumen = {}
    for carpeta in carpetas:
        mejor, descartadas_mejor, archivo_mejor = [], 0, ""
        flujos_informe = []
        mejor_clave = None
        for doc in carpeta_to_documentos[carpeta]:
            if not doc.con_texto:
                continue
            filas, descartadas = grados_de_saturacion(doc)
            clave = (_parecido_al_informe(carpeta.name, doc.nombre), len(filas), doc.nombre)
            if filas and (mejor_clave is None or clave > mejor_clave):
                mejor, descartadas_mejor, archivo_mejor, mejor_clave = filas, descartadas, doc.nombre, clave
            flujos_informe += [{"informe": carpeta.name, **f, "archivo": doc.nombre} for f in flujos_de_saturacion(doc)]
        if mejor:
            grados += _sin_repetidas({"informe": carpeta.name, **f, "archivo": archivo_mejor} for f in mejor)
            informe_to_resumen[carpeta.name] = (archivo_mejor, len(mejor), descartadas_mejor)
        # Los discos y versiones de un informe repiten los mismos cuadros: se deja cada valor una vez.
        vistos = set()
        for fila in flujos_informe:
            clave = (fila["cuadro"], fila["tipo_pista"], fila["flujo_ade_h_pista"], fila["nota"])
            if clave not in vistos:
                vistos.add(clave)
                flujos.append(fila)

    _escribir(f"grado_saturacion_{zona}.csv", COLUMNAS_GS, grados)
    _escribir(f"flujos_saturacion_{zona}.csv", COLUMNAS_FLUJOS, flujos)
    print(f"{zona}: grado_saturacion {len(grados)} filas de {len(informe_to_resumen)} informes; "
          f"flujos_saturacion {len(flujos)} filas de {len({f['informe'] for f in flujos})} informes")
    tabla_to_filas = Counter((f["informe"], f["cuadro"], f["escenario"]) for f in grados)
    for informe, (archivo, n, descartadas) in informe_to_resumen.items():
        print(f"  {informe}: {n} filas, {descartadas} filas de tabla descartadas ({archivo})")
        por_escenario = defaultdict(int)
        for (inf, _, escenario), cuenta in tabla_to_filas.items():
            if inf == informe:
                por_escenario[escenario or "(sin escenario)"] += cuenta
        print("    " + ", ".join(f"{e} {c}" for e, c in sorted(por_escenario.items())))


def main(zonas):
    """Procesa las zonas pedidas, o todas las de `ZONES` si no se indica ninguna.

    Args:
        zonas: nombres de zona de la línea de comandos.

    Returns:
        Nada.
    """
    for zona in zonas or ZONES:
        raiz = _carpeta_documentos(zona)
        if not raiz:
            print(
                f"{zona}: se omite, falta data/imiv/docs/{zona}/ y data/raw/imiv/{zona}/. Bájalo con "
                f"python3 apps/imiv/fetch.py --zones {zona}"
            )
            continue
        procesar_zona(zona, raiz)


if __name__ == "__main__":
    main(sys.argv[1:])
