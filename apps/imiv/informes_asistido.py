import base64
import concurrent.futures as cf
import csv
import functools
import json
import math
import os
import re
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from enum import Enum
from pathlib import Path

import informes as inf
import modelo_lenguaje as ml
import ocr
import ubicar
from fetch import ZONES

# Si el razonamiento agota los tokens sin responder, se pide una vez más con este esfuerzo.
ESFUERZO_REINTENTO = "low"
INFORMES_PARALELOS = 6

MAX_PAGINAS_GRUPO = 5
MAX_PAGINAS_RESOLUCION = 12
MAX_PAGINAS_MEDIDAS = 15
# Algunas resoluciones firmadas traen la capa de texto con letras cambiadas («Miraíores», «semahoriJado»): la
# descripción se acepta si casi todas sus palabras aparecen en orden, cada una parecida a la impresa.
MINIMO_PALABRAS_EN_ORDEN = 0.85
PARECIDO_MINIMO_PALABRA = 0.75
# Los nombres propios y los números de una descripción aproximada deben estar impresos, con poco margen para la letra cambiada.
PARECIDO_MINIMO_NOMBRE = 0.8
LARGO_MINIMO_NOMBRE = 3
LARGO_MINIMO_PALABRA = 4
DISTANCIA_MAXIMA_PALABRAS = 40
MAX_CARACTERES_PAGINA = 9000
MAX_PAGINAS_IMAGEN = 3
# Páginas por grupo faltante que se mandan al motor de OCR, sin contar la siguiente cuando el cuadro sigue en ella.
MAX_PAGINAS_OCR_GRUPO = 2
# Las páginas de la ficha SEIM van antes que las del informe al elegir qué enviar.
PRIORIDAD_FICHA = 100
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

    OCR = ocr.METODO_OCR
    MODELO_TEXTO = "modelo_texto"
    MODELO_IMAGEN = "modelo_imagen"
    OCR_MODELO = "ocr+modelo"
    OCR_MISTRAL_MODELO = "ocr_mistral+modelo"
    OCR_VISION_MODELO = "ocr_vision+modelo"
    REOCR = ocr.METODO_REOCR
    REOCR_MODELO = "reocr+modelo"


# Con páginas de varios motores en una cita, el método es el primero de esta lista que aparece.
METODOS_OCR_POR_PRIORIDAD = (Metodo.OCR_MISTRAL_MODELO, Metodo.OCR_VISION_MODELO, Metodo.OCR_MODELO, Metodo.REOCR_MODELO)
MOTOR_TO_METODO = {
    ocr.Motor.TESSERACT: Metodo.OCR_MODELO, ocr.Motor.MISTRAL: Metodo.OCR_MISTRAL_MODELO, ocr.Motor.VISION: Metodo.OCR_VISION_MODELO,
}


class SegundoLector(str, Enum):
    """Quién confirma lo leído en texto de OCR: el modelo sobre la imagen de la página u otro motor de OCR."""

    IMAGEN = "imagen"
    TESSERACT = "tesseract"
    VISION = "vision"
    MISTRAL = "mistral"


SEGUNDO_LECTOR = SegundoLector(os.environ.get(
    "IMIV_SEGUNDA_LECTURA", (SegundoLector.IMAGEN if ocr.MOTOR == ocr.Motor.TESSERACT else SegundoLector.TESSERACT).value,
))


class Grupo(str, Enum):
    """Grupos de datos que se piden al modelo, uno por pedido."""

    FICHA = "ficha"
    INDUCIDO = "inducido"
    IMPACTO = "impacto"
    SATURACION = "saturacion"
    GEH = "geh"
    RESOLUCION = "resolucion"
    MEDIDAS = "medidas"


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
    Grupo.MEDIDAS: ["medidas"],
}
TIPOS_MEDIDA = ("semaforo", "demarcacion", "senalizacion", "paradero", "pista", "cruce_peatonal", "ensanche", "seguridad_vial", "otro")
COLUMNAS_MEDIDAS = [
    "informe", "resolucion_numero", "n", "escenario", "tipo", "descripcion", "ubicacion", "codigo_paradero", "etapa", "plazo",
    "lon", "lat", "ubicacion_metodo", "verificacion", "archivo", "pagina", "metodo",
]
DECIMALES_COORDENADA = 6
RUTAS_PARADEROS = (inf.ROOT / "apps/front/public/data/stops.json", *sorted((inf.ROOT / "apps/front/public/data/areas").glob("*/stops.json")))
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
GRUPO_TO_TITULO = {
    Grupo.INDUCIDO: inf.TITULO_INDUCIDO_RE, Grupo.IMPACTO: inf.TITULO_IMPACTO_RE,
    Grupo.SATURACION: inf.TITULO_SATURACION_RE, Grupo.GEH: inf.TITULO_GEH_RE,
}
RESOLUCION_DOC_RE = re.compile(r"aprueb|rechaz|desist")
MEDIDAS_ARCHIVO_RE = re.compile(r"medidas|minuta_?mm|(^|[^a-z])mm([^a-z]|$)", re.I)
PLANO_ARCHIVO_RE = re.compile(r"plano|lamina", re.I)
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
    Grupo.MEDIDAS: """Extrae las medidas de mitigación que el titular queda obligado a ejecutar según la resolución que aprueba el informe o la minuta de medidas: obligatorias y adicionales, una fila por medida numerada.
No incluyas condiciones generales, normas de diseño ni trámites. descripcion es el texto de la medida copiado tal como está impreso, sin resumir.
tipo es uno de: semaforo, demarcacion, senalizacion, paradero, pista, cruce_peatonal, ensanche, seguridad_vial, otro.
n es el número o código de la medida tal como está impreso (por ejemplo «3» o «A.3»). Si la resolución lista medidas para alternativas o escenarios distintos, escenario es el nombre de la alternativa; si no, null.
ubicacion es la calle, el cruce o el tramo tal como está impreso; codigo_paradero es el código del paradero si lo trae (por ejemplo PA159), o null. etapa y plazo van como están impresos, o null.
JSON: {"medidas": [{"n": "1", "escenario": null, "tipo": "paradero", "descripcion": "...", "ubicacion": "Av. X con Calle Y", "codigo_paradero": "PA159", "etapa": "Etapa 1", "plazo": null, "archivo": "...", "pagina": 3}]}""",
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
    # Documentos con el texto de Tesseract, para la segunda lectura cuando otro motor leyó alguna página.
    documentos_tesseract: list = field(default_factory=list)
    pagina_to_motor: dict = field(default_factory=dict)
    # Pares (nombre, página) con capa de texto corrupta, releídos con Tesseract.
    paginas_releidas: set = field(default_factory=set)

    def documento(self, archivo):
        """Documento por su nombre relativo o por su nombre de archivo, o None."""
        for doc in self.documentos:
            if doc.nombre == archivo or Path(doc.nombre).name == Path(str(archivo)).name:
                return doc
        return None

    def motor(self, nombre, pagina):
        """Motor que leyó una página de un documento con OCR: Tesseract salvo que otro la haya reemplazado."""
        try:
            return self.pagina_to_motor.get((nombre, int(pagina)), ocr.Motor.TESSERACT)
        except (TypeError, ValueError):
            return ocr.Motor.TESSERACT

    def releida(self, nombre, pagina):
        """Si la página tenía la capa de texto corrupta y se releyó con Tesseract."""
        try:
            return (nombre, int(pagina)) in self.paginas_releidas
        except (TypeError, ValueError):
            return False

    def es_ocr(self, nombre, pagina):
        """Si el texto de la página viene de un motor de OCR: el PDF es un escaneo o la página se releyó."""
        return nombre in self.con_ocr or self.releida(nombre, pagina)

    def metodo_ocr(self, nombre, pagina):
        """Método de un valor leído en una página de OCR: `reocr+modelo` si se releyó y ningún otro motor la reemplazó."""
        motor = self.motor(nombre, pagina)
        if self.releida(nombre, pagina) and motor == ocr.Motor.TESSERACT:
            return Metodo.REOCR_MODELO
        return MOTOR_TO_METODO[motor]

    def anotar(self, grupo, campo, valor, archivo, pagina, metodo, motivo=""):
        """Registra el resultado de verificar un valor y devuelve si pasó (motivo vacío)."""
        doc = self.documento(archivo) if archivo else None
        if metodo == Metodo.MODELO_TEXTO and doc and self.es_ocr(doc.nombre, pagina):
            metodo = self.metodo_ocr(doc.nombre, pagina)
        self.verificaciones.append({
            "informe": self.carpeta.name, "grupo": grupo.value, "campo": campo,
            "valor": str(valor)[:LARGO_VALOR_REGISTRO], "archivo": archivo, "pagina": pagina, "metodo": metodo.value,
            "resultado": (Resultado.FALLA if motivo else Resultado.OK).value, "motivo": motivo,
        })
        return not motivo


def _pedir(prompt: str, contenido: list) -> str:
    """Salida del modelo; si viene vacía, la de un segundo pedido con menos razonamiento."""
    return ml.llamar_modelo(prompt, contenido) or ml.llamar_modelo(prompt, contenido, ESFUERZO_REINTENTO)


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


@functools.cache
def _paraderos() -> dict:
    """Código de cada paradero de los stops.json del front a su (lon, lat)."""
    codigo_to_punto = {}
    for ruta in RUTAS_PARADEROS:
        if ruta.exists():
            for parada in json.loads(ruta.read_text(encoding="utf-8"))["stops"]:
                if parada.get("code"):
                    codigo_to_punto[parada["code"].upper()] = (parada["lon"], parada["lat"])
    return codigo_to_punto


def _palabras_en_orden(descripcion: str, normal: str) -> float:
    """Parte de las palabras largas de la descripción que aparecen en la página en el mismo orden, cada una parecida a la impresa y cerca de la anterior."""
    buscadas = [w for w in _normalizado(descripcion).split() if len(w) >= LARGO_MINIMO_PALABRA]
    impresas = normal.split()
    if not buscadas:
        return 0.0
    parecida = lambda a, b: SequenceMatcher(None, a, b).ratio() >= PARECIDO_MINIMO_PALABRA
    mejor = 0
    # Cada aparición de la primera palabra es un inicio posible: frases como «Se construirán» se repiten en la página.
    for inicio in (i for i, impresa in enumerate(impresas) if parecida(buscadas[0], impresa)):
        encontradas, desde = 1, inicio + 1
        for palabra in buscadas[1:]:
            for i in range(desde, min(len(impresas), desde + DISTANCIA_MAXIMA_PALABRAS)):
                if parecida(palabra, impresas[i]):
                    encontradas, desde = encontradas + 1, i + 1
                    break
        mejor = max(mejor, encontradas)
    return mejor / len(buscadas)


def _nombres_y_numeros_impresos(descripcion: str, normal: str) -> bool:
    """Si cada nombre propio y cada número de la descripción está en la página: los números exactos, los nombres parecidos."""
    impresas = set(normal.split())
    for palabra in re.findall(r"\w+", descripcion):
        if palabra.isdigit():
            if palabra not in impresas:
                return False
        elif palabra[0].isupper() and len(palabra) >= LARGO_MINIMO_NOMBRE:
            nombre = _normalizado(palabra)
            if nombre not in impresas and not any(SequenceMatcher(None, nombre, w).ratio() >= PARECIDO_MINIMO_NOMBRE for w in impresas):
                return False
    return True


def _verificacion_medida(medida, texto, siguiente):
    """Cómo pasa una medida (`exacta` o `aproximada`) o por qué no: texto de la página, tipo conocido y código de paradero impreso.

    Returns:
        Tupla (verificacion, motivo); motivo vacío si pasa.
    """
    if texto is None:
        return "", "pagina no encontrada"
    descripcion = str(medida.get("descripcion") or "")
    codigo = re.sub(r"\s", "", str(medida.get("codigo_paradero") or "")).upper()
    normal = _normalizado(texto + "\n" + (siguiente or ""))
    if medida.get("tipo") not in TIPOS_MEDIDA:
        return "", f"tipo desconocido: {medida.get('tipo')}"
    if not descripcion.strip():
        return "", "sin descripcion"
    if all(a in normal for a in _anclas_razon(descripcion)):
        verificacion = "exacta"
    elif _palabras_en_orden(descripcion, normal) >= MINIMO_PALABRAS_EN_ORDEN and _nombres_y_numeros_impresos(descripcion, normal):
        verificacion = "aproximada"
    else:
        return "", "texto no aparece en la pagina"
    if codigo and codigo.lower() not in normal.replace(" ", ""):
        return "", "paradero no aparece en la pagina"
    return verificacion, ""


def _citar_medida(verificado: Verificado, medida: dict) -> None:
    """Cita la página de una medida con los números de su código, que la segunda lectura de esa página debe reproducir."""
    verificado.citar(medida["archivo"], medida["pagina"], *(float(d) for d in re.findall(r"\d+", medida["n"])))


def _verificar_medidas(ctx, salida, fuente_de, metodo, fila):
    """Medidas de la resolución aprobatoria cuyo texto, tipo y código de paradero se comprueban en la página citada (o la siguiente)."""
    verificado = Verificado({}, metodo)
    medidas = []
    # La resolución y la minuta de medidas suelen repetir las mismas medidas.
    vistas = set()
    for medida in _dicts(salida.get("medidas")):
        archivo, pagina = medida.get("archivo"), medida.get("pagina")
        siguiente = fuente_de(archivo, int(pagina) + 1) if str(pagina).isdigit() else None
        verificacion, motivo = _verificacion_medida(medida, fuente_de(archivo, pagina), siguiente)
        if not ctx.anotar(Grupo.MEDIDAS, f"medida.{medida.get('n')}", medida.get("descripcion"), archivo, pagina, metodo, motivo):
            continue
        clave = _normalizado(str(medida["descripcion"]))
        if clave in vistas:
            continue
        vistas.add(clave)
        medidas.append({
            "n": str(medida.get("n") or ""), "escenario": medida.get("escenario") or "", "tipo": medida["tipo"], "descripcion": re.sub(r"\s+", " ", str(medida["descripcion"])).strip(),
            "ubicacion": medida.get("ubicacion") or "", "codigo_paradero": re.sub(r"\s", "", str(medida.get("codigo_paradero") or "")).upper(),
            "etapa": medida.get("etapa") or "", "plazo": medida.get("plazo") or "", "verificacion": verificacion,
            "archivo": archivo, "pagina": pagina,
        })
        _citar_medida(verificado, medidas[-1])
    if medidas:
        verificado.valores["medidas"] = medidas
    return verificado if verificado.valores else None


GRUPO_TO_VERIFICADOR = {
    Grupo.FICHA: _verificar_ficha,
    Grupo.INDUCIDO: _verificar_inducido,
    Grupo.IMPACTO: _verificar_impacto,
    Grupo.SATURACION: _verificar_saturacion,
    Grupo.GEH: _verificar_geh,
    Grupo.RESOLUCION: _verificar_resolucion,
    Grupo.MEDIDAS: _verificar_medidas,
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
    if grupo == Grupo.MEDIDAS:
        return fila.get("resolucion") == "aprobado" and not fila.get("medidas")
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
    if grupo == Grupo.MEDIDAS:
        documentos = [
            d for d in con_texto
            if (d.es_resolucion and (inf.APROBADO_RE.search(Path(d.nombre).name) or _dictamen_pagina(d.paginas[0] if d.paginas else "") == "aprobado"))
            or (MEDIDAS_ARCHIVO_RE.search(Path(d.nombre).name) and not PLANO_ARCHIVO_RE.search(Path(d.nombre).name))
        ]
        return [(d, n) for d in documentos for n in range(1, min(len(d.paginas), MAX_PAGINAS_MEDIDAS) + 1) if d.paginas[n - 1].strip()]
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


def _faltantes(esperados: list, lecturas: set) -> list:
    """Números esperados que no están entre los leídos."""
    return [v for v in esperados if not any(abs(v - x) < TOLERANCIA_NUMERO for x in lecturas)]


@functools.cache
def _salida_imagen(grupo: Grupo, pdf: Path, nombre: str, pagina: int):
    """Lectura del grupo por el modelo sobre la imagen de una página, o None si no se pudo renderizar.

    Se guarda en memoria porque la segunda lectura de medidas pide la misma página una vez por medida.
    """
    imagen = ocr.renderizar(pdf, pagina)
    return _pedido_imagen(grupo, nombre, pagina, imagen) if imagen else None


def _motivo_imagen(ctx: Contexto, grupo: Grupo, doc, paginas: set, esperados: list, dictamen) -> str:
    """Motivo por el que el modelo, leyendo la imagen de las páginas, no da los mismos números y dictamen; o vacío."""
    salidas = [s for p in sorted(paginas) if (s := _salida_imagen(grupo, ctx.carpeta / doc.nombre, doc.nombre, p)) is not None]
    lecturas = set().union(*(_numeros_salida(s) for s in salidas)) if salidas else set()
    faltan = _faltantes(esperados, lecturas)
    if not salidas:
        return "sin imagen"
    if not esperados and not dictamen:
        return "sin valores que comparar"
    if faltan:
        return f"la imagen no da {faltan[:3]}"
    if dictamen and dictamen not in {str(s.get("dictamen") or "").lower() for s in salidas}:
        return f"la imagen no da el dictamen {dictamen}"
    return ""


def _texto_segundo_lector(ctx: Contexto, doc, pagina: int, lector: SegundoLector) -> str:
    """Texto de una página escaneada según un motor de OCR, con la forma del texto de pdftotext."""
    if lector == SegundoLector.TESSERACT:
        tesseract = next((d for d in ctx.documentos_tesseract if d.nombre == doc.nombre), None)
        return tesseract.paginas[pagina - 1] if tesseract and pagina <= len(tesseract.paginas) else ""
    return ocr.texto_de_markdown(ocr.leer_pagina(ocr.Motor(lector.value), ctx.carpeta / doc.nombre, pagina).texto)


def _motivo_texto(ctx: Contexto, doc, paginas: set, esperados: list, dictamen, lector: SegundoLector) -> str:
    """Motivo por el que el texto de otro motor de OCR no contiene los mismos números o no da el mismo dictamen; o vacío."""
    textos = [t for p in sorted(paginas) if (t := _texto_segundo_lector(ctx, doc, p, lector)).strip()]
    lecturas = set().union(*(_numeros_texto(t) | _numeros_enteros(t) for t in textos)) if textos else set()
    faltan = _faltantes(esperados, lecturas)
    if not textos:
        return f"sin lectura de {lector.value}"
    if not esperados and not dictamen:
        return "sin valores que comparar"
    if faltan:
        return f"{lector.value} no da {faltan[:3]}"
    if dictamen and dictamen not in {_dictamen_pagina(t) for t in textos}:
        return f"{lector.value} no da el dictamen {dictamen}"
    return ""


def _segunda_lectura(ctx: Contexto, grupo: Grupo, verificado: Verificado, campo: str = "segunda_lectura") -> bool:
    """Confirma lo leído en texto de OCR con un segundo lector, que debe dar los mismos números y dictamen en cada página citada.

    El segundo lector es `SEGUNDO_LECTOR`, salvo en las páginas que ese mismo motor leyó: ahí lee el modelo sobre la imagen.
    El resultado queda anotado con el campo dado.
    """
    for archivo, paginas in verificado.archivo_to_paginas.items():
        doc = ctx.documento(archivo)
        if not doc or not any(ctx.es_ocr(doc.nombre, p) for p in paginas):
            continue
        esperados = verificado.archivo_to_numeros[archivo]
        dictamen = verificado.valores.get("resolucion")
        motores = {ctx.motor(doc.nombre, p).value for p in paginas}
        lector = SegundoLector.IMAGEN if SEGUNDO_LECTOR.value in motores else SEGUNDO_LECTOR
        motivo = (
            _motivo_imagen(ctx, grupo, doc, paginas, esperados, dictamen) if lector == SegundoLector.IMAGEN
            else _motivo_texto(ctx, doc, paginas, esperados, dictamen, lector)
        )
        paginas_texto = ",".join(str(p) for p in sorted(paginas))
        resumen = {"numeros": esperados, "dictamen": dictamen} if dictamen else {"numeros": esperados}
        if not ctx.anotar(grupo, campo, json.dumps(resumen), doc.nombre, paginas_texto, verificado.metodo, motivo):
            return False
    return True


def _metodo_ocr(ctx: Contexto, verificado: Verificado):
    """Método de los valores citados en páginas de OCR, el primero de `METODOS_OCR_POR_PRIORIDAD`; None si ninguna página citada es de OCR."""
    metodos = {
        ctx.metodo_ocr(doc.nombre, p) for archivo, paginas in verificado.archivo_to_paginas.items()
        if (doc := ctx.documento(archivo)) for p in paginas if ctx.es_ocr(doc.nombre, p)
    }
    return min(metodos, key=METODOS_OCR_POR_PRIORIDAD.index) if metodos else None


def _segunda_lectura_medidas(ctx: Contexto, verificado: Verificado):
    """Segunda lectura de cada medida en su propia página: la que el segundo lector no confirma queda fuera y las demás siguen.

    Las medidas no dependen unas de otras, así que un número que el segundo lector no ve no descarta el grupo entero.
    """
    confirmado = Verificado({}, Metodo.MODELO_TEXTO)
    medidas = []
    for medida in verificado.valores["medidas"]:
        sola = Verificado({}, Metodo.MODELO_TEXTO)
        _citar_medida(sola, medida)
        sola.metodo = _metodo_ocr(ctx, sola) or Metodo.MODELO_TEXTO
        if _segunda_lectura(ctx, Grupo.MEDIDAS, sola, f"segunda_lectura.medida.{medida['n']}"):
            medidas.append(medida)
            _citar_medida(confirmado, medida)
    if not medidas:
        return None
    confirmado.valores["medidas"] = medidas
    confirmado.metodo = _metodo_ocr(ctx, confirmado) or Metodo.MODELO_TEXTO
    return confirmado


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
    """Pide un grupo al modelo con el texto de las páginas elegidas y verifica la respuesta; lo leído de OCR necesita además la segunda lectura, medida por medida en las medidas."""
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
    metodo = _metodo_ocr(ctx, verificado)
    if not metodo:
        return verificado
    if grupo == Grupo.MEDIDAS:
        return _segunda_lectura_medidas(ctx, verificado)
    verificado.metodo = metodo
    return verificado if _segunda_lectura(ctx, grupo, verificado) else None


def _extraer_grupo_imagen(ctx: Contexto, grupo: Grupo, fila: dict):
    """Lee con el modelo de imagen las tablas pegadas como imagen; sus números deben estar en la lectura de Tesseract de la misma imagen."""
    for doc, pagina in _paginas_tabla_imagen(ctx, grupo):
        imagen = ocr.renderizar(ctx.carpeta / doc.nombre, pagina)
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


def _cuadro_sigue(doc, n: int, grupo: Grupo) -> bool:
    """Si el título del cuadro del grupo está en la mitad inferior de la página, de modo que el cuadro puede seguir en la siguiente."""
    titulo = GRUPO_TO_TITULO.get(grupo)
    lineas = [inf._plano(linea) for linea in doc.paginas[n - 1].splitlines() if linea.strip()]
    return bool(titulo) and n < len(doc.paginas) and any(titulo.search(linea) for linea in lineas[len(lineas) // 2:])


def _candidatas_ocr(ctx: Contexto, grupo: Grupo) -> list:
    """Páginas escaneadas [(documento, n)] de un grupo, las de más puntaje en el texto de Tesseract primero.

    Si Tesseract no leyó ninguna página de ficha que hable de superficie edificada, la primera página de cada ficha escaneada.
    """
    paginas = [(d, n) for d, n in _seleccionar_paginas(ctx, grupo) if ctx.es_ocr(d.nombre, n)]
    if grupo == Grupo.FICHA and not paginas:
        paginas = [(d, 1) for d in ctx.documentos if d.es_ficha and d.nombre in ctx.con_ocr and d.paginas]
    return paginas[:MAX_PAGINAS_OCR_GRUPO]


def _paginas_para_ocr(ctx: Contexto, fila: dict, grupos: tuple) -> list:
    """Páginas escaneadas [(documento, n)] que se mandan al motor de OCR, elegidas con el texto de Tesseract.

    Por rondas, la mejor página de cada grupo que falta (`_candidatas_ocr`), más la siguiente si el cuadro sigue
    en ella; hasta `MAX_PAGINAS_OCR_GRUPO` por grupo y `ocr.MAX_PAGINAS_OCR` por informe.
    """
    grupo_to_paginas = {grupo: _candidatas_ocr(ctx, grupo) for grupo in grupos if _falta(fila, grupo)}
    elegidas = []
    for ronda in range(MAX_PAGINAS_OCR_GRUPO):
        for grupo, paginas in grupo_to_paginas.items():
            if ronda >= len(paginas):
                continue
            doc, n = paginas[ronda]
            for par in [(doc.nombre, n)] + ([(doc.nombre, n + 1)] if _cuadro_sigue(doc, n, grupo) else []):
                if par not in elegidas:
                    elegidas.append(par)
    return elegidas[:ocr.MAX_PAGINAS_OCR]


def _leer_con_motor(ctx: Contexto, fila: dict, grupos: tuple) -> ocr.Costo:
    """Reemplaza en el contexto el texto de Tesseract de las páginas elegidas por la lectura del motor configurado e imprime su costo."""
    paginas = _paginas_para_ocr(ctx, fila, grupos)
    ctx.documentos, ctx.pagina_to_motor, costo = ocr.leer_paginas_con_motor(ctx.carpeta, ctx.documentos, paginas, ocr.MOTOR)
    costo.paginas_escaneadas = sum(len(d.paginas) for d in ctx.documentos if d.nombre in ctx.con_ocr)
    print(f"  {ctx.carpeta.name}: {ocr.MOTOR.value}, {costo.resumen()}")
    return costo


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


def procesar_informe(zona: str, nombre: str, catalogo: dict, grupos: tuple = tuple(Grupo)) -> dict:
    """Completa un informe con el modelo, verificando cada valor contra la fuente.

    Args:
        zona: nombre de la zona.
        nombre: carpeta del informe.
        catalogo: fila del catálogo de la carpeta.
        grupos: grupos de datos que se buscan; por defecto, todos los que le faltan.

    Returns:
        Diccionario con la fila fusionada (`fila`), el resumen de cambios (`cambio`), las verificaciones,
        los grupos nuevos con sus valores verificados (`grupos`) y el costo del motor de OCR (`costo`).
    """
    carpeta = inf.DOCS / zona / nombre
    originales = [inf.extraer_documento(carpeta, p) for p in ocr.pdfs_de_carpeta(carpeta)]
    antes = inf.leer_informe(carpeta, originales)
    documentos, con_ocr, releidas = ocr.documentos_de_carpeta(zona, carpeta, originales)
    ctx = Contexto(zona, carpeta, documentos, con_ocr, documentos_tesseract=documentos, paginas_releidas=releidas)
    fila = {**antes, "impacto": list(antes["impacto"]), "saturacion": list(antes["saturacion"]), "geh": list(antes["geh"])}
    costo = _leer_con_motor(ctx, fila, grupos) if (con_ocr or releidas) and ocr.MOTOR != ocr.Motor.TESSERACT else ocr.Costo()
    estado_ocr = inf.leer_informe(carpeta, ctx.documentos)["estado"] if con_ocr or releidas else antes["estado"]
    grupo_to_verificado = {}
    for grupo in grupos:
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
        "estado_despues": fila["estado"],
        "metodos": ",".join(sorted({v.metodo.value for g, v in grupo_to_verificado.items() if g != Grupo.MEDIDAS})),
        "grupos_nuevos": ",".join(g.value for g in grupo_to_verificado if g != Grupo.MEDIDAS),
    }
    return {"fila": fila, "cambio": cambio, "verificaciones": ctx.verificaciones, "grupos": grupo_to_verificado, "costo": costo}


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


def informes_aprobados(zona: str) -> list[str]:
    """Carpetas de la zona con resolución `aprobado` en informes_<zona>.csv, a las que se les buscan las medidas comprometidas.

    Args:
        zona: nombre de la zona.

    Returns:
        Nombres de carpeta, ordenados.
    """
    with open(inf.IMIV / f"informes_{zona}.csv", encoding="utf-8") as fh:
        return sorted(r["informe"] for r in csv.DictReader(fh) if r["resolucion"] == "aprobado")


@functools.cache
def _calles_de_zona(zona: str) -> list:
    """Calles con nombre de la red del gemelo de la zona, en el formato de `ubicar.locate`."""
    ruta = ubicar.NETWORKS.get(zona)
    if not ruta or not ruta.exists():
        return []
    segmentos = json.loads(ruta.read_text(encoding="utf-8"))["segments"]
    return [{"name": s["name"], "pts": list(zip(s["coords"][0::2], s["coords"][1::2]))} for s in segmentos if s.get("name")]


def _ubicar_medida(medida: dict, zona: str, ancla) -> tuple:
    """Punto de una medida: el de su paradero si trae uno; si no, el cruce de las calles de su ubicación más cercano al proyecto."""
    if medida["codigo_paradero"] in _paraderos():
        lon, lat = _paraderos()[medida["codigo_paradero"]]
        return lon, lat, "paradero"
    calles = _calles_de_zona(zona)
    if calles and ancla:
        for parte in medida["ubicacion"].split(";"):
            punto = ubicar.locate(parte, calles, ancla, ancla[1]).punto
            if punto:
                return punto[0], punto[1], "cruce"
    return None, None, ""


def _filas_medidas(nombre: str, resultado: dict, zona: str, catalogo: dict) -> list:
    """Filas de modelo_medidas_<zona>.csv de un informe, con el punto de cada medida y su método."""
    verificado = resultado["grupos"][Grupo.MEDIDAS]
    ancla = (float(catalogo["lon"]), float(catalogo["lat"])) if catalogo.get("lon") and catalogo.get("lat") else None
    filas = []
    for medida in verificado.valores["medidas"]:
        lon, lat, como = _ubicar_medida(medida, zona, ancla)
        filas.append({
            "informe": nombre, "resolucion_numero": resultado["fila"].get("resolucion_numero", ""), **medida,
            "lon": f"{lon:.{DECIMALES_COORDENADA}f}" if lon is not None else "", "lat": f"{lat:.{DECIMALES_COORDENADA}f}" if lat is not None else "",
            "ubicacion_metodo": como, "metodo": verificado.metodo.value,
        })
    return filas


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


def _procesar_o_omitir(zona: str, nombre: str, catalogo: dict, grupos: tuple):
    """Resultado de `procesar_informe`, o None si alguna respuesta falta en caché y no hay clave."""
    try:
        return procesar_informe(zona, nombre, catalogo, grupos)
    except ml.SinClave:
        return None


def procesar_zona(zona: str) -> list:
    """Procesa los informes incompletos y los aprobados de una zona y escribe los CSV asistidos.

    Escribe en data/imiv/asistido/: modelo_<tabla>_<zona>.csv (informes con datos nuevos y solo las filas nuevas),
    modelo_medidas_<zona>.csv (medidas comprometidas en las resoluciones aprobatorias, con su punto),
    verificacion_<zona>.csv (cada valor revisado, con su resultado) y cambios_<zona>.csv (estado antes y después
    de los informes incompletos).
    Sin clave del modelo usa solo el caché; si a algún informe le falta una respuesta, lo nombra y no reescribe
    los CSV de la zona.

    Args:
        zona: nombre de la zona.

    Returns:
        Las filas de cambios_<zona>.csv, o vacío si no se escribieron.
    """
    carpeta_to_catalogo = inf._catalogo(zona)
    incompletos = set(ocr.informes_incompletos(zona))
    nombres = sorted(incompletos | set(informes_aprobados(zona)))
    with cf.ThreadPoolExecutor(INFORMES_PARALELOS) as pool:
        # Los aprobados completos solo se leen para sus medidas.
        resultados = list(pool.map(
            lambda n: _procesar_o_omitir(zona, n, carpeta_to_catalogo.get(n, {}), tuple(Grupo) if n in incompletos else (Grupo.MEDIDAS,)),
            nombres,
        ))
    omitidos = [n for n, r in zip(nombres, resultados) if r is None]
    if omitidos:
        print(f"{zona}: sin {ml.CONFIG.variable_clave} y sin respuesta en caché para {len(omitidos)} informes; no se reescriben sus CSV:")
        for nombre in omitidos:
            print(f"  {nombre}")
        return []
    tabla_to_filas = defaultdict(list)
    verificaciones, cambios, medidas = [], [], []
    for nombre, resultado in zip(nombres, resultados):
        verificaciones += resultado["verificaciones"]
        catalogo = carpeta_to_catalogo.get(nombre, {})
        if nombre in incompletos:
            cambios.append(resultado["cambio"])
        # Las medidas van en su propio CSV; los cinco de informes.py solo reciben los otros grupos.
        grupos_tablas = {g: v for g, v in resultado["grupos"].items() if g != Grupo.MEDIDAS}
        if grupos_tablas:
            for tabla, filas in _filas_nuevas(nombre, {**resultado, "grupos": grupos_tablas}, catalogo).items():
                tabla_to_filas[tabla] += filas
        if Grupo.MEDIDAS in resultado["grupos"]:
            medidas += _filas_medidas(nombre, resultado, zona, catalogo)
    ocr.escribir_tablas("modelo", zona, tabla_to_filas)
    for nombre_csv, columnas, filas in (
        (f"verificacion_{zona}.csv", COLUMNAS_VERIFICACION, verificaciones),
        (f"cambios_{zona}.csv", COLUMNAS_CAMBIOS, cambios),
        (f"modelo_medidas_{zona}.csv", COLUMNAS_MEDIDAS, medidas),
    ):
        with open(ocr.ASISTIDO / nombre_csv, "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=columnas)
            writer.writeheader()
            writer.writerows({c: inf._texto(f.get(c)) for c in columnas} for f in filas)
    _resumir(zona, cambios, verificaciones)
    if ocr.MOTOR != ocr.Motor.TESSERACT:
        costo = ocr.Costo()
        for resultado in resultados:
            costo.sumar(resultado["costo"])
        print(f"  {ocr.MOTOR.value}: {costo.resumen()}")
    print(f"  medidas comprometidas verificadas: {len(medidas)} en {len({m['informe'] for m in medidas})} informes aprobados; {sum(1 for m in medidas if m['lon'])} ubicadas")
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
