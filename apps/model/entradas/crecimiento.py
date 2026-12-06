"""Crecimiento real del tránsito de la zona hasta el horizonte y, si se conoce, por tramo (`growth.json`).

Sin este archivo, el tránsito crece con la tasa del método IMIV del perfil del país (`crecimiento_horizonte`). Con él,
crece con la tasa medida en la zona (por ejemplo, de conteos repetidos en los mismos cruces).

Forma del archivo: `{"tasa_anual": 0.04, "fuente": "...", "tramos": {"<id>": 0.02}}`; `tramos` es opcional.
"""

import json
import math

CLAVE = "crecimiento"
ARCHIVO = "growth.json"
# Tasas fuera de este rango son un error de unidades (por ejemplo, 4 en vez de 0,04).
TASA_MIN = -0.05
TASA_MAX = 0.15


def _tasa_valida(valor):
    """Si el valor es una tasa anual como fracción, dentro del rango aceptado."""
    return isinstance(valor, (int, float)) and not isinstance(valor, bool) and math.isfinite(valor) and TASA_MIN <= valor <= TASA_MAX


def cargar(ruta):
    """Lee la tasa de la zona y las de los tramos.

    Args:
        ruta: ruta de `growth.json`.

    Returns:
        `{"tasa_anual", "fuente", "tramos"}`, o None si el archivo no está o la tasa de la zona no es válida. Las tasas de
        tramo no válidas se descartan.
    """
    try:
        datos = json.loads(ruta.read_text())
    except (OSError, ValueError):
        return None
    if not isinstance(datos, dict) or not _tasa_valida(datos.get("tasa_anual")):
        return None
    tramos = datos.get("tramos") if isinstance(datos.get("tramos"), dict) else {}
    return {
        "tasa_anual": float(datos["tasa_anual"]),
        "fuente": str(datos.get("fuente", "sin fuente")),
        "tramos": {k: float(v) for k, v in tramos.items() if _tasa_valida(v)},
    }


def fuente(datos):
    """Frase para `supuestos`."""
    detalle = f"; {len(datos['tramos'])} tramos con tasa propia" if datos["tramos"] else ""
    return f"Crecimiento del tránsito de {datos['tasa_anual'] * 100:.1f} % al año, de {datos['fuente']}{detalle} (growth.json)."


def crecimiento(datos):
    """Tasa anual de la zona.

    Args:
        datos: lo que devuelve `cargar`.

    Returns:
        La tasa como fracción.
    """
    return datos["tasa_anual"]


def ajustar_demanda_base(red, datos):
    """Lleva la demanda de los tramos con tasa propia de la tasa de la zona a la suya.

    Args:
        red: la red, con `horizonte` y `ano_base`.
        datos: lo que devuelve `cargar`.

    Returns:
        Los índices de los tramos que cambiaron.
    """
    anos = red.horizonte - red.ano_base
    cambiados = set()
    if not anos:
        return cambiados
    for tramo_id, tasa in datos["tramos"].items():
        i = red.por_id.get(tramo_id)
        if i is None:
            continue
        factor = ((1 + tasa) / (1 + datos["tasa_anual"])) ** anos
        tramo = red.tramos[i]
        tramo.demanda_base = [d * factor for d in tramo.demanda_base]
        cambiados.add(i)
    return cambiados
