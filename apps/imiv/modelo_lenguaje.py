import hashlib
import json
import os
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from enum import Enum
from pathlib import Path

import informes as inf

# Forma parte de la llave del caché: cambiarla obliga a pedir de nuevo todas las respuestas.
VERSION_PROMPT = "v1"
CACHE = inf.ROOT / "data" / "raw" / "imiv_llm_cache"
TIEMPO_MAXIMO_S = 900
REINTENTOS = 3
ESPERA_REINTENTO_S = 10
MAX_TOKENS_SALIDA = 32000
LARGO_ERROR_HTTP = 300


class Ruta(str, Enum):
    """API con que se habla al modelo."""

    RESPONSES = "responses"
    CHAT = "chat"


RUTA_TO_SUFIJO = {Ruta.RESPONSES: "/responses", Ruta.CHAT: "/chat/completions"}


@dataclass(frozen=True)
class Proveedor:
    """Valores por defecto de un proveedor del modelo."""

    url_base: str
    modelo: str
    ruta: Ruta


PROVEEDOR_POR_DEFECTO = "inkling"
URL_INKLING = "https://inkling.velum.sh/v1"
NOMBRE_TO_PROVEEDOR = {
    "inkling": Proveedor(os.environ.get("INKLING_BASE_URL", URL_INKLING), os.environ.get("INKLING_MODEL", "inkling-2-mini"), Ruta.RESPONSES),
    "mistral": Proveedor("https://api.mistral.ai/v1", "mistral-small-latest", Ruta.CHAT),
}


@dataclass(frozen=True)
class Configuracion:
    """Proveedor, ruta, dirección, modelo y origen de la clave con que se llama al modelo."""

    proveedor: str
    ruta: Ruta
    url_base: str
    modelo: str

    @property
    def variable_clave(self) -> str:
        """Variable de entorno con la clave, como INKLING_API_KEY."""
        return f"{self.proveedor.upper().replace('-', '_')}_API_KEY"

    @property
    def archivo_clave(self) -> Path:
        """Archivo con una línea «export <variable>=...», leído si la variable no está en el entorno."""
        return Path.home() / ".config" / self.proveedor / "env"

    @property
    def url(self) -> str:
        """Dirección completa de la ruta."""
        return self.url_base.rstrip("/") + RUTA_TO_SUFIJO[self.ruta]

    @property
    def es_la_original(self) -> bool:
        """Si es la ruta Responses de Inkling en su dirección por defecto, cuyas respuestas en caché no llevan ruta ni dirección en la llave."""
        return self.ruta == Ruta.RESPONSES and self.url_base.rstrip("/") == URL_INKLING


def configuracion(entorno=os.environ) -> Configuracion:
    """Configuración del modelo según las variables IMIV_PROVEEDOR, IMIV_API, IMIV_BASE_URL e IMIV_MODEL.

    Un proveedor fuera de `NOMBRE_TO_PROVEEDOR` necesita IMIV_BASE_URL e IMIV_MODEL.

    Args:
        entorno: variables de entorno.

    Returns:
        La configuración; sin variables, la de Inkling por la ruta Responses.
    """
    nombre = entorno.get("IMIV_PROVEEDOR", PROVEEDOR_POR_DEFECTO)
    base = NOMBRE_TO_PROVEEDOR.get(nombre, Proveedor("", "", Ruta.CHAT))
    url_base, modelo = entorno.get("IMIV_BASE_URL", base.url_base), entorno.get("IMIV_MODEL", base.modelo)
    if not url_base or not modelo:
        raise ValueError(f"El proveedor {nombre} necesita IMIV_BASE_URL e IMIV_MODEL")
    return Configuracion(nombre, Ruta(entorno.get("IMIV_API", base.ruta.value)), url_base, modelo)


CONFIG = configuracion()


class SinClave(RuntimeError):
    """Falta la clave del modelo y la respuesta no está en caché."""


def clave(variable: str, archivo: Path) -> str:
    """Clave desde la variable de entorno o, si no está, desde la línea «export <variable>=...» del archivo.

    Args:
        variable: nombre de la variable de entorno.
        archivo: archivo de respaldo; si tampoco está ahí, se busca en el .env de la raíz del repo.

    Returns:
        La clave; lanza SinClave si no está en ninguno.
    """
    valor = os.environ.get(variable, "")
    # El .env de la raíz del repo es el respaldo del respaldo: ahí quedó la clave del hackathon.
    for ruta in (archivo, inf.ROOT / ".env"):
        if valor or not ruta.is_file():
            continue
        for linea in ruta.read_text(encoding="utf-8").splitlines():
            nombre, _, resto = linea.strip().removeprefix("export ").partition("=")
            if nombre.strip() == variable:
                valor = resto.strip().strip("'\"")
    if not valor:
        raise SinClave(f"Falta {variable} en el entorno y en {archivo}, y la respuesta no está en caché")
    return valor


def _parte_chat(parte: dict) -> dict:
    """Parte de entrada de la API Responses traducida a chat/completions."""
    if parte["type"] == "input_image":
        return {"type": "image_url", "image_url": {"url": parte["image_url"]}}
    return {"type": "text", "text": parte["text"]}


def _cuerpo(config: Configuracion, prompt: str, contenido: list, esfuerzo: str | None) -> dict:
    """Cuerpo del pedido para la ruta de la configuración."""
    if config.ruta == Ruta.RESPONSES:
        cuerpo = {
            "model": config.modelo, "temperature": 0, "max_output_tokens": MAX_TOKENS_SALIDA,
            "instructions": prompt, "input": [{"role": "user", "content": contenido}],
        }
        if esfuerzo:
            cuerpo["reasoning"] = {"effort": esfuerzo}
        return cuerpo
    cuerpo = {
        "model": config.modelo, "temperature": 0, "max_tokens": MAX_TOKENS_SALIDA,
        "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": [_parte_chat(p) for p in contenido]}],
    }
    if esfuerzo:
        cuerpo["reasoning_effort"] = esfuerzo
    return cuerpo


def _texto_salida(config: Configuracion, respuesta: dict) -> str:
    """Texto del mensaje final de una respuesta de la ruta de la configuración."""
    if config.ruta == Ruta.RESPONSES:
        return "".join(
            c.get("text", "") for o in respuesta.get("output", []) if o.get("type") == "message"
            for c in o.get("content") or [] if c.get("type") == "output_text"
        )
    opciones = respuesta.get("choices") or [{}]
    contenido = (opciones[0].get("message") or {}).get("content") or ""
    if isinstance(contenido, list):
        return "".join(c.get("text", "") for c in contenido if isinstance(c, dict) and c.get("type") == "text")
    return contenido


def enviar(url: str, cuerpo: dict, clave_api: str) -> dict:
    """POST JSON con reintentos.

    Args:
        url: dirección del servicio.
        cuerpo: cuerpo JSON.
        clave_api: clave para el encabezado Authorization.

    Returns:
        La respuesta JSON; lanza RuntimeError si falla tras los reintentos.
    """
    pedido = urllib.request.Request(
        url, data=json.dumps(cuerpo).encode("utf-8"),
        headers={"Authorization": f"Bearer {clave_api}", "Content-Type": "application/json"},
    )
    for intento in range(REINTENTOS):
        try:
            with urllib.request.urlopen(pedido, timeout=TIEMPO_MAXIMO_S) as fh:
                return json.load(fh)
        except urllib.error.HTTPError as error:
            detalle = error.read().decode("utf-8", "replace")[:LARGO_ERROR_HTTP]
            if intento == REINTENTOS - 1 or error.code < 500 and error.code != 429:
                raise RuntimeError(f"El servicio respondió {error.code}: {detalle}") from None
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            if intento == REINTENTOS - 1:
                raise RuntimeError(f"El servicio no respondió: {type(error).__name__}") from None
        time.sleep(ESPERA_REINTENTO_S * (intento + 1))
    raise RuntimeError("El servicio no respondió")


def responder(prompt: str, contenido: list, esfuerzo: str | None = None, config: Configuracion = CONFIG) -> tuple[str, dict]:
    """Llama al modelo sin caché.

    Args:
        prompt: instrucciones del pedido.
        contenido: partes de entrada con el formato de la API Responses (`input_text` o `input_image`); se traducen para chat.
        esfuerzo: esfuerzo de razonamiento; None usa el del modelo.
        config: proveedor, ruta y modelo.

    Returns:
        El texto de salida, que puede ser vacío, y el uso de tokens que informa la API.
    """
    respuesta = enviar(config.url, _cuerpo(config, prompt, contenido, esfuerzo), clave(config.variable_clave, config.archivo_clave))
    return _texto_salida(config, respuesta), respuesta.get("usage", {})


def llamar_modelo(prompt: str, contenido: list, esfuerzo: str | None = None, config: Configuracion = CONFIG) -> str:
    """Llama al modelo con caché en disco, por hash de la versión del prompt, el modelo, la ruta, la dirección, el prompt, la entrada y el esfuerzo.

    La llave de la configuración original (Responses de Inkling) omite ruta y dirección, para conservar su caché.

    Args:
        prompt: instrucciones del pedido.
        contenido: partes de entrada con el formato de la API Responses (`input_text` o `input_image`).
        esfuerzo: esfuerzo de razonamiento; None usa el del modelo.
        config: proveedor, ruta y modelo.

    Returns:
        El texto de salida del modelo, que puede ser vacío. Una respuesta en caché se devuelve sin llamar a la API.
    """
    llave_cache = [VERSION_PROMPT, config.modelo, prompt, contenido] + ([esfuerzo] if esfuerzo else [])
    if not config.es_la_original:
        llave_cache += [config.ruta.value, config.url_base.rstrip("/")]
    resumen = hashlib.sha256(json.dumps(llave_cache, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()
    ruta = CACHE / resumen[:2] / f"{resumen}.json"
    if ruta.exists():
        return json.loads(ruta.read_text(encoding="utf-8"))["salida"]
    salida, uso = responder(prompt, contenido, esfuerzo, config)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_suffix(".tmp")
    temporal.write_text(json.dumps({
        "version": VERSION_PROMPT, "modelo": config.modelo, "ruta": config.ruta.value, "url": config.url_base,
        "salida": salida, "uso": uso,
    }, ensure_ascii=False), encoding="utf-8")
    temporal.replace(ruta)
    return salida
