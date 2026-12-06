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

# Los oficios ORD de los EISTU antiguos traen la aprobación; se suman a fichas, resoluciones e informes.
ORD_ARCHIVO_RE = re.compile(r"(^|[^a-z])ord([^a-z]|$)|oficio", re.I)
# Certificados, planos y mediciones no traen datos del informe.
NO_RELEVANTE_RE = re.compile(r"(^|[^a-z])cip([^a-z]|$)|certificado|informes_previos|anteproyecto|catastro|plano|lamina|medicion|conteo", re.I)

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
    comando = [
        *OCRMYPDF, "-l", IDIOMA_OCR, "--skip-text", "--rotate-pages", "--deskew",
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


def documentos_de_carpeta(zona: str, carpeta: Path, originales: list | None = None) -> tuple[list[inf.Documento], set[str]]:
    """Documentos de la carpeta, usando la versión con OCR de los PDF que la tienen.

    Args:
        zona: nombre de la zona.
        carpeta: carpeta del informe en data/imiv/docs/<zona>/.
        originales: documentos ya extraídos de los PDF originales, en el orden de `pdfs_de_carpeta`, para no leerlos de nuevo.

    Returns:
        Los documentos extraídos y el conjunto de nombres (rutas relativas) leídos desde el OCR.
    """
    documentos, con_ocr = [], set()
    for i, pdf in enumerate(pdfs_de_carpeta(carpeta)):
        ocr = ruta_ocr(zona, carpeta, pdf)
        if ocr.exists():
            documentos.append(inf.extraer_documento(OCR / zona / carpeta.name, ocr))
            con_ocr.add(str(pdf.relative_to(carpeta)))
        else:
            documentos.append(originales[i] if originales else inf.extraer_documento(carpeta, pdf))
    return documentos, con_ocr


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
    """Aplica OCR a los PDF escaneados de los informes incompletos y vuelve a leerlos con informes.py.

    Escribe ocr_<tabla>_<zona>.csv con las carpetas que tienen al menos un PDF con OCR. Sus valores no tienen
    segunda lectura: la hace informes_asistido.py. Si ocrmypdf no corre y falta el OCR de algún PDF, no reescribe esos CSV.

    Args:
        zona: nombre de la zona.

    Returns:
        Nada. Imprime cuántos PDF se procesaron y el estado antes y después de cada carpeta con OCR.
    """
    pares = pendientes_de_ocr(zona)
    with cf.ThreadPoolExecutor(TRABAJOS_PARALELOS) as pool:
        listos = list(pool.map(lambda par: aplicar_ocr(*par), pares))
    print(f"{zona}: {len(pares)} PDF escaneados relevantes, {sum(listos)} con OCR")
    if not all(listos) and not ocrmypdf_disponible():
        print(f"  {zona}: sin ocrmypdf quedan PDF sin OCR; no se reescriben los ocr_<tabla>_{zona}.csv")
        return

    carpeta_to_catalogo = inf._catalogo(zona)
    tabla_to_filas = {tabla: [] for tabla in TABLA_TO_COLUMNAS}
    cambios = Counter()
    for nombre in informes_incompletos(zona):
        carpeta = inf.DOCS / zona / nombre
        if not any(ruta_ocr(zona, carpeta, pdf).exists() for pdf in pdfs_de_carpeta(carpeta)):
            continue
        originales = [inf.extraer_documento(carpeta, p) for p in pdfs_de_carpeta(carpeta)]
        documentos, _ = documentos_de_carpeta(zona, carpeta, originales)
        antes = inf.leer_informe(carpeta, originales)
        despues = inf.leer_informe(carpeta, documentos)
        cambios[(antes["estado"], despues["estado"])] += 1
        for tabla, filas in separar_filas(nombre, despues, carpeta_to_catalogo.get(nombre, {}), "ocr").items():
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
