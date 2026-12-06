import base64
import concurrent.futures as cf
import csv
import dataclasses
import functools
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

import informes as inf
import modelo_lenguaje as ml
from fetch import ZONES

OCR = inf.ROOT / "data" / "raw" / "imiv_ocr"
# Lecturas por página de los motores que no son Tesseract.
CACHE_PAGINAS = inf.ROOT / "data" / "raw" / "imiv_ocr_paginas"
# IMIV_SALIDA desvía los CSV asistidos a otra carpeta, para probar sin tocar los versionados.
ASISTIDO = Path(os.environ.get("IMIV_SALIDA", inf.IMIV / "asistido"))


class Motor(str, Enum):
    """Lector de las páginas escaneadas."""

    TESSERACT = "tesseract"
    VISION = "vision"
    MISTRAL = "mistral"


class Formato(str, Enum):
    """Formato de imagen de una página renderizada."""

    JPEG = "jpeg"
    PNG = "png"


CALIDAD_JPEG = 85
FORMATO_TO_OPCIONES = {Formato.JPEG: ["-jpeg", "-jpegopt", f"quality={CALIDAD_JPEG}"], Formato.PNG: ["-png"]}
FORMATO_TO_EXTENSION = {Formato.JPEG: ".jpg", Formato.PNG: ".png"}

MOTOR = Motor(os.environ.get("IMIV_OCR", Motor.TESSERACT.value))
# Páginas por informe que se mandan a un motor que cobra por página.
MAX_PAGINAS_OCR = int(os.environ.get("IMIV_OCR_MAX_PAGINAS", "8"))
URL_OCR_MISTRAL = "https://api.mistral.ai/v1/ocr"
MODELO_OCR_MISTRAL = os.environ.get("IMIV_OCR_MISTRAL_MODEL", "mistral-ocr-latest")
VARIABLE_CLAVE_MISTRAL = "MISTRAL_API_KEY"
ARCHIVO_CLAVE_MISTRAL = Path.home() / ".config" / "mistral" / "env"
PAGINAS_PARALELAS = 4
DPI_IMAGEN = 150
DPI_TRANSCRIPCION = 200
TIEMPO_RENDER_S = 120
PROMPT_TRANSCRIPCION = """Transcribe el texto de esta página escaneada de un documento chileno tal como está impreso.
Usa markdown. Escribe cada tabla con | entre columnas, una fila por línea.
Copia cada número exactamente, con sus puntos y comas. No resumas, no corrijas, no interpretes y no agregues nada.
Omite lo que no se lea. Responde solo con la transcripción."""
SEPARADOR_TABLA_RE = re.compile(r"^\s*\|?(\s*:?-{3,}:?\s*\|?)+\s*$")
IMAGEN_MD_RE = re.compile(r"!\[[^\]]*\]\([^)]*\)")
ENFASIS_MD_RE = re.compile(r"\*\*|__|^\s*#+\s+")
SALTO_HTML_RE = re.compile(r"<br\s*/?>", re.I)

# Se puede reemplazar con la variable OCRMYPDF, por ejemplo «ocrmypdf» si la instalación local funciona.
OCRMYPDF = os.environ.get("OCRMYPDF", "uvx --python 3.12 ocrmypdf").split()
IDIOMA_OCR = "spa"
PAGINAS_MUESTRA = 20
TRABAJOS_PARALELOS = 3
HILOS_POR_TRABAJO = 3
TIEMPO_MAXIMO_OCR_S = 1800
TIEMPO_MAXIMO_PDFTOTEXT_S = 120
TIEMPO_VERSION_OCRMYPDF_S = 300
LARGO_ERROR_OCR = 300
ESTADOS_INCOMPLETOS = {"parcial", "sin_datos"}
# Valores de la columna `metodo` de ocr_<tabla>_<zona>.csv: PDF escaneado con OCR, o página con capa de texto corrupta releída.
METODO_OCR = "ocr"
METODO_REOCR = "reocr"

# Los oficios ORD de los EISTU antiguos traen la aprobación; se suman a fichas, resoluciones e informes.
ORD_ARCHIVO_RE = re.compile(r"(^|[^a-z])ord([^a-z]|$)|oficio", re.I)
# Certificados, planos y mediciones no traen datos del informe.
NO_RELEVANTE_RE = re.compile(r"(^|[^a-z])cip([^a-z]|$)|certificado|informes_previos|anteproyecto|catastro|plano|lamina|medicion|conteo", re.I)

# Capa de texto corrupta: algunas fuentes de las resoluciones firmadas traen un mapa de caracteres errado, y
# pdftotext da «hecIa» por «fecha», «O-cio» por «Oficio» o «f unidades» por «4 unidades». Cada señal suma hasta
# 1 punto cuando llega a su valor de referencia; la página se vuelve a leer con OCR si suma el umbral.
UMBRAL_TEXTO_CORRUPTO = 1.5
# En un PDF con alguna página sobre el umbral, basta este puntaje: sus páginas de medidas suman menos puntos.
UMBRAL_TEXTO_CORRUPTO_MISMO_PDF = 1.0
MIN_PALABRAS_TEXTO_CORRUPTO = 40
REFERENCIA_TOKENS_RAROS = 0.05
REFERENCIA_FALLAS_DICCIONARIO = 0.10
REFERENCIA_CORTES_POR_100_PALABRAS = 1.0
REFERENCIA_CONTEOS_CON_LETRA = 1
MIN_PALABRAS_DICCIONARIO = 8
LARGO_MIN_PALABRA_DICCIONARIO = 5
TOKEN_RE = re.compile(r"\S+")
LETRAS_RE = re.compile(r"[^\W\d_]+")
# Mayúscula en medio de una palabra en minúsculas («hecIa», «AyacucIo», «realiQar»).
MAYUSCULA_INTERNA_RE = re.compile(r"[a-záéíóúñ]{2}[A-ZÁÉÍÓÚÑ]")
LETRA_JUNTO_A_DIGITO_RE = re.compile(r"[a-záéíóúñ][0-9]|[0-9][a-záéíóúñ]")
# Mezclas de letra y dígito que sí se imprimen: ordinales, unidades y códigos cortos como «m2», «3er» o «p1».
LETRA_Y_DIGITO_VALIDO_RE = re.compile(
    r"^\(?(\d+(ra|ro|er|do|da|to|ta|vo|va|mo|ma|no|na|°|º)s?|k?m[23²³]|\d[\d.,]*m[23²]?"
    r"|\d[\d.,]*(km|mm|cm|kg|hrs?|seg|min|ha|h|m|s|x|v|a|b|c|d|e)|[a-z]\d{1,2})[).,:;]?$",
    re.I,
)
# La ligadura «fi» leída como guion: «O-cio», «certi-cado», «modi-cación», «de-nido».
CORTE_LIGADURA_RE = re.compile(r"[^\W\d_]-(?:c(?:io|ad|ac|ar|a\b|ó)|ni(?:d|r|t|c)|na(?:l|n)|gura|j[ao])")
# Una consonante o barra donde va la cantidad: «f unidades», «/ metros».
CONTEO_CON_LETRA_RE = re.compile(
    r"(?<![\w-])[b-df-hj-np-tv-xzB-DF-HJ-NP-TV-XZ/][ \t]+(unidades|estacionamientos|pistas|metros|viviendas"
    r"|departamentos|locales|pisos|plazas|bicicletas|veh|vehiculos|vehículos|meses|años|dias|días|horas|calzadas"
    r"|accesos|niveles|subterráneos|carriles)\b"
)
VOCALES = set("aeiou")
# Palabras frecuentes en las resoluciones e informes, sin tildes y de cinco letras o más. Quedan fuera las que tienen
# vecinas comunes a una consonante de distancia («general» y «generar», «instalar» e «instalan»).
PALABRAS_FRECUENTES = frozenset("""
    fecha oficio proyecto mitigacion impacto resolucion secretaria regional ministerial transportes telecomunicaciones
    titular mediante articulo decreto supremo conformidad categoria ingreso certificado considerando establece normativa
    vigente aplicable contraloria republica medidas senalizacion vehicular peatonal acceso accesos municipalidad
    santiago organos consultados respuesta solicitud prorroga informe consultor efectuado analisis senalado precedente
    ministerio vivienda urbanismo reglamento movilidad derivados crecimiento urbano procedimientos administrativos
    administracion estado espacio publico aportes sistema intermedio basico mayor representante inmobiliaria
    categorizacion nueva observaciones siguiente presente recibidas decidido resolver respecto etapa numero
    cruce semaforizado deteccion detencion direccionales flechas revisado aprobado debera
    implementarse manual transito asimismo retiro aquellas verticales existentes produzcan confusion proyectada sentido
    propone siguientes razones motivos rechazo aprueba fundamenta comercial
""".split())
LARGO_TO_PALABRAS_FRECUENTES = {
    largo: [p for p in PALABRAS_FRECUENTES if len(p) == largo] for largo in {len(p) for p in PALABRAS_FRECUENTES}
}

TABLA_TO_COLUMNAS = {
    "informes": inf.COLUMNAS_INFORMES,
    "impacto": inf.COLUMNAS_IMPACTO,
    "razones": inf.COLUMNAS_RAZONES,
    "saturacion": inf.COLUMNAS_SATURACION,
    "modelo_vs_observado": inf.COLUMNAS_GEH,
}


def zonas_a_procesar(zonas: list[str]) -> list[str]:
    """Zonas pedidas, o todas las de `ZONES`, que tienen documentos y su informes_<zona>.csv.

    Imprime cómo conseguir lo que falta en cada zona omitida, sin tocar sus CSV asistidos.

    Args:
        zonas: nombres de zona de la línea de comandos; vacío pide todas.

    Returns:
        Nombres de zona en el orden pedido.
    """
    listas = []
    for zona in zonas or ZONES:
        if not (inf.DOCS / zona).is_dir():
            print(
                f"{zona}: se omite, falta data/imiv/docs/{zona}/. Bájalo con "
                f"python3 apps/imiv/fetch.py --zones {zona} y python3 apps/imiv/publish_docs.py"
            )
        elif not (inf.IMIV / f"informes_{zona}.csv").exists():
            print(f"{zona}: se omite, falta data/imiv/informes_{zona}.csv. Créalo con python3 apps/imiv/informes.py {zona}")
        else:
            listas.append(zona)
    return listas


def informes_incompletos(zona: str) -> list[str]:
    """Carpetas de la zona con estado `parcial` o `sin_datos` en informes_<zona>.csv.

    Args:
        zona: nombre de la zona.

    Returns:
        Nombres de carpeta, ordenados.
    """
    with open(inf.IMIV / f"informes_{zona}.csv", encoding="utf-8") as fh:
        return sorted(r["informe"] for r in csv.DictReader(fh) if r["estado"] in ESTADOS_INCOMPLETOS)


def pdfs_de_carpeta(carpeta: Path) -> list[Path]:
    """PDF de una carpeta de informe, en el orden en que informes.py los lee.

    Args:
        carpeta: carpeta del informe.

    Returns:
        Rutas de los PDF, ordenadas.
    """
    return sorted(p for p in carpeta.rglob("*") if p.is_file() and p.suffix.lower() == ".pdf")


def _es_escaneado(pdf: Path) -> bool:
    """Si las primeras páginas del PDF casi no tienen capa de texto."""
    try:
        salida = subprocess.run(
            [inf.PDFTOTEXT, "-l", str(PAGINAS_MUESTRA), str(pdf), "-"], capture_output=True, timeout=TIEMPO_MAXIMO_PDFTOTEXT_S
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    paginas = salida.stdout.decode("utf-8", "replace").split("\f")
    caracteres = sum(len(p.strip()) for p in paginas)
    return caracteres < inf.MIN_CARACTERES_POR_PAGINA * max(1, len(paginas) - 1)


def _es_relevante(carpeta: Path, pdf: Path) -> bool:
    """Si el PDF es una ficha, una resolución, un oficio o un informe, y no un anexo sin datos."""
    nombre = pdf.name
    if NO_RELEVANTE_RE.search(str(pdf.relative_to(carpeta))):
        return False
    return bool(
        "ficha" in inf._plano(nombre)
        or inf.RESOLUCION_ARCHIVO_RE.search(nombre)
        or inf.INFORME_ARCHIVO_RE.search(nombre)
        or ORD_ARCHIVO_RE.search(nombre)
    )


def _es_token_raro(token: str) -> bool:
    """Si el token tiene una mayúscula en medio de minúsculas o mezcla letras y dígitos fuera de las formas válidas."""
    return bool(
        MAYUSCULA_INTERNA_RE.search(token)
        or (LETRA_JUNTO_A_DIGITO_RE.search(token) and not LETRA_Y_DIGITO_VALIDO_RE.match(token))
    )


def _casi_frecuente(palabra: str) -> bool:
    """Si la palabra difiere de una palabra frecuente en una sola letra, sin contar un cambio entre vocales («presenta»)."""
    for frecuente in LARGO_TO_PALABRAS_FRECUENTES.get(len(palabra), []):
        distintas = [par for par in zip(palabra, frecuente) if par[0] != par[1]]
        if len(distintas) == 1 and not set(distintas[0]) <= VOCALES:
            return True
    return False


def _conteos_con_letra(texto: str) -> int:
    """Cantidades escritas con una letra; tras un número la letra es una unidad («5 m metros») y no cuenta."""
    return sum(1 for m in CONTEO_CON_LETRA_RE.finditer(texto) if not texto[:m.start()].rstrip(" \t")[-1:].isdigit())


def _fallas_diccionario(texto: str) -> float:
    """Parte de las palabras largas que casi son una palabra frecuente, entre las que lo son o casi; cero con pocas."""
    aciertos = fallas = 0
    for palabra in LETRAS_RE.findall(texto):
        plana = inf._plano(palabra)
        if len(plana) < LARGO_MIN_PALABRA_DICCIONARIO:
            continue
        if plana in PALABRAS_FRECUENTES:
            aciertos += 1
        elif _casi_frecuente(plana):
            fallas += 1
    return fallas / (aciertos + fallas) if aciertos + fallas >= MIN_PALABRAS_DICCIONARIO else 0.0


@dataclass(frozen=True)
class SenalesTextoCorrupto:
    """Señales de que la capa de texto de una página trae caracteres cambiados."""

    palabras: int
    tokens_raros: float
    fallas_diccionario: float
    cortes_por_100_palabras: float
    conteos_con_letra: int

    @property
    def puntaje(self) -> float:
        """Suma de las señales, cada una dividida por su referencia y con tope 1; cero si la página tiene pocas palabras."""
        if self.palabras < MIN_PALABRAS_TEXTO_CORRUPTO:
            return 0.0
        return sum(min(1.0, valor / referencia) for valor, referencia in (
            (self.tokens_raros, REFERENCIA_TOKENS_RAROS),
            (self.fallas_diccionario, REFERENCIA_FALLAS_DICCIONARIO),
            (self.cortes_por_100_palabras, REFERENCIA_CORTES_POR_100_PALABRAS),
            (self.conteos_con_letra, REFERENCIA_CONTEOS_CON_LETRA),
        ))


def senales_texto_corrupto(texto: str) -> SenalesTextoCorrupto:
    """Mide en el texto de una página las señales de una capa de texto con caracteres cambiados.

    Args:
        texto: texto de la página según pdftotext.

    Returns:
        La parte de las palabras distintas con mezclas raras de letras, dígitos y mayúsculas; la parte de las palabras
        largas que casi son una palabra frecuente; las ligaduras «fi» leídas como guion cada 100 palabras, y las
        cantidades escritas con una letra.
    """
    palabras = [token for token in TOKEN_RE.findall(texto) if LETRAS_RE.search(token)]
    distintas = set(palabras)
    return SenalesTextoCorrupto(
        palabras=len(palabras),
        tokens_raros=sum(map(_es_token_raro, distintas)) / max(1, len(distintas)),
        fallas_diccionario=_fallas_diccionario(texto),
        cortes_por_100_palabras=100 * len(CORTE_LIGADURA_RE.findall(texto)) / max(1, len(palabras)),
        conteos_con_letra=_conteos_con_letra(texto),
    )


def paginas_corruptas(paginas: list[str]) -> list[int]:
    """Páginas de un PDF cuya capa de texto trae caracteres cambiados.

    Args:
        paginas: texto de cada página.

    Returns:
        Números de página, desde 1, con puntaje desde `UMBRAL_TEXTO_CORRUPTO_MISMO_PDF`, si alguna llega a
        `UMBRAL_TEXTO_CORRUPTO`; si ninguna llega, vacío.
    """
    puntajes = [senales_texto_corrupto(pagina).puntaje for pagina in paginas]
    if max(puntajes, default=0.0) < UMBRAL_TEXTO_CORRUPTO:
        return []
    return [n for n, puntaje in enumerate(puntajes, 1) if puntaje >= UMBRAL_TEXTO_CORRUPTO_MISMO_PDF]


def paginas_a_releer(carpeta: Path, pdf: Path, documento: inf.Documento) -> list[int]:
    """Páginas de un PDF relevante con capa de texto que se vuelven a leer con OCR porque su texto está corrupto.

    Un PDF con nombre sin pistas cuenta como relevante si su encabezado dice «Resolución Exenta N°».

    Args:
        carpeta: carpeta del informe.
        pdf: PDF original.
        documento: el PDF extraído por `informes.extraer_documento`.

    Returns:
        Números de página, desde 1; vacío si el PDF no es relevante, es un escaneo o su texto está bien.
    """
    if not documento.con_texto or not (documento.es_resolucion or _es_relevante(carpeta, pdf)):
        return []
    return paginas_corruptas(documento.paginas)


def ruta_ocr(zona: str, carpeta: Path, pdf: Path) -> Path:
    """Ruta del PDF con capa de OCR, con la misma ruta relativa que el original.

    Args:
        zona: nombre de la zona.
        carpeta: carpeta del informe.
        pdf: PDF original dentro de la carpeta.

    Returns:
        La ruta bajo el directorio de OCR, exista o no.
    """
    return OCR / zona / carpeta.name / pdf.relative_to(carpeta)


@functools.cache
def ocrmypdf_disponible() -> bool:
    """Si el comando de ocrmypdf corre; si no, imprime cómo instalarlo.

    Returns:
        True si `ocrmypdf --version` termina bien.
    """
    try:
        resultado = subprocess.run([*OCRMYPDF, "--version"], capture_output=True, timeout=TIEMPO_VERSION_OCRMYPDF_S)
        if resultado.returncode == 0:
            return True
    except (OSError, subprocess.TimeoutExpired):
        pass
    print(
        f"No corre «{' '.join(OCRMYPDF)}». Instala uv (brew install uv) y tesseract con español "
        "(brew install tesseract tesseract-lang), o define OCRMYPDF con otro comando de ocrmypdf."
    )
    return False


def _correr_ocrmypdf(opciones: list[str], origen: Path, destino: Path) -> bool:
    """Corre ocrmypdf en español con las opciones comunes y las dadas; si falla, borra el destino e imprime el error."""
    comando = [
        *OCRMYPDF, "-l", IDIOMA_OCR, *opciones, "--rotate-pages", "--deskew",
        "--output-type", "pdf", "--optimize", "0", "--invalidate-digital-signatures",
        "-j", str(HILOS_POR_TRABAJO), "-q", str(origen), str(destino),
    ]
    try:
        resultado = subprocess.run(comando, capture_output=True, timeout=TIEMPO_MAXIMO_OCR_S)
    except (OSError, subprocess.TimeoutExpired):
        destino.unlink(missing_ok=True)
        return False
    if resultado.returncode != 0:
        print(f"  ocrmypdf falló en {origen.name}: {resultado.stderr.decode('utf-8', 'replace')[-LARGO_ERROR_OCR:]}")
        destino.unlink(missing_ok=True)
        return False
    return True


def aplicar_ocr(origen: Path, destino: Path) -> bool:
    """Agrega capa de texto en español a un PDF escaneado con ocrmypdf, si no existe ya.

    Args:
        origen: PDF escaneado.
        destino: PDF de salida con capa de texto.

    Returns:
        True si el PDF con OCR quedó disponible.
    """
    if destino.exists():
        return True
    if not ocrmypdf_disponible():
        return False
    destino.parent.mkdir(parents=True, exist_ok=True)
    return _correr_ocrmypdf(["--skip-text"], origen, destino)


def renderizar(pdf: Path, pagina: int, formato: Formato = Formato.JPEG, dpi: int = DPI_IMAGEN) -> bytes:
    """Imagen de una página del PDF.

    Args:
        pdf: ruta del PDF.
        pagina: número de página, desde 1.
        formato: JPEG o PNG.
        dpi: resolución.

    Returns:
        Los bytes de la imagen, o vacío si no se pudo renderizar.
    """
    with tempfile.TemporaryDirectory() as tmp:
        prefijo = Path(tmp) / "p"
        subprocess.run(
            ["pdftoppm", "-r", str(dpi), "-f", str(pagina), "-l", str(pagina), *FORMATO_TO_OPCIONES[formato],
             "-singlefile", str(pdf), str(prefijo)],
            capture_output=True, timeout=TIEMPO_RENDER_S,
        )
        salida = prefijo.with_suffix(FORMATO_TO_EXTENSION[formato])
        return salida.read_bytes() if salida.exists() else b""


def texto_de_markdown(markdown: str) -> str:
    """Markdown de un motor de OCR con la forma del texto de `pdftotext -layout`.

    Las celdas de una tabla quedan separadas por tres espacios, como las columnas que lee informes.py, y se
    quitan los separadores de tabla, el énfasis, los títulos con #, los saltos <br> y las imágenes.

    Args:
        markdown: texto de una página.

    Returns:
        El texto de la página.
    """
    lineas = []
    for linea in markdown.splitlines():
        if SEPARADOR_TABLA_RE.match(linea):
            continue
        linea = IMAGEN_MD_RE.sub("", SALTO_HTML_RE.sub(" ", ENFASIS_MD_RE.sub("", linea)))
        if linea.strip().startswith("|"):
            linea = "   ".join(celda.strip() for celda in linea.strip().strip("|").split("|"))
        lineas.append(linea)
    return "\n".join(lineas)


@functools.cache
def hash_archivo(pdf: Path) -> str:
    """SHA-256 del contenido de un archivo.

    Args:
        pdf: ruta del archivo.

    Returns:
        El hash en hexadecimal.
    """
    return hashlib.sha256(pdf.read_bytes()).hexdigest()


def _transcribir_mistral(pdf: Path, pagina: int) -> tuple[str, dict]:
    """Markdown de una página con el OCR de Mistral, enviando solo esa página como PDF, y las páginas que cobró."""
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            ["pdfseparate", "-f", str(pagina), "-l", str(pagina), str(pdf), str(Path(tmp) / "p-%d.pdf")],
            capture_output=True, timeout=TIEMPO_RENDER_S,
        )
        hoja = Path(tmp) / f"p-{pagina}.pdf"
        if not hoja.exists():
            return "", {}
        datos = base64.b64encode(hoja.read_bytes()).decode()
    cuerpo = {
        "model": MODELO_OCR_MISTRAL,
        "document": {"type": "document_url", "document_url": "data:application/pdf;base64," + datos},
    }
    respuesta = ml.enviar(URL_OCR_MISTRAL, cuerpo, ml.clave(VARIABLE_CLAVE_MISTRAL, ARCHIVO_CLAVE_MISTRAL))
    paginas_cobradas = respuesta.get("usage_info", {}).get("pages_processed", 0)
    return "\n\n".join(p.get("markdown", "") for p in respuesta.get("pages", [])), {"pages_processed": paginas_cobradas}


def _transcribir_vision(pdf: Path, pagina: int) -> tuple[str, dict]:
    """Transcripción de una página por el modelo configurado, a partir de su imagen PNG."""
    imagen = renderizar(pdf, pagina, Formato.PNG, DPI_TRANSCRIPCION)
    if not imagen:
        return "", {}
    contenido = [{"type": "input_image", "image_url": "data:image/png;base64," + base64.b64encode(imagen).decode()}]
    return ml.responder(PROMPT_TRANSCRIPCION, contenido)


MOTOR_TO_TRANSCRIPTOR = {Motor.MISTRAL: _transcribir_mistral, Motor.VISION: _transcribir_vision}


def modelo_del_motor(motor: Motor) -> str:
    """Modelo que usa un motor de OCR, como parte de la llave de su caché.

    Args:
        motor: `vision` o `mistral`.

    Returns:
        El modelo de OCR de Mistral, o proveedor, ruta y modelo de la configuración del modelo de lenguaje.
    """
    if motor == Motor.MISTRAL:
        return MODELO_OCR_MISTRAL
    return f"{ml.CONFIG.proveedor}-{ml.CONFIG.ruta.value}-{ml.CONFIG.modelo}"


@dataclass
class LecturaPagina:
    """Texto de una página leído por un motor de OCR, con el uso que cobró la API (vacío si vino del caché)."""

    texto: str
    uso: dict
    en_cache: bool


def leer_pagina(motor: Motor, pdf: Path, pagina: int) -> LecturaPagina:
    """Lee una página escaneada con un motor que no es Tesseract, con caché por hash del PDF, página, motor y modelo.

    Args:
        motor: `vision` o `mistral`.
        pdf: PDF original.
        pagina: número de página, desde 1.

    Returns:
        El texto tal como lo devuelve el motor (markdown) y su uso. Una lectura vacía no se guarda en caché.
    """
    modelo = re.sub(r"[^\w.-]+", "_", modelo_del_motor(motor))
    ruta = CACHE_PAGINAS / motor.value / modelo / hash_archivo(pdf) / f"{pagina}.json"
    if ruta.exists():
        guardado = json.loads(ruta.read_text(encoding="utf-8"))
        return LecturaPagina(guardado["texto"], guardado["uso"], True)
    texto, uso = MOTOR_TO_TRANSCRIPTOR[motor](pdf, pagina)
    if texto.strip():
        ruta.parent.mkdir(parents=True, exist_ok=True)
        temporal = ruta.with_suffix(".tmp")
        temporal.write_text(json.dumps({"texto": texto, "uso": uso}, ensure_ascii=False), encoding="utf-8")
        temporal.replace(ruta)
    return LecturaPagina(texto, uso, False)


@dataclass
class Costo:
    """Páginas escaneadas de un informe, las enviadas a un motor de OCR y lo que cobró la API."""

    paginas_escaneadas: int = 0
    enviadas: int = 0
    en_cache: int = 0
    uso: Counter = field(default_factory=Counter)

    def sumar(self, otro: "Costo") -> None:
        """Suma otro costo a este."""
        self.paginas_escaneadas += otro.paginas_escaneadas
        self.enviadas += otro.enviadas
        self.en_cache += otro.en_cache
        self.uso.update(otro.uso)

    def resumen(self) -> str:
        """Texto con las páginas enviadas sobre las escaneadas y el uso cobrado."""
        uso = ", ".join(f"{clave} {valor}" for clave, valor in sorted(self.uso.items()))
        return f"{self.enviadas} de {self.paginas_escaneadas} páginas escaneadas ({self.en_cache} del caché){'; cobro: ' + uso if uso else ''}"


def leer_paginas_con_motor(carpeta: Path, documentos: list, paginas: list, motor: Motor) -> tuple[list, dict, Costo]:
    """Reemplaza el texto de Tesseract de las páginas elegidas por la lectura de otro motor.

    Args:
        carpeta: carpeta del informe con los PDF originales.
        documentos: documentos de `documentos_de_carpeta`; no se modifican.
        paginas: pares (nombre del documento, número de página) escaneados.
        motor: `vision` o `mistral`.

    Returns:
        Los documentos con las páginas leídas por el motor, {(nombre, página): motor} de las que se reemplazaron
        y el costo de la lectura, sin el total de páginas escaneadas.
    """
    with cf.ThreadPoolExecutor(PAGINAS_PARALELAS) as pool:
        lecturas = list(pool.map(lambda par: leer_pagina(motor, carpeta / par[0], par[1]), paginas))
    costo = Costo(enviadas=len(paginas), en_cache=sum(lec.en_cache for lec in lecturas))
    for lectura in lecturas:
        if not lectura.en_cache:
            costo.uso.update({clave: valor for clave, valor in lectura.uso.items() if isinstance(valor, int)})
    nombre_to_paginas = {doc.nombre: list(doc.paginas) for doc in documentos}
    pagina_to_motor = {}
    for (nombre, n), lectura in zip(paginas, lecturas):
        if lectura.texto.strip():
            nombre_to_paginas[nombre][n - 1] = texto_de_markdown(lectura.texto)
            pagina_to_motor[(nombre, n)] = motor
    leidos = {nombre for nombre, _ in pagina_to_motor}
    nuevos = [dataclasses.replace(doc, paginas=nombre_to_paginas[doc.nombre]) if doc.nombre in leidos else doc for doc in documentos]
    return nuevos, pagina_to_motor, costo


def ruta_pagina_releida(pdf: Path, pagina: int) -> Path:
    """Ruta del texto de Tesseract de una página con capa de texto corrupta.

    Args:
        pdf: PDF original.
        pagina: número de página, desde 1.

    Returns:
        La ruta en el caché de páginas, exista o no.
    """
    return CACHE_PAGINAS / Motor.TESSERACT.value / IDIOMA_OCR / hash_archivo(pdf) / f"{pagina}.json"


def releer_paginas(pdf: Path, paginas: list[int]) -> bool:
    """Lee con Tesseract, por ocrmypdf con --force-ocr, las páginas que faltan en el caché y guarda el texto de cada una.

    Args:
        pdf: PDF original con capa de texto corrupta.
        paginas: números de página, desde 1.

    Returns:
        True si todas las páginas quedaron en el caché. Una página que pdftotext no lee o deja vacía no se guarda.
    """
    faltan = [n for n in paginas if not ruta_pagina_releida(pdf, n).exists()]
    if not faltan:
        return True
    if not ocrmypdf_disponible():
        return False
    with tempfile.TemporaryDirectory() as tmp:
        salida = Path(tmp) / "ocr.pdf"
        if not _correr_ocrmypdf(["--force-ocr", "--pages", ",".join(map(str, faltan))], pdf, salida):
            return False
        completas = True
        for n in faltan:
            try:
                resultado = subprocess.run(
                    [inf.PDFTOTEXT, "-layout", "-f", str(n), "-l", str(n), str(salida), "-"],
                    capture_output=True, timeout=TIEMPO_MAXIMO_PDFTOTEXT_S,
                )
            except (OSError, subprocess.TimeoutExpired):
                completas = False
                continue
            texto = resultado.stdout.decode("utf-8", "replace").split("\f")[0]
            if resultado.returncode != 0 or not texto.strip():
                completas = False
                continue
            ruta = ruta_pagina_releida(pdf, n)
            ruta.parent.mkdir(parents=True, exist_ok=True)
            temporal = ruta.with_suffix(".tmp")
            temporal.write_text(json.dumps({"texto": texto}, ensure_ascii=False), encoding="utf-8")
            temporal.replace(ruta)
    return completas


def documentos_de_carpeta(
    zona: str, carpeta: Path, originales: list | None = None,
) -> tuple[list[inf.Documento], set[str], set[tuple[str, int]]]:
    """Documentos de la carpeta, con la versión con OCR de los PDF escaneados y el texto de Tesseract de las páginas
    con capa de texto corrupta que ya están en el caché.

    Args:
        zona: nombre de la zona.
        carpeta: carpeta del informe en data/imiv/docs/<zona>/.
        originales: documentos ya extraídos de los PDF originales, en el orden de `pdfs_de_carpeta`, para no leerlos de nuevo.

    Returns:
        Los documentos extraídos, el conjunto de nombres (rutas relativas) leídos desde el OCR y los pares
        (nombre, página) releídos con Tesseract.
    """
    documentos, con_ocr, releidas = [], set(), set()
    for i, pdf in enumerate(pdfs_de_carpeta(carpeta)):
        ocr = ruta_ocr(zona, carpeta, pdf)
        if ocr.exists():
            documentos.append(inf.extraer_documento(OCR / zona / carpeta.name, ocr))
            con_ocr.add(str(pdf.relative_to(carpeta)))
            continue
        documento = originales[i] if originales else inf.extraer_documento(carpeta, pdf)
        paginas = list(documento.paginas)
        for n in paginas_a_releer(carpeta, pdf, documento):
            ruta = ruta_pagina_releida(pdf, n)
            if ruta.exists():
                paginas[n - 1] = json.loads(ruta.read_text(encoding="utf-8"))["texto"]
                releidas.add((documento.nombre, n))
        documentos.append(dataclasses.replace(documento, paginas=paginas) if paginas != documento.paginas else documento)
    return documentos, con_ocr, releidas


def separar_filas(carpeta_nombre: str, fila: dict, catalogo: dict, metodo: str) -> dict:
    """Reparte el resultado de `leer_informe` en las filas de los cinco CSV.

    Args:
        carpeta_nombre: nombre de la carpeta del informe.
        fila: diccionario que devuelve `informes.leer_informe`; no se modifica.
        catalogo: fila del catálogo de la carpeta, o vacío.
        metodo: valor de la columna `metodo` de todas las filas.

    Returns:
        Diccionario {informes, impacto, razones, saturacion, modelo_vs_observado} con listas de filas.
    """
    fila = dict(fila)
    fila.update({campo: catalogo.get(campo, "") for campo in inf.CAMPOS_CATALOGO})
    if isinstance(fila.get("usos"), dict):
        fila["usos"] = json.dumps({u: inf._numero_json(m2) for u, m2 in fila["usos"].items()}, ensure_ascii=False)
    def con_metodo(filas):
        return [{**f, "metodo": metodo} for f in filas]

    resultado = {
        "impacto": con_metodo(inf._sin_repetidas({"informe": carpeta_nombre, **f} for f in fila.pop("impacto", []))),
        "razones": con_metodo(
            {"informe": carpeta_nombre, "resolucion_numero": fila.get("resolucion_numero", ""), "n": n, "texto": t}
            for n, t in enumerate(fila.pop("razones", []), 1)
        ),
        "saturacion": con_metodo(
            inf._sin_repetidas({"informe": carpeta_nombre, "arco": a, "interseccion": i} for a, i in fila.pop("saturacion", []))
        ),
        "modelo_vs_observado": con_metodo(inf._sin_repetidas({"informe": carpeta_nombre, **f} for f in fila.pop("geh", []))),
    }
    fila.pop("geh_descartadas", None)
    resultado["informes"] = [{**fila, "metodo": metodo}]
    return resultado


def escribir_tablas(prefijo: str, zona: str, tabla_to_filas: dict) -> None:
    """Escribe los cinco CSV de data/imiv/asistido/ con la columna `metodo` al final.

    Args:
        prefijo: `ocr` o `modelo`; da nombres como ocr_informes_<zona>.csv.
        zona: nombre de la zona.
        tabla_to_filas: filas de cada tabla, con las claves de `TABLA_TO_COLUMNAS`.

    Returns:
        Nada.
    """
    ASISTIDO.mkdir(parents=True, exist_ok=True)
    for tabla, columnas in TABLA_TO_COLUMNAS.items():
        columnas = columnas + ["metodo"]
        with open(ASISTIDO / f"{prefijo}_{tabla}_{zona}.csv", "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=columnas)
            writer.writeheader()
            writer.writerows({c: inf._texto(f.get(c)) for c in columnas} for f in tabla_to_filas.get(tabla, []))


def pendientes_de_ocr(zona: str) -> list[tuple[Path, Path]]:
    """PDF escaneados relevantes de los informes incompletos de la zona.

    Args:
        zona: nombre de la zona.

    Returns:
        Pares (PDF original, ruta de su versión con OCR).
    """
    pares = []
    for nombre in informes_incompletos(zona):
        carpeta = inf.DOCS / zona / nombre
        for pdf in pdfs_de_carpeta(carpeta):
            if _es_relevante(carpeta, pdf) and _es_escaneado(pdf):
                pares.append((pdf, ruta_ocr(zona, carpeta, pdf)))
    return pares


def procesar_zona(zona: str) -> None:
    """Aplica OCR a los PDF escaneados de los informes incompletos, relee las páginas con capa de texto corrupta y
    vuelve a leer esos informes con informes.py.

    Escribe ocr_<tabla>_<zona>.csv con las carpetas que tienen al menos un PDF con OCR o una página releída, con
    `metodo` `ocr`, `reocr` o los dos. Sus valores no tienen segunda lectura: la hace informes_asistido.py. Si
    ocrmypdf no corre y falta el OCR de algún PDF o página, no reescribe esos CSV.

    Args:
        zona: nombre de la zona.

    Returns:
        Nada. Imprime cuántos PDF y páginas se procesaron y el estado antes y después de cada carpeta con OCR.
    """
    pares = pendientes_de_ocr(zona)
    with cf.ThreadPoolExecutor(TRABAJOS_PARALELOS) as pool:
        listos = list(pool.map(lambda par: aplicar_ocr(*par), pares))
    print(f"{zona}: {len(pares)} PDF escaneados relevantes, {sum(listos)} con OCR")

    carpeta_to_originales = {}
    a_releer = []
    for nombre in informes_incompletos(zona):
        carpeta = inf.DOCS / zona / nombre
        pdfs = pdfs_de_carpeta(carpeta)
        carpeta_to_originales[nombre] = [inf.extraer_documento(carpeta, pdf) for pdf in pdfs]
        for pdf, documento in zip(pdfs, carpeta_to_originales[nombre]):
            paginas = [] if ruta_ocr(zona, carpeta, pdf).exists() else paginas_a_releer(carpeta, pdf, documento)
            if paginas:
                a_releer.append((nombre, pdf, paginas))
    with cf.ThreadPoolExecutor(TRABAJOS_PARALELOS) as pool:
        relecturas_completas = list(pool.map(lambda trio: releer_paginas(trio[1], trio[2]), a_releer))
    print(
        f"{zona}: {sum(len(paginas) for _, _, paginas in a_releer)} páginas con capa de texto corrupta en "
        f"{len(a_releer)} PDF de {len({nombre for nombre, _, _ in a_releer})} informes, "
        f"{sum(relecturas_completas)} PDF releídos"
    )
    if not (all(listos) and all(relecturas_completas)) and not ocrmypdf_disponible():
        print(f"  {zona}: sin ocrmypdf quedan PDF sin OCR; no se reescriben los ocr_<tabla>_{zona}.csv")
        return

    carpeta_to_catalogo = inf._catalogo(zona)
    tabla_to_filas = {tabla: [] for tabla in TABLA_TO_COLUMNAS}
    cambios = Counter()
    for nombre, originales in carpeta_to_originales.items():
        carpeta = inf.DOCS / zona / nombre
        documentos, con_ocr, releidas = documentos_de_carpeta(zona, carpeta, originales)
        if not con_ocr and not releidas:
            continue
        antes = inf.leer_informe(carpeta, originales)
        despues = inf.leer_informe(carpeta, documentos)
        cambios[(antes["estado"], despues["estado"])] += 1
        metodo = ",".join(m for m, usado in ((METODO_OCR, con_ocr), (METODO_REOCR, releidas)) if usado)
        for tabla, filas in separar_filas(nombre, despues, carpeta_to_catalogo.get(nombre, {}), metodo).items():
            tabla_to_filas[tabla] += filas
    escribir_tablas("ocr", zona, tabla_to_filas)
    for (antes, despues), n in sorted(cambios.items()):
        print(f"  {antes} a {despues}: {n}")


def main(zonas: list[str]) -> None:
    """Procesa las zonas pedidas, o todas las de `ZONES`; omite las que no tienen documentos o informes_<zona>.csv.

    Args:
        zonas: nombres de zona de la línea de comandos.

    Returns:
        Nada.
    """
    for zona in zonas_a_procesar(zonas):
        procesar_zona(zona)


if __name__ == "__main__":
    main(sys.argv[1:])
