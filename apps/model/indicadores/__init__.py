"""Indicadores de movilidad que se calculan sobre la simulación sin y con proyecto.

Cada indicador es un módulo con una `CLAVE` y una función `calcular(contexto)` que devuelve un diccionario
serializable a JSON. Para agregar uno, crea su módulo y súmalo a `INDICADORES`.
"""

from . import colas, demora, desvio_local, duracion
from .contexto import Contexto
from .factor_bus import cargar_factor_bus
from .recorridos import emparejar_recorridos

INDICADORES = (desvio_local, colas, demora, duracion)


def calcular_movilidad(contexto):
    """Calcula todos los indicadores registrados.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        Un diccionario con el resultado de cada indicador bajo su `CLAVE`.
    """
    resultado = {indicador.CLAVE: indicador.calcular(contexto) for indicador in INDICADORES}
    return resultado


__all__ = ["Contexto", "INDICADORES", "calcular_movilidad", "cargar_factor_bus", "emparejar_recorridos"]
