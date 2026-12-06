import concurrent.futures as cf
import csv
import datetime as dt
import json
import math
import re
import subprocess
import sys
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from functools import cached_property
from pathlib import Path

from fetch import ZONES

ROOT = Path(__file__).resolve().parents[2]
IMIV = ROOT / "data" / "imiv"
DOCS = IMIV / "docs"

PDFTOTEXT = "pdftotext"
# Bajo este promedio de caracteres por página el PDF es un escaneo sin capa de texto.
MIN_CARACTERES_POR_PAGINA = 100
# La ficha SEIM que traen algunos informes va en las primeras páginas.
PAGINAS_FICHA_EN_INFORME = 15
MAX_LINEAS_TABLA = 400
TOLERANCIA_GEH = 0.1
TOLERANCIA_IMPACTO_PCT = 0.1
TOLERANCIA_SUMA_USOS = 0.01
# Art. 3.6.11 del DS 30: hay semejanza si el impacto no supera el 5 % del costo social base.
UMBRAL_SEMEJANZA_PCT = 5.0

COLUMNAS_INFORMES = [
    "informe", "nombre", "tipo", "fecha", "consultora", "titular", "lon", "lat", "carpeta",
    "superficie_m2", "usos", "veh_h_pm", "veh_h_md", "veh_h_pt", "veh_h_sab",
    "impacto_max_pct", "impacto_max_periodo", "impacto_max_corte", "arcos_no_cumplen",
    "resolucion", "resolucion_numero", "resolucion_fecha", "estado", "fuente",
]
COLUMNAS_IMPACTO = ["informe", "corte", "periodo", "costo_base", "costo_proyecto", "impacto_pct", "cumple"]
COLUMNAS_RAZONES = ["informe", "resolucion_numero", "n", "texto"]
COLUMNAS_SATURACION = ["informe", "arco", "interseccion"]
COLUMNAS_GEH = [
    "informe", "periodo", "a_nodo", "b_nodo", "c_nodo", "observado", "modelado", "capacidad", "geh",
]
CAMPOS_CATALOGO = ["nombre", "tipo", "fecha", "consultora", "titular", "lon", "lat", "carpeta"]
# Punto del terreno que imprime el informe. Solo informes.py lo lee: los CSV de la lectura asistida no lo traen.
COLUMNAS_PUNTO_INFORME = ["lon_informe", "lat_informe"]
# El catálogo ubica muchos proyectos a algunos km de su terreno. Un punto impreso más lejos que esto es de otro
# proyecto o tiene un error de tipeo.
DISTANCIA_MAX_PUNTO_CATALOGO_M = 10_000
M_POR_GRADO = 111_320

# Códigos de período de los IMIV (sin guiones y en mayúsculas). L es laboral; F, S son fin de semana.
PERIODO_TO_COLUMNA = {
    "PML": "veh_h_pm", "PM": "veh_h_pm",
    "PMDL": "veh_h_md",
    "PTL": "veh_h_pt", "PT": "veh_h_pt",
    "PMDF": "veh_h_sab", "PTF": "veh_h_sab", "PMF": "veh_h_sab",
    "PMDS": "veh_h_sab", "PTS": "veh_h_sab", "PMS": "veh_h_sab",
}
# Se revisan en orden: un título «Punta Mediodía Sábado» es sábado antes que mediodía.
TITULO_GEH_TO_PERIODO = [
    ("sabado", "sabado"), ("fin de", "sabado"), ("festivo", "sabado"),
    ("mediodia", "mediodia"), ("manana", "punta_manana"), ("tarde", "punta_tarde"),
]
ETIQUETAS_USO = {"destino", "clase", "tipo de proyecto", "tipo uso de suelo", "tipo de uso de suelo"}
ETIQUETAS_NOMBRE_USO = ["destino", "clase", "tipo de proyecto"]
SIN_VALOR = {"", "-"}

# Los patrones de títulos y etiquetas se aplican al texto sin tildes y en minúsculas.
TITULO_CUADRO_RE = re.compile(r"^\s*(cuadro|tabla)\s*(no?\.?\s*)?\d+([.-]\d+)*")
INDICE_RE = re.compile(r"\.{4,}")
FUENTE_RE = re.compile(r"^\s*fuente\b")
TITULO_INDUCIDO_RE = re.compile(r"flujos?\s+(vehiculares?\s+)?(total(es)?\s+)?inducidos?")
TITULO_OTROS_MODOS_RE = re.compile(r"otros modos|peaton|ciclo|public|matriz")
TITULO_IMPACTO_RE = re.compile(
    r"impacto del proyecto|impacto por incremento del flujo|variacion (porcentual|%) del (impacto|costo social)"
    r"|comparacion entre situaciones base y proyecto"
)
# Títulos de resultados de una situación («Resumen Salidas 2024 Sit. Proyecto»); su año es el corte de un cuadro de
# impacto que no lo trae.
TITULO_SITUACION_RE = re.compile(r"\bsit(uacion|\.)?\s+(base|(con\s+)?proyecto)\b")
# El cuadro del proyecto mitigado o mejorado lo dice en el título o en su alternativa («PROYMIT», «MEJORADO»).
MITIGADO_RE = re.compile(r"mitig|proymit|mejorad|proyecto mej")
TITULO_SATURACION_RE = re.compile(r"supera\w*\s+(el\s+)?grado\s+de\s+saturacion")
TITULO_GEH_RE = re.compile(r"observados?\s+y\s+(simulados?|modelados?)")
ETAPAS_RE = re.compile(r"etapas?\s*([\d\s+y,]+)")
OBSERVADO_RE = re.compile(r"\b(count|conteo|observado|target)\b")
MODELADO_RE = re.compile(r"\b(modelled|modelado|simulado|assigned)\b")
EDIFICADA_RE = re.compile(r"^edificada(\s+total)?(\s+\d{1,2})?\s*:?\s*(?P<valor>[\d.,]+)?$")
SUPERFICIE_USO_RE = re.compile(r"^superficie\s+(total|edificada|util)\s*\(m2\)(/100)?\s*:?(\s+\d{1,2})?$")

# Estos patrones se aplican al texto original.
CELDA_RE = re.compile(r"\S+(?: \S+)*")
NUMERO_RE = re.compile(r"-?\d[\d.,]*")
NOTA_RE = re.compile(r"^\d{1,2}$")
# Número de campo de la ficha, a veces pegado a otro carácter («37,1»).
NUMERO_CAMPO_RE = re.compile(r"^\d{1,2}(,\d)?$")
PERIODO_RE = r"(?<![\w-])(?P<periodo>P[MT]D?(?:-?[LFS])?)"
FILA_INDUCIDO_RE = re.compile(PERIODO_RE + r"\s+(?P<valores>-?\d[\d.,]*(?:\s+-?\d[\d.,]*)*)\s*$", re.I)
# En los cuadros de impacto el mediodía también se escribe «MD», y algunos escriben el período entero («Punta Mañana»).
PERIODO_IMPACTO_RE = r"(?<![\w-])(?P<periodo>P[MT]D?(?:-?[LFS])?|MD|Punta\s+(?:Ma[ñn]ana|Medio\s?d[ií]a|Tarde))"
FILA_IMPACTO_RE = re.compile(
    PERIODO_IMPACTO_RE + r"\s+(?P<valores>[-$\d.,%\s]*\d%?)\s*(?P<cumple>S[IÍ]|NO)?\s*$", re.I
)
ANO_RE = re.compile(r"\b(20\d\d)\b")
LATITUD_RE = re.compile(r"latitud[^\d-]{0,30}(-\s?\d{1,2}[.,]\d{3,})", re.I)
LONGITUD_RE = re.compile(r"longitud[^\d-]{0,30}(-\s?\d{1,3}[.,]\d{3,})", re.I)
FILA_ARCO_RE = re.compile(r"^\s*(?P<arco>\d+\s*-\s*\d+)\s{2,}(?P<interseccion>\S.*?)\s*$")
FILA_NUMERICA_RE = re.compile(r"^\s*-?\d[\d.,]*(\s+-?\d[\d.,]*)+\s*$")
INFORME_ARCHIVO_RE = re.compile(r"informe|imiv|eistu|ivb|avb|mho", re.I)
RESOLUCION_ARCHIVO_RE = re.compile(r"resoluci|(^|[^a-z])rex([^a-z]|$)|rechaz|aprueba|resapr", re.I)
RESOLUCION_ENCABEZADO_RE = re.compile(r"Resoluci[oó]n\s+Exenta\s+N", re.I)
NUMERO_RESOLUCION_RE = re.compile(r"Resoluci[oó]n\s+Exenta\s+N[°º]?\s*(\d[\d./-]*\d)", re.I)
NUMERO_ORD_RE = re.compile(r"ORD\.?\s*(?:[A-Z]+\s*/\s*)*N[°º]\s*(\d+)")
FECHA_NUMERICA_RE = re.compile(r"^\s*[^\W\d_][\w .]*,\s*(\d{1,2})/(\d{1,2})/(\d{4})\s*$", re.M)
FECHA_TEXTO_RE = re.compile(
    r"^\s*[^\W\d_][\w .]*,\s*(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de|del)\s+(\d{4})", re.M | re.I
)
VISTO_RE = re.compile(r"\bVISTOS?\s*:")
RAZONES_RE = re.compile(r"por\s+(las\s+siguientes\s+razones|los\s+motivos\s+que\s+se\s+describen?)\s*:?", re.I)
RESUELVO_RE = re.compile(r"^.*\bRESUELVO\b", re.M)
ITEM_RE = re.compile(r"^\s*(\d{1,2})[.-]\s+", re.M)
VINETA_RE = re.compile(r"[\ue000-\uf8ff]")
DESISTIDO_RE = re.compile(r"desist", re.I)
RECHAZADO_RE = re.compile(r"rechaz", re.I)
APROBADO_RE = re.compile(r"aprueba|apru[eé]base|aprobado|resapr", re.I)

MESES = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7,
    "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}


def _plano(texto: str) -> str:
    """Texto sin tildes y en minúsculas, para comparar etiquetas y títulos."""
    return unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()


def _numero(texto: str):
    """Convierte «40.633,34», «26,821.34», «13.812» o «2,84%» a float.

    Un solo separador seguido de exactamente tres dígitos es de miles; si no, es decimal.
    """
    t = texto.replace("$", "").replace(" ", "").rstrip("%")
    if not re.fullmatch(r"-?\d[\d.,]*", t):
        return None
    separadores = set(re.findall(r"[.,]", t))
    if not separadores:
        return float(t)
    ultimo = max(t.rfind("."), t.rfind(","))
    decimales = t[ultimo + 1:]
    if len(separadores) == 2 or len(decimales) != 3:
        entero = re.sub(r"[.,]", "", t[:ultimo])
        return float(f"{entero}.{decimales or 0}")
    return float(re.sub(r"[.,]", "", t))


@dataclass
class Documento:
    """Un PDF de la carpeta del informe, con su texto separado por página."""

    nombre: str
    paginas: list[str]
    con_texto: bool
    es_ficha: bool
    es_resolucion: bool

    @cached_property
    def lineas(self):
        """Lista de (página, línea original, línea sin tildes) del documento."""
        return [(n, linea, _plano(linea)) for n, pagina in enumerate(self.paginas, 1) for linea in pagina.splitlines()]

    @property
    def lineas_ficha(self):
        """Líneas donde buscar la ficha SEIM: todo el PDF si es una ficha, o sus primeras páginas si es un informe."""
        if self.es_ficha:
            return self.lineas
        return [linea for linea in self.lineas if linea[0] <= PAGINAS_FICHA_EN_INFORME]


def extraer_documento(carpeta: Path, pdf: Path) -> Documento:
    """Extrae el texto de un PDF con `pdftotext -layout` y lo clasifica.

    Args:
        carpeta: carpeta del informe, para guardar el nombre relativo del PDF.
        pdf: ruta del PDF.

    Returns:
        El documento con sus páginas. `con_texto` es falso si el PDF es un escaneo o no se pudo leer.
    """
    try:
        salida = subprocess.run([PDFTOTEXT, "-layout", str(pdf), "-"], capture_output=True, timeout=300)
        texto = salida.stdout.decode("utf-8", "replace")
    except (OSError, subprocess.TimeoutExpired):
        texto = ""
    paginas = texto.split("\f")
    caracteres = sum(len(p.strip()) for p in paginas)
    con_texto = caracteres >= MIN_CARACTERES_POR_PAGINA * max(1, len(paginas) - 1)
    nombre = str(pdf.relative_to(carpeta))
    encabezado = "\n".join(paginas[0].splitlines()[:10]) if paginas else ""
    return Documento(
        nombre=nombre,
        paginas=paginas,
        con_texto=con_texto,
        es_ficha="ficha" in _plano(pdf.name),
        es_resolucion=bool(RESOLUCION_ARCHIVO_RE.search(pdf.name) or RESOLUCION_ENCABEZADO_RE.search(encabezado)),
    )


def _celdas(linea: str):
    """Celdas de una línea de tabla (texto separado por dos o más espacios), con su columna de inicio."""
    return [(m.start(), m.group()) for m in CELDA_RE.finditer(linea)]


def _superficie_total(lineas):
    """Superficie edificada total de la ficha SEIM: (m², página) o None."""
    for pagina, linea, _ in lineas:
        celdas = [texto for _, texto in _celdas(linea)]
        for i, celda in enumerate(celdas):
            m = EDIFICADA_RE.match(_plano(celda).strip())
            if not m:
                continue
            resto = celdas[i + 1:]
            if any(_numero(c) is None and c not in SIN_VALOR for c in resto):
                continue
            valores = [_numero(c) for c in resto if _numero(c) is not None]
            if m.group("valor"):
                valores = [_numero(m.group("valor"))] + valores
            if valores and valores[-1]:
                return valores[-1], pagina
    return None


def _etiqueta(celda: str):
    """Nombre normalizado de una etiqueta de la ficha («Destino 34:» da «destino»), o None."""
    texto = re.sub(r"[:\s\d]+$", "", _plano(celda)).strip()
    return texto if texto in ETIQUETAS_USO else None


def _valor_de_etiqueta(celdas, i, anterior):
    """Valor de la etiqueta en la celda i: la celda siguiente o, si no hay, la más cercana de la línea anterior."""
    for _, texto in celdas[i + 1:]:
        if NOTA_RE.match(texto):
            continue
        if _etiqueta(texto):
            break
        return texto.strip()
    if not anterior or any(_etiqueta(t) for _, t in anterior):
        return ""
    fin_etiqueta = celdas[i][0] + len(celdas[i][1])
    return min(anterior, key=lambda c: abs(c[0] - fin_etiqueta))[1].strip()


def _usos(lineas):
    """Superficie por uso de la ficha SEIM: ({uso: m²}, páginas) o None."""
    uso_to_m2 = defaultdict(float)
    paginas = set()
    etiqueta_to_valor = {}
    anterior = None
    for pagina, linea, _ in lineas:
        celdas = _celdas(linea)
        if not celdas:
            continue
        for i, (_, texto) in enumerate(celdas):
            etiqueta = _etiqueta(texto)
            if etiqueta:
                etiqueta_to_valor[etiqueta] = _valor_de_etiqueta(celdas, i, anterior)
            elif SUPERFICIE_USO_RE.match(_plano(texto).strip()):
                valores = [t for _, t in celdas[i + 1:] if _numero(t) is not None]
                if len(valores) > 1 and NOTA_RE.match(valores[0]):
                    valores = valores[1:]
                previos = [t for _, t in anterior or [] if _numero(t) is not None]
                if len(valores) == 1 and NUMERO_CAMPO_RE.match(valores[0]) and len(previos) == len(anterior or []) == 1:
                    valores = previos
                nombres = [etiqueta_to_valor.get(e, "") for e in ETIQUETAS_NOMBRE_USO]
                nombre = next((n for n in nombres if n not in SIN_VALOR), None)
                if nombre and valores:
                    uso_to_m2[nombre] += _numero(valores[-1])
                    paginas.add(pagina)
                etiqueta_to_valor = {}
        anterior = celdas
    return (dict(uso_to_m2), paginas) if uso_to_m2 else None


def _tablas(lineas, titulo_re):
    """Tablas cuyo título calza con titulo_re: (título sin tildes, página, líneas del cuerpo)."""
    for i, (pagina, linea, plano) in enumerate(lineas):
        if not TITULO_CUADRO_RE.match(plano) or INDICE_RE.search(linea) or not titulo_re.search(plano):
            continue
        cuerpo = []
        for _, siguiente, siguiente_plano in lineas[i + 1:i + 1 + MAX_LINEAS_TABLA]:
            if FUENTE_RE.match(siguiente_plano) or TITULO_CUADRO_RE.match(siguiente_plano):
                break
            cuerpo.append(siguiente)
        yield plano, pagina, cuerpo


def _codigo_periodo(texto: str) -> str:
    """Código de período sin guiones y en mayúsculas: «PMd-F» da «PMDF»."""
    return texto.replace("-", "").upper()


def _flujo_de_tabla(titulo, cuerpo):
    """Flujo inducido en transporte privado por período de una tabla, o None si su formato no es claro."""
    filas = []
    encabezado = [titulo]
    for linea in cuerpo:
        m = FILA_INDUCIDO_RE.search(linea)
        if m:
            filas.append((_codigo_periodo(m.group("periodo")), m.group("valores").split()))
        elif not filas:
            encabezado.append(_plano(linea))
    texto = " ".join(encabezado)
    periodos = [p for p, _ in filas]
    if not filas or len(set(periodos)) != len(periodos) or not re.search(r"privado|veh", texto):
        return None
    separa_entrada_salida = re.search(r"entrada|salida", texto) and "entrada y salida" not in texto
    if not separa_entrada_salida:
        columna = 0
    elif "total" in texto and not TITULO_OTROS_MODOS_RE.search(texto):
        columna = -1
    else:
        return None
    return {periodo: _numero(valores[columna]) for periodo, valores in filas}


def _flujo_inducido(lineas):
    """Flujo inducido por período de la tabla que cubre más etapas (o el total): ({período: veh/h}, página)."""
    candidatas = []
    for orden, (titulo, pagina, cuerpo) in enumerate(_tablas(lineas, TITULO_INDUCIDO_RE)):
        if TITULO_OTROS_MODOS_RE.search(titulo):
            continue
        flujo = _flujo_de_tabla(titulo, cuerpo)
        if not flujo:
            continue
        etapas = ETAPAS_RE.search(titulo)
        n_etapas = len(re.findall(r"\d+", etapas.group(1))) if etapas else 0
        candidatas.append(((n_etapas, "total" in titulo, orden), flujo, pagina))
    if not candidatas:
        return None
    _, flujo, pagina = max(candidatas, key=lambda c: c[0])
    return flujo, pagina


def _columnas_flujo(flujo):
    """Reparte los períodos del informe en las cuatro columnas; en fin de semana deja el mayor."""
    columna_to_veh = {}
    for periodo, veh in flujo.items():
        columna = PERIODO_TO_COLUMNA.get(periodo)
        if columna and veh is not None:
            columna_to_veh[columna] = max(veh, columna_to_veh.get(columna, veh))
    return columna_to_veh


def _fila_impacto(m):
    """Lee una fila de la tabla de impacto, o None si sus costos no cuadran con el porcentaje."""
    valores = NUMERO_RE.findall(m.group("valores"))
    porcentual = "%" in m.group("valores")
    if not valores or (not porcentual and len(valores) < 3):
        return None
    pct = _numero(valores[-1])
    base = proyecto = None
    # Una fila con dos costos y un solo porcentaje al final trae costos aunque el porcentaje lleve «%».
    con_costos = len(valores) >= 3 and m.group("valores").count("%") <= 1
    if con_costos:
        base, proyecto = _numero(valores[0]), _numero(valores[1])
        if not base or abs((proyecto - base) / base * 100 - pct) > TOLERANCIA_IMPACTO_PCT:
            if not porcentual:
                return None
            base = proyecto = None
    cumple = m.group("cumple")
    if cumple:
        cumple = "no" if cumple.upper() == "NO" else "si"
    else:
        cumple = "si" if pct <= UMBRAL_SEMEJANZA_PCT else "no"
    return {
        "periodo": " ".join(m.group("periodo").split()), "costo_base": base, "costo_proyecto": proyecto,
        "impacto_pct": pct, "cumple": cumple,
    }


def _impacto_de_tabla(titulo, cuerpo, corte_previo=""):
    """Filas de una tabla de impacto con su corte temporal; descarta los grupos mitigados y los sin año.

    Si la tabla tiene un solo grupo de períodos y no trae año, el corte es `corte_previo`.
    """
    filas = []
    texto_ano = [titulo]
    for linea in cuerpo:
        m = FILA_IMPACTO_RE.search(linea)
        fila = _fila_impacto(m) if m else None
        if fila:
            texto_ano.append(linea[:m.start()])
            fila["linea"] = len(texto_ano) - 1
            filas.append(fila)
        else:
            texto_ano.append(linea)
    if not filas or MITIGADO_RE.search(_plano(" ".join(texto_ano[:filas[0]["linea"]]))):
        return []
    # Un corte temporal agrupa una vez cada período; su año y su alternativa están en alguna línea del grupo.
    inicio = 0
    grupo = []
    grupos = []
    for i, fila in enumerate(filas):
        grupo.append(fila)
        siguiente = filas[i + 1]["periodo"].upper() if i + 1 < len(filas) else None
        if siguiente is None or siguiente in {f["periodo"].upper() for f in grupo}:
            fin = fila["linea"] + 1
            anos = ANO_RE.findall(" ".join(texto_ano[inicio:fin]))
            while siguiente is None and fin < len(texto_ano) and texto_ano[fin].strip():
                fin += 1
            grupos.append((grupo, anos, MITIGADO_RE.search(_plano(" ".join(texto_ano[inicio:fin])))))
            inicio = fila["linea"] + 1
            grupo = []
    if len(grupos) == 1 and not grupos[0][1] and corte_previo:
        grupos = [(grupos[0][0], [corte_previo], grupos[0][2])]
    return [
        {**{k: v for k, v in f.items() if k != "linea"}, "corte": anos[0]}
        for grupo, anos, mitigado in grupos if anos and not mitigado for f in grupo
    ]


def _corte_previo(lineas, pagina, titulo):
    """Año del último título de cuadro de resultados de una situación base o con proyecto antes del cuadro dado, o vacío."""
    ano = ""
    for n, linea, plano in lineas:
        if n == pagina and plano == titulo:
            return ano
        if TITULO_CUADRO_RE.match(plano) and not INDICE_RE.search(linea) and TITULO_SITUACION_RE.search(plano):
            ano = next(iter(ANO_RE.findall(plano)), ano)
    return ano


def _impacto(lineas):
    """Filas de las tablas de impacto del proyecto sin mitigar, cada corte de la primera tabla que lo trae: (filas, páginas)."""
    filas, paginas = [], []
    for titulo, pagina, cuerpo in _tablas(lineas, TITULO_IMPACTO_RE):
        cortes = {f["corte"] for f in filas}
        de_tabla = _impacto_de_tabla(titulo, cuerpo, _corte_previo(lineas, pagina, titulo))
        nuevas = [f for f in de_tabla if f["corte"] not in cortes]
        if nuevas:
            filas += nuevas
            paginas.append(pagina)
    return (filas, paginas) if filas else None


def _saturacion(lineas):
    """Arcos de la tabla de arcos que superan el grado de saturación: ([(arco, intersección)], página)."""
    for _, pagina, cuerpo in _tablas(lineas, TITULO_SATURACION_RE):
        arcos = []
        for linea in cuerpo:
            m = FILA_ARCO_RE.match(linea)
            if m:
                arcos.append((re.sub(r"\s", "", m.group("arco")), m.group("interseccion")))
        if arcos:
            return arcos, pagina
    return None


def _geh(modelado, observado):
    """Estadístico GEH entre flujo modelado y observado."""
    if modelado + observado == 0:
        return 0.0
    return math.sqrt(2 * (modelado - observado) ** 2 / (modelado + observado))


def _observado_primero(encabezado):
    """Si la columna observada va antes que la modelada, según la primera línea que nombra ambas; None si ninguna."""
    for linea in encabezado:
        observado, modelado = OBSERVADO_RE.search(linea), MODELADO_RE.search(linea)
        if observado and modelado:
            return observado.start() < modelado.start()
    return None


def _filas_geh(cuerpo):
    """Filas de una tabla de flujo observado contra modelado: (filas, descartadas)."""
    primera = next((i for i, linea in enumerate(cuerpo) if FILA_NUMERICA_RE.match(linea)), len(cuerpo))
    encabezado = [_plano(linea) for linea in cuerpo[:primera]]
    observado_primero = _observado_primero(encabezado)
    if observado_primero is None:
        return [], 0
    con_capacidad = any("capac" in linea for linea in encabezado)
    campos = 8 + con_capacidad
    filas = []
    descartadas = 0
    for linea in cuerpo[primera:]:
        valores = linea.split()
        if len(valores) == campos + 1:
            valores = valores[1:]
        if len(valores) != campos or not all(v.isdigit() for v in valores[:3]) or not FILA_NUMERICA_RE.match(linea):
            continue
        primero, segundo = _numero(valores[3]), _numero(valores[4])
        observado, modelado = (primero, segundo) if observado_primero else (segundo, primero)
        impreso = _numero(valores[-1])
        if abs(_geh(modelado, observado) - impreso) > TOLERANCIA_GEH:
            descartadas += 1
            continue
        filas.append({
            "a_nodo": valores[0], "b_nodo": valores[1], "c_nodo": valores[2],
            "observado": observado, "modelado": modelado,
            "capacidad": _numero(valores[5]) if con_capacidad else None, "geh": impreso,
        })
    return filas, descartadas


def _modelo_vs_observado(lineas):
    """Filas de las tablas de calibración del modelo: (filas, descartadas, páginas) o None."""
    filas, descartadas, paginas = [], 0, set()
    for titulo, pagina, cuerpo in _tablas(lineas, TITULO_GEH_RE):
        periodo = next((p for clave, p in TITULO_GEH_TO_PERIODO if clave in titulo), None)
        if not periodo:
            continue
        nuevas, malas = _filas_geh(cuerpo)
        for fila in nuevas:
            fila["periodo"] = periodo
        filas += nuevas
        descartadas += malas
        if nuevas:
            paginas.add(pagina)
    return (filas, descartadas, paginas) if filas or descartadas else None


def _fecha_resolucion(encabezado: str):
    """Fecha ISO de la línea «Santiago, 11/01/2024» o «Santiago, 11 de enero de 2024»."""
    m = FECHA_NUMERICA_RE.search(encabezado)
    if m:
        dia, mes, ano = (int(g) for g in m.groups())
    else:
        m = FECHA_TEXTO_RE.search(encabezado)
        if not m or _plano(m.group(2)) not in MESES:
            return ""
        dia, mes, ano = int(m.group(1)), MESES[_plano(m.group(2))], int(m.group(3))
    try:
        return dt.date(ano, mes, dia).isoformat()
    except ValueError:
        return ""


def _razones(texto: str):
    """Razones numeradas entre «por las siguientes razones» y «RESUELVO», textuales y sin saltos."""
    inicio = RAZONES_RE.search(texto)
    if not inicio:
        return []
    fin = RESUELVO_RE.search(texto, inicio.end())
    tramo = texto[inicio.end():fin.start() if fin else len(texto)]
    marcas = []
    for m in ITEM_RE.finditer(tramo):
        if int(m.group(1)) == len(marcas) + 1:
            marcas.append(m)
    razones = []
    for i, m in enumerate(marcas):
        final = marcas[i + 1].start() if i + 1 < len(marcas) else len(tramo)
        limpio = re.sub(r"\s+", " ", VINETA_RE.sub(" ", tramo[m.end():final])).strip()
        razones.append(limpio)
    return razones


def leer_resolucion(doc: Documento) -> dict:
    """Lee el dictamen, el número, la fecha y las razones de una resolución.

    Args:
        doc: documento clasificado como resolución.

    Returns:
        Diccionario con `resolucion` (aprobado, rechazado, desistido o vacío), `numero`, `fecha` ISO
        y `razones` (lista de textos).
    """
    texto = "\n".join(doc.paginas) if doc.con_texto else ""
    visto = VISTO_RE.search(texto)
    encabezado = texto[:visto.start()] if visto else texto
    dictamen_en = encabezado or doc.nombre
    if DESISTIDO_RE.search(dictamen_en):
        resolucion = "desistido"
    elif RECHAZADO_RE.search(dictamen_en):
        resolucion = "rechazado"
    elif APROBADO_RE.search(dictamen_en):
        resolucion = "aprobado"
    else:
        resolucion = ""
    numeros = [m for m in (NUMERO_RESOLUCION_RE.search(encabezado), NUMERO_ORD_RE.search(encabezado)) if m]
    numero = min(numeros, key=lambda m: m.start()) if numeros else None
    return {
        "resolucion": resolucion,
        "numero": numero.group(1) if numero else "",
        "fecha": _fecha_resolucion(encabezado),
        "razones": _razones(texto),
    }


def _anotar(fuentes, nombre, *paginas):
    """Agrega páginas a la lista de fuentes de un archivo."""
    fuentes.setdefault(nombre, set()).update(p for p in paginas if p)


def _texto_fuentes(fuentes, sin_texto):
    """Texto de la columna fuente: «Informe.pdf p. 3, 242; Ficha.pdf (sin texto)»."""
    partes = []
    for nombre, paginas in fuentes.items():
        partes.append(f"{nombre} p. {', '.join(str(p) for p in sorted(paginas))}" if paginas else nombre)
    partes += [f"{nombre} (sin texto)" for nombre in sin_texto]
    return "; ".join(partes)


def _grados(texto: str) -> str:
    """Coordenada impresa como «-33,451959» o «- 33.45», escrita «-33.451959»."""
    return texto.replace(" ", "").replace(",", ".")


def _distancia_m(a, b) -> float:
    """Distancia aproximada en metros entre dos puntos (lon, lat)."""
    dx = (a[0] - b[0]) * M_POR_GRADO * math.cos(math.radians(b[1]))
    dy = (a[1] - b[1]) * M_POR_GRADO
    return math.hypot(dx, dy)


def _punto_informe(documentos, punto_catalogo):
    """Primer punto del terreno impreso en una línea con «Latitud» y «Longitud» que queda cerca del catálogo.

    Args:
        documentos: documentos con texto, en el orden en que se revisan.
        punto_catalogo: punto (lon, lat) del proyecto en el catálogo.

    Returns:
        Tupla ((lon, lat) como texto, documento, página), o None si ningún documento trae un punto válido.
    """
    for doc in documentos:
        for pagina, linea, _ in doc.lineas:
            latitud, longitud = LATITUD_RE.search(linea), LONGITUD_RE.search(linea)
            if not (latitud and longitud):
                continue
            lon, lat = _grados(longitud.group(1)), _grados(latitud.group(1))
            if _distancia_m((float(lon), float(lat)), punto_catalogo) <= DISTANCIA_MAX_PUNTO_CATALOGO_M:
                return (lon, lat), doc, pagina
    return None


def _primero(documentos, lector):
    """Primer resultado no vacío de lector sobre los documentos, con el documento que lo dio."""
    for doc in documentos:
        resultado = lector(doc)
        if resultado:
            return resultado, doc
    return None, None


def leer_informe(carpeta: Path, documentos: list[Documento], punto_catalogo=None) -> dict:
    """Extrae los datos de un informe a partir de los PDF de su carpeta.

    Busca la superficie, los usos y el punto del terreno primero en la ficha SEIM y después en los
    informes; las tablas, en los informes de la raíz de la carpeta antes que los de subcarpetas y, entre
    ellos, en los de más páginas primero. Cada dato sale del primer documento que lo trae.

    Args:
        carpeta: carpeta del informe en data/imiv/docs/<zona>/.
        documentos: los PDF de la carpeta ya extraídos.
        punto_catalogo: punto (lon, lat) del proyecto en el catálogo. Sin él no se lee el punto del terreno.

    Returns:
        Diccionario con los campos de informes_<zona>.csv que salen de los PDF, más las listas
        `impacto`, `razones`, `saturacion` y `geh`, y la cuenta `geh_descartadas`.
    """
    con_texto = [d for d in documentos if d.con_texto]
    fichas = [d for d in con_texto if d.es_ficha]
    informes = sorted(
        (d for d in con_texto if not d.es_ficha and not d.es_resolucion),
        key=lambda d: (len(Path(d.nombre).parts) > 1, -len(d.paginas)),
    )
    resoluciones = [d for d in documentos if d.es_resolucion]
    fuentes = {}
    fila = {"informe": carpeta.name}

    superficie, doc = _primero(fichas + informes, lambda d: _superficie_total(d.lineas_ficha))
    if superficie:
        fila["superficie_m2"] = superficie[0]
        _anotar(fuentes, doc.nombre, superficie[1])

    usos, doc = _primero(fichas + informes, lambda d: _usos(d.lineas_ficha))
    total = fila.get("superficie_m2")
    if usos and (not total or sum(usos[0].values()) <= total * (1 + TOLERANCIA_SUMA_USOS)):
        fila["usos"] = usos[0]
        _anotar(fuentes, doc.nombre, *usos[1])

    flujo, doc = _primero(informes, lambda d: _flujo_inducido(d.lineas))
    if flujo:
        fila.update(_columnas_flujo(flujo[0]))
        _anotar(fuentes, doc.nombre, flujo[1])

    impacto, doc = _primero(informes, lambda d: _impacto(d.lineas))
    fila["impacto"] = impacto[0] if impacto else []
    if impacto:
        maximo = max(impacto[0], key=lambda f: f["impacto_pct"])
        fila.update(
            impacto_max_pct=maximo["impacto_pct"], impacto_max_periodo=maximo["periodo"], impacto_max_corte=maximo["corte"]
        )
        _anotar(fuentes, doc.nombre, *impacto[1])

    saturacion, doc = _primero(informes, lambda d: _saturacion(d.lineas))
    fila["saturacion"] = saturacion[0] if saturacion else []
    if saturacion:
        fila["arcos_no_cumplen"] = len(saturacion[0])
        _anotar(fuentes, doc.nombre, saturacion[1])

    geh, doc = _primero(informes, lambda d: _modelo_vs_observado(d.lineas))
    fila["geh"], fila["geh_descartadas"] = (geh[0], geh[1]) if geh else ([], 0)
    if geh:
        _anotar(fuentes, doc.nombre, *geh[2])

    punto = _punto_informe(fichas + informes, punto_catalogo) if punto_catalogo else None
    if punto:
        (fila["lon_informe"], fila["lat_informe"]), doc, pagina = punto
        _anotar(fuentes, doc.nombre, pagina)

    leidas = [(leer_resolucion(d), d) for d in resoluciones]
    leidas = [(r, d) for r, d in leidas if r["resolucion"]]
    if leidas:
        resolucion, doc = max(leidas, key=lambda rd: rd[0]["fecha"])
        fila.update(
            resolucion=resolucion["resolucion"], resolucion_numero=resolucion["numero"], resolucion_fecha=resolucion["fecha"]
        )
        fila["razones"] = resolucion["razones"]
        _anotar(fuentes, doc.nombre, 1 if doc.con_texto else None)
    if DESISTIDO_RE.search(carpeta.name):
        fila["resolucion"] = "desistido"

    encontrados = [
        "superficie_m2" in fila or "usos" in fila,
        any(c in fila for c in set(PERIODO_TO_COLUMNA.values())),
        bool(fila["impacto"]),
    ]
    fila["estado"] = "completo" if all(encontrados) else "parcial" if any(encontrados) else "sin_datos"
    escaneados = [
        d.nombre for d in documentos
        if not d.con_texto and (d.es_ficha or d.es_resolucion or INFORME_ARCHIVO_RE.search(Path(d.nombre).name))
    ]
    fila["fuente"] = _texto_fuentes(fuentes, escaneados)
    return fila


def _catalogo(zona):
    """Fila del catálogo de cada carpeta de la zona, por nombre y fecha como en ubicar.py."""
    nombre_fecha_to_fila = {}
    for row in csv.DictReader(open(IMIV / "catalogo.csv", encoding="utf-8")):
        nombre_fecha_to_fila.setdefault((row["nombre"].strip(), row["fecha"]), row)
    carpeta_to_fila = {}
    for row in csv.DictReader(open(IMIV / f"archivos_{zona}.csv", encoding="utf-8")):
        carpeta = row["archivo"].split("/")[1]
        if carpeta not in carpeta_to_fila and (row["informe"], row["fecha"]) in nombre_fecha_to_fila:
            carpeta_to_fila[carpeta] = nombre_fecha_to_fila[(row["informe"], row["fecha"])]
    return carpeta_to_fila


def _texto(valor):
    """Número para el CSV: entero sin decimales, o con hasta dos decimales."""
    if valor is None or valor == "":
        return ""
    if isinstance(valor, float):
        return str(int(valor)) if valor.is_integer() else f"{valor:.2f}".rstrip("0").rstrip(".")
    return str(valor)


def _numero_json(valor: float):
    """Número para JSON: entero si no tiene decimales, o redondeado a dos."""
    return int(valor) if valor.is_integer() else round(valor, 2)


def _sin_repetidas(filas):
    """Filas sin repeticiones exactas, en su orden. Hay informes que repiten un capítulo entero."""
    return [dict(f) for f in dict.fromkeys(tuple(f.items()) for f in filas)]


def _escribir(nombre, columnas, filas):
    """Escribe un CSV de data/imiv/ con encabezado."""
    with open(IMIV / nombre, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=columnas)
        writer.writeheader()
        writer.writerows({c: _texto(f.get(c)) for c in columnas} for f in filas)


def procesar_zona(zona: str) -> None:
    """Lee todas las carpetas de informes de una zona y escribe sus cinco CSV.

    Args:
        zona: nombre de la zona, igual a su carpeta en data/imiv/docs/.

    Returns:
        Nada. Escribe informes_, impacto_, razones_, saturacion_ y modelo_vs_observado_<zona>.csv
        e imprime un resumen de cobertura.
    """
    carpeta_to_catalogo = _catalogo(zona)
    carpetas = sorted(p for p in (DOCS / zona).iterdir() if p.is_dir())
    pdfs = [(c, p) for c in carpetas for p in sorted(c.rglob("*")) if p.is_file() and p.suffix.lower() == ".pdf"]
    with cf.ThreadPoolExecutor(8) as pool:
        documentos = list(pool.map(lambda cp: extraer_documento(*cp), pdfs))
    carpeta_to_documentos = defaultdict(list)
    for (carpeta, _), doc in zip(pdfs, documentos):
        carpeta_to_documentos[carpeta].append(doc)

    informes, impactos, razones, saturaciones, gehs = [], [], [], [], []
    descartadas = 0
    for carpeta in carpetas:
        catalogo = carpeta_to_catalogo.get(carpeta.name, {})
        punto_catalogo = (float(catalogo["lon"]), float(catalogo["lat"])) if catalogo.get("lon") and catalogo.get("lat") else None
        fila = leer_informe(carpeta, carpeta_to_documentos[carpeta], punto_catalogo)
        fila.update({campo: catalogo.get(campo, "") for campo in CAMPOS_CATALOGO})
        if "usos" in fila:
            fila["usos"] = json.dumps({uso: _numero_json(m2) for uso, m2 in fila["usos"].items()}, ensure_ascii=False)
        informe = carpeta.name
        impactos += _sin_repetidas({"informe": informe, **f} for f in fila.pop("impacto"))
        razones += [
            {"informe": informe, "resolucion_numero": fila.get("resolucion_numero", ""), "n": n, "texto": texto}
            for n, texto in enumerate(fila.pop("razones", []), 1)
        ]
        saturaciones += _sin_repetidas(
            {"informe": informe, "arco": a, "interseccion": i} for a, i in fila.pop("saturacion")
        )
        gehs += _sin_repetidas({"informe": informe, **f} for f in fila.pop("geh"))
        descartadas += fila.pop("geh_descartadas")
        informes.append(fila)

    _escribir(f"informes_{zona}.csv", COLUMNAS_INFORMES + COLUMNAS_PUNTO_INFORME, informes)
    _escribir(f"impacto_{zona}.csv", COLUMNAS_IMPACTO, impactos)
    _escribir(f"razones_{zona}.csv", COLUMNAS_RAZONES, razones)
    _escribir(f"saturacion_{zona}.csv", COLUMNAS_SATURACION, saturaciones)
    _escribir(f"modelo_vs_observado_{zona}.csv", COLUMNAS_GEH, gehs)

    estados = Counter(f["estado"] for f in informes)
    print(
        f"{zona}: {len(informes)} carpetas, {estados['completo']} completo, "
        f"{estados['parcial']} parcial, {estados['sin_datos']} sin_datos"
    )
    print(
        f"  filas: impacto {len(impactos)}, razones {len(razones)}, saturacion {len(saturaciones)}, "
        f"modelo_vs_observado {len(gehs)}"
    )
    print(f"  GEH: {descartadas} filas descartadas por no cuadrar con el valor impreso")


def main(zonas):
    """Procesa las zonas pedidas, o todas si no se indica ninguna.

    Args:
        zonas: nombres de zona de la línea de comandos.

    Returns:
        Nada.
    """
    for zona in zonas or ZONES:
        if not (DOCS / zona).is_dir():
            print(
                f"{zona}: se omite, falta data/imiv/docs/{zona}/. Bájalo con "
                f"python3 apps/imiv/fetch.py --zones {zona} y python3 apps/imiv/publish_docs.py"
            )
            continue
        procesar_zona(zona)


if __name__ == "__main__":
    main(sys.argv[1:])
