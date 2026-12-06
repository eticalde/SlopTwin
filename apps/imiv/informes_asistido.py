import base64
import concurrent.futures as cf
import csv
import hashlib
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path

import informes as inf
import ocr
from fetch import ZONES

URL_MODELO = os.environ.get("INKLING_BASE_URL", "https://inkling.velum.sh/v1").rstrip("/") + "/responses"
MODELO = os.environ.get("INKLING_MODEL", "inkling-2-mini")
VARIABLE_CLAVE = "INKLING_API_KEY"
# Si la variable no está en el entorno, se busca una línea «export INKLING_API_KEY=...» en este archivo.
ARCHIVO_CLAVE = Path.home() / ".config" / "inkling" / "env"
# Forma parte de la llave del caché: cambiarla obliga a pedir de nuevo todas las respuestas.
VERSION_PROMPT = "v1"
CACHE = inf.ROOT / "data" / "raw" / "imiv_llm_cache"
TIEMPO_MAXIMO_S = 900
REINTENTOS = 3
ESPERA_REINTENTO_S = 10
MAX_TOKENS_SALIDA = 32000
# Si el razonamiento agota los tokens sin responder, se pide una vez más con este esfuerzo.
ESFUERZO_REINTENTO = "low"
INFORMES_PARALELOS = 6

MAX_PAGINAS_GRUPO = 5
MAX_PAGINAS_RESOLUCION = 12
MAX_CARACTERES_PAGINA = 9000
MAX_PAGINAS_IMAGEN = 3
# Las páginas de la ficha SEIM van antes que las del informe al elegir qué enviar.
PRIORIDAD_FICHA = 100
DPI_IMAGEN = 150
CALIDAD_JPEG = 85
TIEMPO_RENDER_S = 120
TIEMPO_TESSERACT_S = 300
PSM_TESSERACT = "6"
LARGO_ANCLA_RAZON = 50
LARGO_VALOR_REGISTRO = 80
TOLERANCIA_NUMERO = 1e-6
TOLERANCIA_VEH = 1.0

ZONA_REFERENCIA = "el-cortijo"
RADIOS_REFERENCIA_KM = (1.5, 3.0)
RADIO_TIERRA_KM = 6371.0


class Metodo(str, Enum):
    """Cómo se obtuvo un valor asistido."""

    OCR = "ocr"
    MODELO_TEXTO = "modelo_texto"
    MODELO_IMAGEN = "modelo_imagen"
    OCR_MODELO = "ocr+modelo"


class Grupo(str, Enum):
    """Grupos de datos que se piden al modelo, uno por pedido."""

    FICHA = "ficha"
    INDUCIDO = "inducido"
    IMPACTO = "impacto"
    SATURACION = "saturacion"
    GEH = "geh"
    RESOLUCION = "resolucion"


class Resultado(str, Enum):
    """Resultado de verificar un valor."""

    OK = "ok"
    FALLA = "falla"


COLUMNAS_FLUJO = sorted(set(inf.PERIODO_TO_COLUMNA.values()))
GRUPO_TO_CLAVES = {
    Grupo.FICHA: ["superficie_m2", "usos"],
    Grupo.INDUCIDO: COLUMNAS_FLUJO,
    Grupo.IMPACTO: ["impacto"],
    Grupo.SATURACION: ["saturacion"],
    Grupo.GEH: ["geh"],
    Grupo.RESOLUCION: ["resolucion", "resolucion_numero", "resolucion_fecha", "razones"],
}
COLUMNAS_VERIFICACION = ["informe", "grupo", "campo", "valor", "archivo", "pagina", "metodo", "resultado", "motivo"]
COLUMNAS_CAMBIOS = [
    "informe", "nombre", "tipo", "lon", "lat", "distancia_referencia_km", "estado_antes", "estado_ocr",
    "estado_despues", "metodos", "grupos_nuevos",
]

SUPERFICIE_PAGINA_RE = re.compile(r"edificad|superficie")
INDUCIDO_PAGINA_RE = re.compile(r"inducid")
IMPACTO_PAGINA_RE = re.compile(r"impacto del proyecto|costo social|impacto por incremento|variacion porcentual")
SATURACION_PAGINA_RE = re.compile(r"grado\s+de\s+saturacion")
GEH_PAGINA_RE = re.compile(r"\bgeh\b")
# Períodos de los títulos de calibración que no dicen mañana, mediodía o tarde.
CODIGO_GEH_TO_PERIODO = {"PML": "punta_manana", "PM": "punta_manana", "PMDL": "mediodia", "PMD": "mediodia",
                         "PTL": "punta_tarde", "PT": "punta_tarde"}
CODIGO_GEH_RE = re.compile(r"(?<![\w-])(P[MT]D?(?:-?[LFS])?)(?![\w])", re.I)
RESOLUCION_DOC_RE = re.compile(r"aprueb|rechaz|desist")
FECHA_ISO_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$")
NO_ALFANUMERICO_RE = re.compile(r"[^a-z0-9]+")
UNIDAD_SUPERFICIE_RE = re.compile(r"m[2²]", re.I)
MILES_ENTRE_DIGITOS_RE = re.compile(r"(?<=\d)\.(?=\d{3}(?!\d))")
GUION_CON_ESPACIOS_RE = re.compile(r"\s*-\s*")
# Las razones de un rechazo van después de una frase como «por los siguientes motivos» (texto normalizado).
INTRO_RAZONES_RE = re.compile(r"\b(siguientes|por las|por los)( siguientes)? (razones|motivos|fundamentos)\b")
MES_TO_NOMBRE = {n: nombre for nombre, n in inf.MESES.items() if nombre != "setiembre"}

PROMPT_COMUN = """Eres un extractor de datos de informes de mitigación de impacto vial de Chile (IMIV, EISTU, IVB), sus fichas SEIM y sus resoluciones.
Recibes páginas de un PDF. Cada página empieza con una línea «=== ARCHIVO: <nombre> | PAGINA: <n> ===» (o es una imagen de una página).
Reglas:
1. Responde solo con un objeto JSON válido, sin texto adicional ni bloques de código.
2. Copia cada número como texto, exactamente como está impreso, con sus puntos y comas. No calcules, no sumes, no redondees, no conviertas unidades.
3. Cada valor lleva el archivo y la página donde aparece impreso.
4. Si un dato no aparece, usa null o una lista vacía. Nunca inventes ni estimes.
"""
GRUPO_TO_PROMPT = {
    Grupo.FICHA: """Extrae la superficie edificada total del proyecto (m2) y la superficie edificada por uso o destino.
No uses la superficie del terreno ni la superficie útil de una unidad.
JSON: {"superficie_edificada_total": {"valor": "12.450,18", "archivo": "...", "pagina": 2} o null,
"usos": [{"uso": "Vivienda", "m2": "10.000", "archivo": "...", "pagina": 2}]}""",
    Grupo.INDUCIDO: """Extrae el flujo vehicular inducido por el proyecto en transporte privado (vehículos por hora), por período.
No uses tasas de inducción, viajes en transporte público, peatones ni ciclos. Si hay varias etapas, usa la tabla del proyecto completo.
Si el informe trae una fila o tabla de total del proyecto, devuelve solo esas filas con uso «TOTAL». Si no, devuelve una fila por uso y período.
El período va como está impreso (PM-L, PMD-L, PT-L, PMD-F, PT-F, PM, PT...). entrada, salida y total son las columnas impresas; null si no están.
JSON: {"filas": [{"uso": "TOTAL", "periodo": "PM-L", "entrada": "18", "salida": "90", "total": "108", "archivo": "...", "pagina": 21}]}""",
    Grupo.IMPACTO: """Extrae la tabla del DS 30 de cálculo del impacto del proyecto: costo social de la situación base y de la situación con proyecto (sin mitigar), su diferencia y el impacto porcentual, por corte temporal y período.
Excluye las tablas del proyecto mitigado o mejorado. corte es el año del corte temporal. cumple es el «SI» o «NO» impreso, o null.
JSON: {"filas": [{"corte": "2025", "periodo": "PM", "costo_base": "40.633,34", "costo_proyecto": "41.012,10", "diferencia": "378,76", "impacto_pct": "0,93%", "cumple": "SI", "archivo": "...", "pagina": 120}]}""",
    Grupo.SATURACION: """Extrae solo los arcos de la tabla de arcos o intersecciones que superan el grado de saturación (los que no cumplen).
JSON: {"arcos": [{"arco": "12-13", "interseccion": "Av. X / Calle Y", "archivo": "...", "pagina": 140}]}""",
    Grupo.GEH: """Extrae las filas de las tablas de calibración que comparan el flujo observado (conteo) con el modelado (simulado) y su GEH, con los nodos A, B y C del giro. Máximo 40 filas por tabla.
periodo_titulo es el período que dice el título del cuadro.
JSON: {"tablas": [{"periodo_titulo": "Punta Mañana", "archivo": "...", "pagina": 80, "filas": [{"a": "101", "b": "102", "c": "103", "observado": "520", "modelado": "498", "geh": "0,97"}]}]}""",
    Grupo.RESOLUCION: """Extrae de la resolución u oficio final: el dictamen (aprobado, rechazado o desistido), el número de la Resolución Exenta o del ORD, la fecha de emisión y, solo si rechaza, las razones numeradas, copiadas textualmente.
fecha va en formato AAAA-MM-DD; fecha_impresa es la fecha tal como está impresa.
JSON: {"dictamen": "rechazado", "numero": "1234", "fecha": "2024-01-11", "fecha_impresa": "Santiago, 11/01/2024", "archivo": "...", "pagina": 1,
"razones": [{"n": 1, "texto": "...", "pagina": 2}]}""",
}


@dataclass
class Verificado:
    """Valores de un grupo que pasaron la verificación, con las páginas y los números impresos de cada archivo citado."""

    valores: dict
    metodo: Metodo
    archivo_to_paginas: dict = field(default_factory=lambda: defaultdict(set))
    archivo_to_numeros: dict = field(default_factory=lambda: defaultdict(list))

    def citar(self, archivo, pagina, *numeros):
        """Anota la página de un archivo citado y los números que la segunda lectura de esa página debe reproducir."""
        self.archivo_to_paginas[archivo].add(int(pagina))
        self.archivo_to_numeros[archivo] += [n for n in numeros if n is not None]


@dataclass
class Contexto:
    """Documentos de una carpeta y registro de verificaciones de un informe."""

    zona: str
    carpeta: Path
    documentos: list
    con_ocr: set
    verificaciones: list = field(default_factory=list)

    def documento(self, archivo):
        """Documento por su nombre relativo o por su nombre de archivo, o None."""
        for doc in self.documentos:
            if doc.nombre == archivo or Path(doc.nombre).name == Path(str(archivo)).name:
                return doc
        return None

    def anotar(self, grupo, campo, valor, archivo, pagina, metodo, motivo=""):
        """Registra el resultado de verificar un valor y devuelve si pasó (motivo vacío)."""
        doc = self.documento(archivo) if archivo else None
        if metodo == Metodo.MODELO_TEXTO and doc and doc.nombre in self.con_ocr:
            metodo = Metodo.OCR_MODELO
        self.verificaciones.append({
            "informe": self.carpeta.name, "grupo": grupo.value, "campo": campo,
            "valor": str(valor)[:LARGO_VALOR_REGISTRO], "archivo": archivo, "pagina": pagina, "metodo": metodo.value,
            "resultado": (Resultado.FALLA if motivo else Resultado.OK).value, "motivo": motivo,
        })
        return not motivo


class SinClave(RuntimeError):
    """Falta la clave del modelo y la respuesta no está en caché."""


def _clave_de_archivo() -> str:
    """Valor de la clave en `ARCHIVO_CLAVE`, o vacío si el archivo o la línea no existen."""
    if not ARCHIVO_CLAVE.is_file():
        return ""
    for linea in ARCHIVO_CLAVE.read_text(encoding="utf-8").splitlines():
        nombre, _, valor = linea.strip().removeprefix("export ").partition("=")
        if nombre.strip() == VARIABLE_CLAVE:
            return valor.strip().strip("'\"")
    return ""


def _clave_api() -> str:
    """Clave del modelo desde el entorno o desde `ARCHIVO_CLAVE`; lanza SinClave si no está en ninguno."""
    clave = os.environ.get(VARIABLE_CLAVE) or _clave_de_archivo()
    if not clave:
        raise SinClave(f"Falta {VARIABLE_CLAVE} en el entorno y en {ARCHIVO_CLAVE}, y la respuesta no está en caché")
    return clave


def _texto_salida(respuesta: dict) -> str:
    """Texto del mensaje final de una respuesta de la API Responses."""
    return "".join(
        c.get("text", "") for o in respuesta.get("output", []) if o.get("type") == "message"
        for c in o.get("content") or [] if c.get("type") == "output_text"
    )


def llamar_modelo(prompt: str, contenido: list, esfuerzo: str | None = None) -> str:
    """Llama al modelo con caché en disco, por hash de la versión del prompt, el modelo, el prompt, la entrada y el esfuerzo.

    Args:
        prompt: instrucciones del pedido.
        contenido: partes de entrada de la API Responses (`input_text` o `input_image`).
        esfuerzo: esfuerzo de razonamiento; None usa el del modelo.

    Returns:
        El texto de salida del modelo, que puede ser vacío. Una respuesta en caché se devuelve sin llamar a la API.
    """
    llave_cache = [VERSION_PROMPT, MODELO, prompt, contenido] + ([esfuerzo] if esfuerzo else [])
    resumen = hashlib.sha256(json.dumps(llave_cache, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
    ruta = CACHE / resumen[:2] / f"{resumen}.json"
    if ruta.exists():
        return json.loads(ruta.read_text(encoding="utf-8"))["salida"]
    cuerpo = {
        "model": MODELO, "temperature": 0, "max_output_tokens": MAX_TOKENS_SALIDA,
        "instructions": prompt, "input": [{"role": "user", "content": contenido}],
    }
    if esfuerzo:
        cuerpo["reasoning"] = {"effort": esfuerzo}
    pedido = urllib.request.Request(
        URL_MODELO, data=json.dumps(cuerpo).encode("utf-8"),
        headers={"Authorization": f"Bearer {_clave_api()}", "Content-Type": "application/json"},
    )
    for intento in range(REINTENTOS):
        try:
            with urllib.request.urlopen(pedido, timeout=TIEMPO_MAXIMO_S) as fh:
                respuesta = json.load(fh)
            break
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            if intento == REINTENTOS - 1:
                raise RuntimeError(f"El modelo no respondió: {type(error).__name__}") from None
            time.sleep(ESPERA_REINTENTO_S * (intento + 1))
    salida = _texto_salida(respuesta)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_suffix(".tmp")
    temporal.write_text(json.dumps({
        "version": VERSION_PROMPT, "modelo": MODELO, "salida": salida, "uso": respuesta.get("usage", {}),
    }, ensure_ascii=False), encoding="utf-8")
    temporal.replace(ruta)
    return salida


def _pedir(prompt: str, contenido: list) -> str:
    """Salida del modelo; si viene vacía, la de un segundo pedido con menos razonamiento."""
    return llamar_modelo(prompt, contenido) or llamar_modelo(prompt, contenido, ESFUERZO_REINTENTO)


def _json(texto: str) -> dict:
    """Objeto JSON de la salida del modelo, o vacío si no se puede leer."""
    texto = FENCE_RE.sub("", texto.strip())
    inicio, fin = texto.find("{"), texto.rfind("}")
    if inicio < 0 or fin < inicio:
        return {}
    try:
        objeto = json.loads(texto[inicio:fin + 1])
    except json.JSONDecodeError:
        return {}
    return objeto if isinstance(objeto, dict) else {}


def _compacto(texto: str) -> str:
    """Texto sin espacios repetidos ni líneas vacías, cortado al largo máximo de una página."""
    lineas = (re.sub(r" {3,}", "   ", linea.rstrip()) for linea in texto.splitlines())
    return "\n".join(linea for linea in lineas if linea.strip())[:MAX_CARACTERES_PAGINA]


def _pedido_texto(grupo: Grupo, paginas: list) -> dict:
    """Pide un grupo al modelo con el texto de las páginas [(documento, n)]."""
    partes = [f"=== ARCHIVO: {doc.nombre} | PAGINA: {n} ===\n{_compacto(doc.paginas[n - 1])}" for doc, n in paginas]
    return _json(_pedir(PROMPT_COMUN + GRUPO_TO_PROMPT[grupo], [{"type": "input_text", "text": "\n\n".join(partes)}]))


def renderizar(pdf: Path, pagina: int) -> bytes:
    """Imagen JPEG de una página del PDF.

    Args:
        pdf: ruta del PDF.
        pagina: número de página, desde 1.

    Returns:
        Los bytes JPEG, o vacío si no se pudo renderizar.
    """
    with tempfile.TemporaryDirectory() as tmp:
        prefijo = Path(tmp) / "p"
        subprocess.run(
            ["pdftoppm", "-r", str(DPI_IMAGEN), "-f", str(pagina), "-l", str(pagina), "-jpeg",
             "-jpegopt", f"quality={CALIDAD_JPEG}", "-singlefile", str(pdf), str(prefijo)],
            capture_output=True, timeout=TIEMPO_RENDER_S,
        )
        salida = prefijo.with_suffix(".jpg")
        return salida.read_bytes() if salida.exists() else b""


def _leer_con_tesseract(imagen: bytes) -> str:
    """Texto de una imagen leído con Tesseract en español."""
    with tempfile.NamedTemporaryFile(suffix=".jpg") as fh:
        fh.write(imagen)
        fh.flush()
        salida = subprocess.run(
            ["tesseract", fh.name, "-", "-l", ocr.IDIOMA_OCR, "--psm", PSM_TESSERACT],
            capture_output=True, timeout=TIEMPO_TESSERACT_S,
        )
    return salida.stdout.decode("utf-8", "replace")


def _pedido_imagen(grupo: Grupo, archivo: str, pagina: int, imagen: bytes) -> dict:
    """Pide un grupo al modelo con la imagen de una página."""
    contenido = [
        {"type": "input_text", "text": f"=== ARCHIVO: {archivo} | PAGINA: {pagina} === (imagen)"},
        {"type": "input_image", "image_url": "data:image/jpeg;base64," + base64.b64encode(imagen).decode()},
    ]
    return _json(_pedir(PROMPT_COMUN + GRUPO_TO_PROMPT[grupo], contenido))


def _interpretaciones(token: str) -> set:
    """Valores posibles de un número impreso: el de informes.py y, con un solo separador seguido de tres dígitos, también el decimal."""
    valor = inf._numero(token)
    valores = {valor} if valor is not None else set()
    t = token.replace("$", "").replace(" ", "").rstrip("%")
    m = re.fullmatch(r"(-?\d+)[.,](\d{3})", t)
    if m:
        valores.add(float(f"{m.group(1)}.{m.group(2)}"))
    return valores


def _valor_impreso(valor, texto: str):
    """Valor de un número del modelo si es uno de los números impresos en el texto, o None.

    Compara número contra número, no subcadenas: «18» no calza con «2018».
    """
    numero = inf.NUMERO_RE.search(UNIDAD_SUPERFICIE_RE.sub("", str(valor or "")).replace(" ", ""))
    if not numero:
        return None
    crudo = numero.group().rstrip(".,")
    candidatos = _interpretaciones(crudo)
    tokens = [t.rstrip(".,") for t in inf.NUMERO_RE.findall(texto)]
    en_texto = set().union(*(_interpretaciones(t) for t in tokens)) if tokens else set()
    coinciden = sorted(c for c in candidatos if c in en_texto)
    preferido = inf._numero(crudo)
    if preferido in coinciden:
        return preferido
    return coinciden[0] if coinciden else None


def _numeros_texto(texto: str) -> set:
    """Todos los valores numéricos posibles de un texto."""
    valores = set()
    for token in inf.NUMERO_RE.findall(texto):
        valores |= _interpretaciones(token.rstrip(".,"))
    return valores


def _unidad(texto: str) -> float:
    """Valor de la última cifra impresa de un número: 1 para enteros o miles, 0,01 para dos decimales."""
    t = str(texto).replace("$", "").replace(" ", "").rstrip("%")
    separadores = re.findall(r"[.,]", t)
    if not separadores:
        return 1.0
    ultimo = max(t.rfind("."), t.rfind(","))
    decimales = t[ultimo + 1:]
    if len(set(separadores)) == 1 and len(decimales) == 3:
        return 1.0
    return 10.0 ** -len(decimales)


def _dicts(valor) -> list:
    """Elementos de una lista del modelo que son objetos; el resto se ignora."""
    return [v for v in valor if isinstance(v, dict)] if isinstance(valor, list) else []


def _verificar_ficha(ctx, salida, fuente_de, metodo, fila):
    """Superficie total impresa en una página que habla de superficie edificada; usos impresos que no superen el total."""
    verificado = Verificado({}, metodo)
    total = salida.get("superficie_edificada_total")
    total = total if isinstance(total, dict) else {}
    if total.get("valor"):
        archivo, pagina = total.get("archivo"), total.get("pagina")
        texto = fuente_de(archivo, pagina)
        numero = _valor_impreso(total["valor"], texto) if texto else None
        motivo = (
            "pagina no encontrada" if texto is None else "no aparece en la pagina" if numero is None
            else "la pagina no habla de superficie edificada" if "edificad" not in inf._plano(texto) else ""
        )
        if ctx.anotar(Grupo.FICHA, "superficie_m2", total["valor"], archivo, pagina, metodo, motivo):
            verificado.valores["superficie_m2"] = numero
            verificado.citar(archivo, pagina, numero)
    uso_to_m2 = defaultdict(float)
    citas = []
    for uso in _dicts(salida.get("usos")):
        archivo, pagina = uso.get("archivo"), uso.get("pagina")
        texto = fuente_de(archivo, pagina)
        numero = _valor_impreso(uso.get("m2"), texto) if texto else None
        motivo = "pagina no encontrada" if texto is None else "no aparece en la pagina" if numero is None else ""
        if ctx.anotar(Grupo.FICHA, f"usos.{uso.get('uso')}", uso.get("m2"), archivo, pagina, metodo, motivo):
            uso_to_m2[str(uso.get("uso")).strip()] += numero
            citas.append((archivo, pagina, numero))
    if uso_to_m2:
        limite = verificado.valores.get("superficie_m2") or fila.get("superficie_m2")
        suma = sum(uso_to_m2.values())
        supera = limite and suma > limite * (1 + inf.TOLERANCIA_SUMA_USOS)
        motivo = f"usos suman {suma:.0f} y superan el total {limite:.0f}" if supera else ""
        if ctx.anotar(Grupo.FICHA, "usos", json.dumps(dict(uso_to_m2), ensure_ascii=False), "", "", metodo, motivo):
            verificado.valores["usos"] = dict(uso_to_m2)
            for cita in citas:
                verificado.citar(*cita)
    return verificado if verificado.valores else None


def _motivo_inducido(fila, texto, impresos, leidos, periodo, vistos):
    """Motivo por el que una fila de flujo inducido no pasa, o vacío."""
    if texto is None:
        return "pagina no encontrada"
    if not impresos:
        return "sin valores"
    if any(leidos[c] is None for c in impresos):
        return "no aparece en la pagina: " + ",".join(c for c in impresos if leidos[c] is None)
    if not re.search(rf"(?<![\w-]){re.escape(str(fila.get('periodo')))}(?![\w])", texto, re.I):
        return "el periodo no aparece en la pagina"
    if periodo not in inf.PERIODO_TO_COLUMNA:
        return "periodo sin columna"
    if len(impresos) == 3 and abs(leidos["entrada"] + leidos["salida"] - leidos["total"]) > TOLERANCIA_VEH:
        return "total distinto de entrada mas salida"
    if "total" not in impresos and len(impresos) < 2:
        return "falta entrada o salida para sumar"
    if (fila.get("uso"), periodo) in vistos:
        return "periodo repetido"
    return ""


def _verificar_inducido(ctx, salida, fuente_de, metodo, fila_informe):
    """Números impresos, período en la página, total igual a entrada más salida; sin total, la columna es la suma."""
    filas = _dicts(salida.get("filas"))
    if any("total" in inf._plano(str(f.get("uso", ""))) for f in filas):
        filas = [f for f in filas if "total" in inf._plano(str(f.get("uso", "")))]
    verificado = Verificado({}, metodo)
    periodo_to_veh = defaultdict(float)
    vistos = set()
    for fila in filas:
        archivo, pagina = fila.get("archivo"), fila.get("pagina")
        texto = fuente_de(archivo, pagina)
        periodo = inf._codigo_periodo(str(fila.get("periodo", "")))
        impresos = {c: fila.get(c) for c in ("entrada", "salida", "total") if fila.get(c) not in (None, "")}
        leidos = {c: _valor_impreso(v, texto) if texto else None for c, v in impresos.items()}
        motivo = _motivo_inducido(fila, texto, impresos, leidos, periodo, vistos)
        nombre = f"{fila.get('uso')}.{fila.get('periodo')}"
        if not ctx.anotar(Grupo.INDUCIDO, nombre, json.dumps(impresos, ensure_ascii=False), archivo, pagina, metodo, motivo):
            continue
        vistos.add((fila.get("uso"), periodo))
        periodo_to_veh[periodo] += leidos["total"] if "total" in leidos else leidos["entrada"] + leidos["salida"]
        verificado.citar(archivo, pagina, *leidos.values())
    verificado.valores = inf._columnas_flujo(dict(periodo_to_veh))
    return verificado if verificado.valores else None


def _motivo_impacto(texto, impresos, leidos, corte):
    """Motivo por el que una fila de impacto no pasa, o vacío."""
    if texto is None:
        return "pagina no encontrada"
    if "impacto_pct" not in impresos:
        return "sin porcentaje"
    if any(v is None for v in leidos.values()):
        return "no aparece en la pagina: " + ",".join(c for c, v in leidos.items() if v is None)
    if not corte:
        return "corte sin año"
    if "costo_base" not in leidos or "costo_proyecto" not in leidos:
        return "falta costo base o con proyecto"
    base, proyecto = leidos["costo_base"], leidos["costo_proyecto"]
    if not base:
        return "costo base nulo"
    if "diferencia" in leidos and abs(proyecto - base - leidos["diferencia"]) > _unidad(impresos["diferencia"]) + TOLERANCIA_NUMERO:
        return "proyecto menos base no da la diferencia"
    if abs((proyecto - base) / base * 100 - leidos["impacto_pct"]) > inf.TOLERANCIA_IMPACTO_PCT:
        return "diferencia sobre base no da el porcentaje"
    return ""


def _verificar_impacto(ctx, salida, fuente_de, metodo, fila_informe):
    """Números impresos; proyecto menos base igual a la diferencia y diferencia sobre base igual al porcentaje.

    `cumple` se deriva del umbral del DS 30, porque el «SI» o «NO» del modelo no se puede ubicar en una fila del texto.
    """
    verificado = Verificado({"impacto": []}, metodo)
    for fila in _dicts(salida.get("filas")):
        archivo, pagina = fila.get("archivo"), fila.get("pagina")
        texto = fuente_de(archivo, pagina)
        campos = ("costo_base", "costo_proyecto", "diferencia", "impacto_pct")
        impresos = {c: fila.get(c) for c in campos if fila.get(c) not in (None, "")}
        leidos = {c: _valor_impreso(v, texto) if texto else None for c, v in impresos.items()}
        ano = inf.ANO_RE.search(str(fila.get("corte") or ""))
        corte = ano.group(1) if ano else ""
        motivo = _motivo_impacto(texto, impresos, leidos, corte)
        nombre = f"{fila.get('corte')}.{fila.get('periodo')}"
        if not ctx.anotar(Grupo.IMPACTO, nombre, json.dumps(impresos, ensure_ascii=False), archivo, pagina, metodo, motivo):
            continue
        pct = leidos["impacto_pct"]
        verificado.valores["impacto"].append({
            "corte": corte, "periodo": str(fila.get("periodo")), "costo_base": leidos.get("costo_base"),
            "costo_proyecto": leidos.get("costo_proyecto"), "impacto_pct": pct,
            "cumple": "si" if pct <= inf.UMBRAL_SEMEJANZA_PCT else "no",
        })
        verificado.citar(archivo, pagina, *leidos.values())
    return verificado if verificado.valores["impacto"] else None


def _codigo_en_texto(codigo: str, texto: str) -> bool:
    """Si un código como «12-13» aparece entero en el texto, admitiendo espacios alrededor del guion."""
    normal = GUION_CON_ESPACIOS_RE.sub("-", texto)
    return bool(re.search(rf"(?<![\w-]){re.escape(codigo)}(?![\w-])", normal))


def _verificar_saturacion(ctx, salida, fuente_de, metodo, fila_informe):
    """El código del arco debe aparecer entero en la página citada."""
    verificado = Verificado({"saturacion": []}, metodo)
    for arco in _dicts(salida.get("arcos")):
        archivo, pagina = arco.get("archivo"), arco.get("pagina")
        texto = fuente_de(archivo, pagina)
        codigo = GUION_CON_ESPACIOS_RE.sub("-", str(arco.get("arco") or "").strip())
        motivo = (
            "pagina no encontrada" if texto is None else "arco sin codigo" if not codigo
            else "no aparece en la pagina" if not _codigo_en_texto(codigo, texto) else ""
        )
        if ctx.anotar(Grupo.SATURACION, codigo, arco.get("interseccion"), archivo, pagina, metodo, motivo):
            verificado.valores["saturacion"].append((codigo, str(arco.get("interseccion") or "").strip()))
            verificado.citar(archivo, pagina, *(float(n) for n in re.findall(r"\d+", codigo)))
    return verificado if verificado.valores["saturacion"] else None


def _periodo_geh(titulo: str):
    """Período de una tabla de calibración por las palabras de su título o, si no, por su código de período."""
    plano = inf._plano(titulo)
    periodo = next((p for clave, p in inf.TITULO_GEH_TO_PERIODO if clave in plano), None)
    codigo = CODIGO_GEH_RE.search(titulo)
    if periodo or not codigo:
        return periodo
    codigo = inf._codigo_periodo(codigo.group(1))
    return "sabado" if codigo[-1] in "FS" else CODIGO_GEH_TO_PERIODO.get(codigo)


def _verificar_geh(ctx, salida, fuente_de, metodo, fila_informe):
    """Flujos y GEH impresos, y GEH recalculado igual al impreso."""
    verificado = Verificado({"geh": []}, metodo)
    for tabla in _dicts(salida.get("tablas")):
        periodo = _periodo_geh(str(tabla.get("periodo_titulo") or ""))
        archivo, pagina = tabla.get("archivo"), tabla.get("pagina")
        texto = fuente_de(archivo, pagina)
        for fila in _dicts(tabla.get("filas")):
            nodos = [str(fila.get(c) or "") for c in ("a", "b", "c")]
            impresos = {c: fila.get(c) for c in ("observado", "modelado", "geh")}
            leidos = {c: _valor_impreso(v, texto) if texto else None for c, v in impresos.items()}
            motivo = ""
            if texto is None:
                motivo = "pagina no encontrada"
            elif not periodo:
                motivo = "periodo sin asignar"
            elif not all(n.isdigit() for n in nodos):
                motivo = "nodos no numericos"
            elif any(v is None for v in leidos.values()):
                motivo = "no aparece en la pagina"
            elif abs(inf._geh(leidos["modelado"], leidos["observado"]) - leidos["geh"]) > inf.TOLERANCIA_GEH:
                motivo = "GEH recalculado distinto del impreso"
            if not ctx.anotar(Grupo.GEH, "-".join(nodos), json.dumps(impresos, ensure_ascii=False), archivo, pagina, metodo, motivo):
                continue
            verificado.valores["geh"].append({
                "periodo": periodo, "a_nodo": nodos[0], "b_nodo": nodos[1], "c_nodo": nodos[2],
                "observado": leidos["observado"], "modelado": leidos["modelado"], "capacidad": None, "geh": leidos["geh"],
            })
            verificado.citar(archivo, pagina, *leidos.values())
    return verificado if verificado.valores["geh"] else None


def _variantes_fecha(iso: str) -> list:
    """Formas impresas posibles de una fecha ISO, sin espacios y sin tildes."""
    m = FECHA_ISO_RE.match(iso or "")
    if not m:
        return []
    ano, mes, dia = int(m.group(1)), int(m.group(2)), int(m.group(3))
    nombre = MES_TO_NOMBRE.get(mes, "")
    return [
        f"{dia}/{mes:02d}/{ano}", f"{dia:02d}/{mes:02d}/{ano}", f"{dia}/{mes}/{ano}", f"{dia:02d}.{mes:02d}.{ano}",
        f"{dia}de{nombre}de{ano}", f"{dia:02d}de{nombre}de{ano}", f"{dia}de{nombre}del{ano}",
    ]


def _normalizado(texto: str) -> str:
    """Texto sin tildes, en minúsculas y solo con letras y dígitos separados por un espacio."""
    return NO_ALFANUMERICO_RE.sub(" ", inf._plano(texto)).strip()


def _dictamen_pagina(texto: str) -> str:
    """Dictamen de una página con la regla de informes.py: el encabezado antes de «VISTO», con desistimiento antes que rechazo y aprobación."""
    visto = inf.VISTO_RE.search(texto)
    encabezado = texto[:visto.start()] if visto else texto
    for dictamen, patron in (("desistido", inf.DESISTIDO_RE), ("rechazado", inf.RECHAZADO_RE), ("aprobado", inf.APROBADO_RE)):
        if patron.search(encabezado):
            return dictamen
    return ""


def _numeros_enteros(texto: str) -> set:
    """Números enteros de un texto, sin ceros a la izquierda y sin puntos de miles."""
    return {int(n) for n in re.findall(r"\d+", MILES_ENTRE_DIGITOS_RE.sub("", texto))}


def _anclas_razon(texto: str) -> list:
    """Principio, mitad y final normalizados de una razón."""
    normal = _normalizado(texto)
    mitad = max(0, len(normal) // 2 - LARGO_ANCLA_RAZON // 2)
    return [normal[:LARGO_ANCLA_RAZON], normal[mitad:mitad + LARGO_ANCLA_RAZON], normal[-LARGO_ANCLA_RAZON:]]


def _verificar_resolucion(ctx, salida, fuente_de, metodo, fila):
    """Dictamen igual al del encabezado de la página citada; número y fecha enteros en ella; razones en el documento."""
    verificado = Verificado({}, metodo)
    archivo, pagina = salida.get("archivo"), salida.get("pagina")
    texto = fuente_de(archivo, pagina)
    dictamen = str(salida.get("dictamen") or "").lower()
    if dictamen:
        motivo = (
            "pagina no encontrada" if texto is None
            else f"la pagina dice {_dictamen_pagina(texto) or 'otro dictamen'}" if _dictamen_pagina(texto) != dictamen else ""
        )
        if ctx.anotar(Grupo.RESOLUCION, "resolucion", dictamen, archivo, pagina, metodo, motivo):
            verificado.valores["resolucion"] = dictamen
            verificado.citar(archivo, pagina)
    numero = re.sub(r"\s", "", str(salida.get("numero") or ""))
    primeros = _numeros_enteros(numero)
    if numero and texto is not None:
        principal = int(re.search(r"\d+", MILES_ENTRE_DIGITOS_RE.sub("", numero)).group()) if primeros else None
        motivo = "" if principal is not None and principal in _numeros_enteros(texto) else "no aparece en la pagina"
        if ctx.anotar(Grupo.RESOLUCION, "resolucion_numero", numero, archivo, pagina, metodo, motivo):
            verificado.valores["resolucion_numero"] = numero
            verificado.citar(archivo, pagina, float(principal))
    fecha = str(salida.get("fecha") or "")
    if fecha and texto is not None:
        compacto = re.sub(r"\s", "", inf._plano(texto))
        variantes = [re.escape(re.sub(r"\s", "", v)) for v in _variantes_fecha(fecha)]
        encontrada = any(re.search(rf"(?<!\d){v}(?!\d)", compacto) for v in variantes)
        if ctx.anotar(Grupo.RESOLUCION, "resolucion_fecha", fecha, archivo, pagina, metodo, "" if encontrada else "no aparece en la pagina"):
            verificado.valores["resolucion_fecha"] = fecha
            verificado.citar(archivo, pagina, *(float(p) for p in fecha.split("-")))
    doc = ctx.documento(archivo)
    documento_normalizado = _normalizado("\n".join(doc.paginas)) if doc else ""
    intro = INTRO_RAZONES_RE.search(documento_normalizado)
    tras_intro = documento_normalizado[intro.end():] if intro else ""
    razones = []
    for razon in _dicts(salida.get("razones")):
        texto_razon = str(razon.get("texto") or "")
        anclas = _anclas_razon(texto_razon)
        motivo = (
            "el documento no anuncia razones" if not intro
            else "" if texto_razon.strip() and all(a in tras_intro for a in anclas) else "texto no aparece tras el anuncio de razones"
        )
        if ctx.anotar(Grupo.RESOLUCION, f"razon.{razon.get('n')}", texto_razon, archivo, razon.get("pagina"), metodo, motivo):
            razones.append(re.sub(r"\s+", " ", texto_razon).strip())
    if razones and verificado.valores.get("resolucion", fila.get("resolucion")) == "rechazado":
        verificado.valores["razones"] = razones
    return verificado if verificado.valores else None


GRUPO_TO_VERIFICADOR = {
    Grupo.FICHA: _verificar_ficha,
    Grupo.INDUCIDO: _verificar_inducido,
    Grupo.IMPACTO: _verificar_impacto,
    Grupo.SATURACION: _verificar_saturacion,
    Grupo.GEH: _verificar_geh,
    Grupo.RESOLUCION: _verificar_resolucion,
}


def _verificar(ctx, grupo, salida, fuente_de, metodo, fila):
    """Corre el verificador del grupo; una respuesta con tipos inesperados se anota como falla."""
    try:
        return GRUPO_TO_VERIFICADOR[grupo](ctx, salida, fuente_de, metodo, fila)
    except (AttributeError, TypeError, ValueError, KeyError) as error:
        ctx.anotar(grupo, "respuesta", "", "", "", metodo, f"respuesta mal formada: {type(error).__name__}")
        return None


def _tiene(valor) -> bool:
    """Si un campo de la fila tiene dato, como en informes.py: cero cuenta, vacío no."""
    return valor is not None and valor != "" and valor != [] and valor != {}


def _falta(fila: dict, grupo: Grupo) -> bool:
    """Si a la fila de un informe le falta el grupo de datos."""
    if grupo == Grupo.RESOLUCION:
        return not fila.get("resolucion") or (fila.get("resolucion") == "rechazado" and not fila.get("razones"))
    return not any(_tiene(fila.get(clave)) for clave in GRUPO_TO_CLAVES[grupo])


def _lineas_que_calzan(texto: str, patron) -> int:
    """Cantidad de líneas del texto donde el patrón calza."""
    return sum(1 for linea in texto.splitlines() if patron.search(linea))


def _puntaje(grupo: Grupo, plano: str, original: str) -> int:
    """Puntaje de una página para un grupo; cero si no sirve."""
    if grupo == Grupo.FICHA:
        return len(SUPERFICIE_PAGINA_RE.findall(plano)) if "edificad" in plano else 0
    if grupo == Grupo.INDUCIDO:
        if not INDUCIDO_PAGINA_RE.search(plano) or not re.search(r"privado|veh", plano):
            return 0
        return _lineas_que_calzan(original, inf.FILA_INDUCIDO_RE)
    if grupo == Grupo.IMPACTO:
        return original.count("%") + 5 * len(inf.TITULO_IMPACTO_RE.findall(plano)) if IMPACTO_PAGINA_RE.search(plano) else 0
    if grupo == Grupo.SATURACION:
        return _lineas_que_calzan(original, inf.FILA_ARCO_RE) if SATURACION_PAGINA_RE.search(plano) else 0
    if grupo == Grupo.GEH:
        return _lineas_que_calzan(original, inf.FILA_NUMERICA_RE) if GEH_PAGINA_RE.search(plano) else 0
    return 0


def _seleccionar_paginas(ctx: Contexto, grupo: Grupo) -> list:
    """Páginas [(documento, n)] que se envían al modelo para un grupo, las de más puntaje primero."""
    con_texto = [d for d in ctx.documentos if d.con_texto]
    if grupo == Grupo.RESOLUCION:
        resoluciones = [d for d in con_texto if d.es_resolucion] or [
            d for d in con_texto if ocr.ORD_ARCHIVO_RE.search(Path(d.nombre).name)
            and RESOLUCION_DOC_RE.search(inf._plano(d.paginas[0] if d.paginas else ""))
        ]
        return [(d, n) for d in resoluciones for n in range(1, min(len(d.paginas), MAX_PAGINAS_RESOLUCION) + 1) if d.paginas[n - 1].strip()]
    candidatos = []
    for doc in con_texto:
        if doc.es_resolucion:
            continue
        limite = len(doc.paginas) if grupo != Grupo.FICHA or doc.es_ficha else inf.PAGINAS_FICHA_EN_INFORME
        for n, pagina in enumerate(doc.paginas[:limite], 1):
            puntaje = _puntaje(grupo, inf._plano(pagina), pagina)
            if puntaje:
                candidatos.append((-puntaje - (PRIORIDAD_FICHA if doc.es_ficha else 0), doc.nombre, n, doc))
    candidatos.sort(key=lambda c: c[:3])
    return [(doc, n) for _, _, n, doc in candidatos[:MAX_PAGINAS_GRUPO]]


def _paginas_tabla_imagen(ctx: Contexto, grupo: Grupo) -> list:
    """Páginas con el título de un cuadro de inducido o impacto cuyo cuerpo no tiene filas en el texto: la tabla es una imagen."""
    titulo_re, fila_re = {
        Grupo.INDUCIDO: (inf.TITULO_INDUCIDO_RE, inf.FILA_INDUCIDO_RE),
        Grupo.IMPACTO: (inf.TITULO_IMPACTO_RE, inf.FILA_IMPACTO_RE),
    }.get(grupo, (None, None))
    if not titulo_re:
        return []
    paginas = []
    for doc in ctx.documentos:
        if not doc.con_texto or doc.es_resolucion or doc.nombre in ctx.con_ocr:
            continue
        for titulo, pagina, cuerpo in inf._tablas(doc.lineas, titulo_re):
            if grupo == Grupo.INDUCIDO and inf.TITULO_OTROS_MODOS_RE.search(titulo):
                continue
            if inf.MITIGADO_RE.search(titulo):
                continue
            if not any(fila_re.search(linea) for linea in cuerpo) and (doc, pagina) not in paginas:
                paginas.append((doc, pagina))
    return paginas[:MAX_PAGINAS_IMAGEN]


def _numeros_salida(salida) -> set:
    """Todos los valores numéricos que aparecen en una salida JSON del modelo."""
    if isinstance(salida, dict):
        return set().union(*(_numeros_salida(v) for v in salida.values())) if salida else set()
    if isinstance(salida, list):
        return set().union(*(_numeros_salida(v) for v in salida)) if salida else set()
    if isinstance(salida, (str, int, float)) and not isinstance(salida, bool):
        return _numeros_texto(str(salida)) | _numeros_enteros(str(salida))
    return set()


def _confirmar_con_imagen(ctx: Contexto, grupo: Grupo, verificado: Verificado) -> bool:
    """Segunda lectura de lo leído en texto de OCR: el modelo lee la imagen de cada página citada y debe dar los mismos números y dictamen."""
    motivo = ""
    for archivo, paginas in verificado.archivo_to_paginas.items():
        doc = ctx.documento(archivo)
        if not doc or doc.nombre not in ctx.con_ocr:
            continue
        salidas = [_pedido_imagen(grupo, doc.nombre, p, imagen) for p in sorted(paginas)
                   if (imagen := renderizar(ctx.carpeta / doc.nombre, p))]
        lecturas = set().union(*(_numeros_salida(s) for s in salidas)) if salidas else set()
        esperados = verificado.archivo_to_numeros[archivo]
        faltan = [v for v in esperados if not any(abs(v - x) < TOLERANCIA_NUMERO for x in lecturas)]
        dictamen = verificado.valores.get("resolucion")
        if not salidas:
            motivo = "sin imagen"
        elif not esperados and not dictamen:
            motivo = "sin valores que comparar"
        elif faltan:
            motivo = f"la imagen no da {faltan[:3]}"
        elif dictamen and dictamen not in {str(s.get("dictamen") or "").lower() for s in salidas}:
            motivo = f"la imagen no da el dictamen {dictamen}"
        paginas_texto = ",".join(str(p) for p in sorted(paginas))
        resumen = {"numeros": esperados, "dictamen": dictamen} if dictamen else {"numeros": esperados}
        if not ctx.anotar(grupo, "segunda_lectura", json.dumps(resumen), doc.nombre, paginas_texto, verificado.metodo, motivo):
            return False
    return True


def _texto_pagina(ctx: Contexto, archivo, pagina):
    """Texto de la página citada, o None si el archivo o la página no existen."""
    doc = ctx.documento(archivo)
    try:
        n = int(pagina)
    except (TypeError, ValueError):
        return None
    if not doc or not 1 <= n <= len(doc.paginas):
        return None
    return doc.paginas[n - 1]


def _extraer_grupo_texto(ctx: Contexto, grupo: Grupo, fila: dict):
    """Pide un grupo al modelo con el texto de las páginas elegidas y verifica la respuesta; lo leído de OCR necesita además la segunda lectura."""
    paginas = _seleccionar_paginas(ctx, grupo)
    if not paginas:
        return None
    salida = _pedido_texto(grupo, paginas)
    if not salida:
        ctx.anotar(grupo, "respuesta", "", "", "", Metodo.MODELO_TEXTO, "respuesta sin JSON")
        return None
    fuente_de = lambda archivo, pagina: _texto_pagina(ctx, archivo, pagina)
    verificado = _verificar(ctx, grupo, salida, fuente_de, Metodo.MODELO_TEXTO, fila)
    if not verificado:
        return None
    if any(ctx.documento(a) and ctx.documento(a).nombre in ctx.con_ocr for a in verificado.archivo_to_paginas):
        verificado.metodo = Metodo.OCR_MODELO
        return verificado if _confirmar_con_imagen(ctx, grupo, verificado) else None
    return verificado


def _extraer_grupo_imagen(ctx: Contexto, grupo: Grupo, fila: dict):
    """Lee con el modelo de imagen las tablas pegadas como imagen; sus números deben estar en la lectura de Tesseract de la misma imagen."""
    for doc, pagina in _paginas_tabla_imagen(ctx, grupo):
        imagen = renderizar(ctx.carpeta / doc.nombre, pagina)
        salida = _pedido_imagen(grupo, doc.nombre, pagina, imagen) if imagen else {}
        if not salida:
            continue
        texto_tesseract = _leer_con_tesseract(imagen)
        fuente_de = lambda archivo, n, texto=texto_tesseract, esperada=pagina: texto if str(n) == str(esperada) else None
        for clave in ("filas", "arcos", "tablas"):
            for item in _dicts(salida.get(clave)):
                item["archivo"], item["pagina"] = doc.nombre, pagina
        verificado = _verificar(ctx, grupo, salida, fuente_de, Metodo.MODELO_IMAGEN, fila)
        if verificado:
            return verificado
    return None


def _fusionar(fila: dict, grupo: Grupo, verificado: Verificado) -> None:
    """Completa la fila con los valores verificados de un grupo, sin pisar los que ya tenía, y anota la fuente."""
    for clave, valor in verificado.valores.items():
        if not _tiene(fila.get(clave)):
            fila[clave] = valor
    if grupo == Grupo.IMPACTO and fila.get("impacto"):
        maximo = max(fila["impacto"], key=lambda f: f["impacto_pct"])
        fila.update(impacto_max_pct=maximo["impacto_pct"], impacto_max_periodo=maximo["periodo"], impacto_max_corte=maximo["corte"])
    if grupo == Grupo.SATURACION and fila.get("saturacion"):
        fila["arcos_no_cumplen"] = len(fila["saturacion"])
    notas = [
        f"{archivo} p. {', '.join(str(p) for p in sorted(paginas))} ({verificado.metodo.value})"
        for archivo, paginas in verificado.archivo_to_paginas.items()
    ]
    fila["fuente"] = "; ".join(p for p in [fila.get("fuente", ""), *notas] if p)


def _estado(fila: dict) -> str:
    """Estado con la regla de informes.py: superficie o usos, flujo inducido e impacto."""
    encontrados = [
        _tiene(fila.get("superficie_m2")) or _tiene(fila.get("usos")),
        any(_tiene(fila.get(c)) for c in COLUMNAS_FLUJO),
        _tiene(fila.get("impacto")),
    ]
    return "completo" if all(encontrados) else "parcial" if any(encontrados) else "sin_datos"


def distancia_km(lon: float, lat: float, origen: tuple) -> float:
    """Distancia de gran círculo entre dos puntos.

    Args:
        lon: longitud del punto.
        lat: latitud del punto.
        origen: (lon, lat) del punto de referencia.

    Returns:
        La distancia en kilómetros.
    """
    lon0, lat0 = origen
    dlat, dlon = math.radians(lat - lat0), math.radians(lon - lon0)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat0)) * math.cos(math.radians(lat)) * math.sin(dlon / 2) ** 2
    return 2 * RADIO_TIERRA_KM * math.asin(math.sqrt(a))


def procesar_informe(zona: str, nombre: str, catalogo: dict) -> dict:
    """Completa un informe incompleto con el modelo, verificando cada valor contra la fuente.

    Args:
        zona: nombre de la zona.
        nombre: carpeta del informe.
        catalogo: fila del catálogo de la carpeta.

    Returns:
        Diccionario con la fila fusionada (`fila`), el resumen de cambios (`cambio`), las verificaciones
        y los grupos nuevos con sus valores verificados (`grupos`).
    """
    carpeta = inf.DOCS / zona / nombre
    originales = [inf.extraer_documento(carpeta, p) for p in ocr.pdfs_de_carpeta(carpeta)]
    antes = inf.leer_informe(carpeta, originales)
    documentos, con_ocr = ocr.documentos_de_carpeta(zona, carpeta, originales)
    estado_ocr = inf.leer_informe(carpeta, documentos)["estado"] if con_ocr else antes["estado"]
    ctx = Contexto(zona, carpeta, documentos, con_ocr)
    fila = {**antes, "impacto": list(antes["impacto"]), "saturacion": list(antes["saturacion"]), "geh": list(antes["geh"])}
    grupo_to_verificado = {}
    for grupo in Grupo:
        if not _falta(fila, grupo):
            continue
        verificado = _extraer_grupo_texto(ctx, grupo, fila) or _extraer_grupo_imagen(ctx, grupo, fila)
        if verificado:
            _fusionar(fila, grupo, verificado)
            grupo_to_verificado[grupo] = verificado
    fila["estado"] = _estado(fila)
    lon, lat = catalogo.get("lon"), catalogo.get("lat")
    referencia = ZONES[ZONA_REFERENCIA]["center"]
    distancia = round(distancia_km(float(lon), float(lat), referencia), 2) if lon and lat else None
    cambio = {
        "informe": nombre, "nombre": catalogo.get("nombre", ""), "tipo": catalogo.get("tipo", ""), "lon": lon, "lat": lat,
        "distancia_referencia_km": distancia, "estado_antes": antes["estado"], "estado_ocr": estado_ocr,
        "estado_despues": fila["estado"], "metodos": ",".join(sorted({v.metodo.value for v in grupo_to_verificado.values()})),
        "grupos_nuevos": ",".join(g.value for g in grupo_to_verificado),
    }
    return {"fila": fila, "cambio": cambio, "verificaciones": ctx.verificaciones, "grupos": grupo_to_verificado}


def _filas_nuevas(nombre: str, resultado: dict, catalogo: dict) -> dict:
    """Filas de los cinco CSV con solo lo que agregó el modo asistido, cada una con su método."""
    grupos = resultado["grupos"]
    fila = resultado["fila"]
    metodo = ",".join(sorted({v.metodo.value for v in grupos.values()}))
    tablas = ocr.separar_filas(nombre, {**fila, "impacto": [], "razones": [], "saturacion": [], "geh": []}, catalogo, metodo)
    for grupo, tabla, clave in (
        (Grupo.IMPACTO, "impacto", "impacto"), (Grupo.SATURACION, "saturacion", "saturacion"),
        (Grupo.GEH, "modelo_vs_observado", "geh"), (Grupo.RESOLUCION, "razones", "razones"),
    ):
        if grupo not in grupos or clave not in grupos[grupo].valores:
            continue
        solo_grupo = {"informe": nombre, clave: grupos[grupo].valores[clave], "resolucion_numero": fila.get("resolucion_numero", "")}
        tablas[tabla] = ocr.separar_filas(nombre, solo_grupo, {}, grupos[grupo].metodo.value)[tabla]
    return tablas


def _resumir(zona: str, cambios: list, verificaciones: list) -> None:
    """Imprime los cambios de estado por método, las verificaciones por resultado y los informes con datos nuevos cerca de la zona de referencia."""
    movimientos = Counter((c["estado_antes"], c["estado_despues"], c["metodos"] or "-") for c in cambios)
    print(f"{zona}: {len(cambios)} informes incompletos")
    for (antes, despues, metodos), n in sorted(movimientos.items()):
        print(f"  {antes} a {despues} [{metodos}]: {n}")
    for (metodo, resultado), n in sorted(Counter((v["metodo"], v["resultado"]) for v in verificaciones).items()):
        print(f"  verificacion {metodo} {resultado}: {n}")
    for radio in RADIOS_REFERENCIA_KM:
        cerca = [c for c in cambios if c["distancia_referencia_km"] is not None and c["distancia_referencia_km"] <= radio and c["grupos_nuevos"]]
        print(f"  con datos nuevos a menos de {radio} km de {ZONA_REFERENCIA}: {len(cerca)}")


def _procesar_o_omitir(zona: str, nombre: str, catalogo: dict):
    """Resultado de `procesar_informe`, o None si alguna respuesta falta en caché y no hay clave."""
    try:
        return procesar_informe(zona, nombre, catalogo)
    except SinClave:
        return None


def procesar_zona(zona: str) -> list:
    """Procesa los informes incompletos de una zona y escribe los CSV asistidos.

    Escribe en data/imiv/asistido/: modelo_<tabla>_<zona>.csv (informes con datos nuevos y solo las filas nuevas),
    verificacion_<zona>.csv (cada valor revisado, con su resultado) y cambios_<zona>.csv (estado antes y después).
    Sin clave del modelo usa solo el caché; si a algún informe le falta una respuesta, lo nombra y no reescribe
    los CSV de la zona.

    Args:
        zona: nombre de la zona.

    Returns:
        Las filas de cambios_<zona>.csv, o vacío si no se escribieron.
    """
    carpeta_to_catalogo = inf._catalogo(zona)
    nombres = ocr.informes_incompletos(zona)
    with cf.ThreadPoolExecutor(INFORMES_PARALELOS) as pool:
        resultados = list(pool.map(lambda n: _procesar_o_omitir(zona, n, carpeta_to_catalogo.get(n, {})), nombres))
    omitidos = [n for n, r in zip(nombres, resultados) if r is None]
    if omitidos:
        print(f"{zona}: sin {VARIABLE_CLAVE} y sin respuesta en caché para {len(omitidos)} informes; no se reescriben sus CSV:")
        for nombre in omitidos:
            print(f"  {nombre}")
        return []
    tabla_to_filas = defaultdict(list)
    verificaciones, cambios = [], []
    for nombre, resultado in zip(nombres, resultados):
        verificaciones += resultado["verificaciones"]
        cambios.append(resultado["cambio"])
        if resultado["grupos"]:
            for tabla, filas in _filas_nuevas(nombre, resultado, carpeta_to_catalogo.get(nombre, {})).items():
                tabla_to_filas[tabla] += filas
    ocr.escribir_tablas("modelo", zona, tabla_to_filas)
    for nombre_csv, columnas, filas in (
        (f"verificacion_{zona}.csv", COLUMNAS_VERIFICACION, verificaciones),
        (f"cambios_{zona}.csv", COLUMNAS_CAMBIOS, cambios),
    ):
        with open(ocr.ASISTIDO / nombre_csv, "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=columnas)
            writer.writeheader()
            writer.writerows({c: inf._texto(f.get(c)) for c in columnas} for f in filas)
    _resumir(zona, cambios, verificaciones)
    return cambios


def main(zonas: list) -> None:
    """Procesa las zonas pedidas, o todas las de `ZONES`; omite las que no tienen documentos o informes_<zona>.csv.

    Args:
        zonas: nombres de zona de la línea de comandos.

    Returns:
        Nada.
    """
    for zona in ocr.zonas_a_procesar(zonas):
        procesar_zona(zona)


if __name__ == "__main__":
    main(sys.argv[1:])
