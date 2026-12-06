"""Tiempo de bus sobre tiempo de auto, por período del día, para pasar el tiempo de viaje de un auto al de un bus.

El factor de cada zona se lee de `factor_bus.json`, junto a su `network.json`:

    {"fuente": "...", "factor": {"am": 3.12, "mediodia": 2.79, "pm": 2.79, "noche": 2.46}}

Cada valor es el tiempo de bus observado sobre el tiempo de auto de `network.json` en los mismos tramos. Incluye
paradas y la diferencia entre la velocidad del modelo y la real. Sin archivo, o con un período que falta, se usa
PERIODO_A_FACTOR_POR_DEFECTO.
"""

import json
import math
from dataclasses import dataclass

# Hora del día de cada período del factor; las horas sin medición toman el período más cercano.
PERIODO_A_HORAS = {"noche": (21, 22, 23, 0, 1, 2, 3, 4, 5), "am": (6, 7, 8, 9), "mediodia": tuple(range(10, 17)), "pm": (17, 18, 19, 20)}
HORA_A_PERIODO = {hora: periodo for periodo, horas in PERIODO_A_HORAS.items() for hora in horas}
# Mediana por período de los factores de Conchalí, Santa Lucía y El Cortijo: tiempo de bus de las etapas bip! de
# noviembre de 2025 (DTPM, ADATRAP) sobre el tiempo de auto de `network.json`.
PERIODO_A_FACTOR_POR_DEFECTO = {"am": 3.54, "mediodia": 3.02, "pm": 3.19, "noche": 2.46}
FUENTE_POR_DEFECTO = (
    "Mediana de Conchalí, Santa Lucía y El Cortijo: tiempo de bus de las etapas bip! de noviembre de 2025 (DTPM, ADATRAP) "
    "sobre el tiempo de auto del modelo"
)


@dataclass(frozen=True)
class FactorBus:
    """Tiempo de bus sobre tiempo de auto por período, con su fuente."""

    periodo_a_factor: dict
    fuente: str

    def en_hora(self, hora):
        """Factor de una hora del día.

        Args:
            hora: hora del día, de 0 a 23.

        Returns:
            El factor del período al que pertenece la hora.
        """
        return self.periodo_a_factor[HORA_A_PERIODO[hora]]


def _factor_valido(valor):
    return isinstance(valor, (int, float)) and not isinstance(valor, bool) and math.isfinite(valor) and valor > 0


def cargar_factor_bus(ruta):
    """Lee el factor de bus de una zona.

    Args:
        ruta: ruta de `factor_bus.json`.

    Returns:
        El `FactorBus` del archivo, con PERIODO_A_FACTOR_POR_DEFECTO en los períodos que no trae; sin archivo o si no
        tiene la forma esperada, el de PERIODO_A_FACTOR_POR_DEFECTO.
    """
    try:
        datos = json.loads(ruta.read_text())
        factor = datos["factor"]
    except (OSError, ValueError, KeyError, TypeError):
        return FactorBus(PERIODO_A_FACTOR_POR_DEFECTO, FUENTE_POR_DEFECTO)
    leidos = {periodo: float(v) for periodo, v in factor.items() if periodo in PERIODO_A_FACTOR_POR_DEFECTO and _factor_valido(v)}
    return FactorBus({**PERIODO_A_FACTOR_POR_DEFECTO, **leidos}, str(datos.get("fuente", FUENTE_POR_DEFECTO)))
