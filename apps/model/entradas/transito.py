"""Buses del transporte público en la red de hoy (`transit.json`, del GTFS de la zona).

Forma del archivo:

    {"bin_s": 900, "fuente": "...", "buses_en_conteos": 1.0,
     "tramos": {"<id>": {"buses_h": [96 valores], "buses_parada_h": [96 valores], "parada_a_fin_m": 40,
                         "pista_solo_bus": false}}}

- `buses_h`: buses por hora que pasan por el tramo en cada intervalo de 15 min, sin los troncales de un BRT.
- `buses_parada_h`: buses por hora que se detienen en la parada más cercana al final del tramo.
- `parada_a_fin_m`: distancia de esa parada al final del tramo; falta si el tramo no tiene parada.
- `pista_solo_bus`: el tramo tiene una pista solo bus; ahí los buses no van con los autos y el tramo no se ajusta.
- `buses_en_conteos`: parte de los buses que ya está en la demanda de hoy (1 si sale de conteos de todos los vehículos,
  como en Santiago; 0 si el tránsito de hoy es sintético o no cuenta buses).
"""

import json
import math

CLAVE = "transito"
ARCHIVO = "transit.json"
# HCM: un bus equivale a 2 autos en una pista compartida.
AUTOS_POR_BUS = 2.0
# HCM, factor de bloqueo por buses: cada bus que se detiene a menos de PARADA_CERCA_FIN_M de la línea de detención le
# quita SEGUNDOS_BLOQUEO_BUS a su pista, hasta BUSES_PARADA_MAX_H buses por hora.
SEGUNDOS_BLOQUEO_BUS = 14.4
PARADA_CERCA_FIN_M = 75
BUSES_PARADA_MAX_H = 250
FACTOR_BLOQUEO_MIN = 0.05
SEGUNDOS_HORA = 3600
BINS = 96


def _serie_valida(serie):
    """Si es una serie de BINS valores no negativos."""
    return isinstance(serie, list) and len(serie) == BINS and all(isinstance(v, (int, float)) and math.isfinite(v) and v >= 0 for v in serie)


def cargar(ruta):
    """Lee los buses por tramo.

    Args:
        ruta: ruta de `transit.json`.

    Returns:
        `{"fuente", "buses_en_conteos", "tramos"}`, o None si el archivo no está o no tiene la forma esperada. Se
        descartan los tramos con series que no sirven.
    """
    try:
        datos = json.loads(ruta.read_text())
    except (OSError, ValueError):
        return None
    if not isinstance(datos, dict) or not isinstance(datos.get("tramos"), dict) or datos.get("bin_s") != 900:
        return None
    en_conteos = datos.get("buses_en_conteos")
    if not isinstance(en_conteos, (int, float)) or not 0 <= en_conteos <= 1:
        return None
    tramos = {
        tramo_id: fila
        for tramo_id, fila in datos["tramos"].items()
        if isinstance(fila, dict) and _serie_valida(fila.get("buses_h")) and _serie_valida(fila.get("buses_parada_h", [0] * BINS))
    }
    return {"fuente": str(datos.get("fuente", "sin fuente")), "buses_en_conteos": float(en_conteos), "tramos": tramos}


def _parada_cerca(fila):
    """Si el tramo tiene una parada a menos de PARADA_CERCA_FIN_M de su final y no tiene pista solo bus."""
    distancia = fila.get("parada_a_fin_m")
    return not fila.get("pista_solo_bus") and isinstance(distancia, (int, float)) and distancia <= PARADA_CERCA_FIN_M


def fuente(datos):
    """Frase para `supuestos`."""
    con_parada = sum(1 for fila in datos["tramos"].values() if _parada_cerca(fila))
    return (
        f"Buses de {datos['fuente']} en {len(datos['tramos'])} tramos (transit.json): cada bus suma "
        f"{AUTOS_POR_BUS - datos['buses_en_conteos']:g} auto equivalente a la demanda de hoy, y en {con_parada} tramos con "
        f"parada a menos de {PARADA_CERCA_FIN_M} m de la línea de detención los buses detenidos bajan la capacidad (HCM). "
        "Los tramos con pista solo bus no cambian."
    )


def factor_bloqueo(pistas, buses_parada_h):
    """Factor del HCM por buses que se detienen cerca de la línea de detención.

    Args:
        pistas: pistas del tramo.
        buses_parada_h: buses por hora que se detienen.

    Returns:
        (pistas − SEGUNDOS_BLOQUEO_BUS × buses / 3600) / pistas, entre FACTOR_BLOQUEO_MIN y 1.
    """
    buses = min(buses_parada_h, BUSES_PARADA_MAX_H)
    return max((pistas - SEGUNDOS_BLOQUEO_BUS * buses / SEGUNDOS_HORA) / pistas, FACTOR_BLOQUEO_MIN)


def ajustar_capacidad(red, datos):
    """Baja la capacidad de los tramos con una parada cerca de su final, con la hora con más buses detenidos.

    Args:
        red: la red, antes de calcular la situación de hoy.
        datos: lo que devuelve `cargar`.

    Returns:
        Los índices de los tramos que cambiaron.
    """
    cambiados = set()
    for tramo_id, fila in datos["tramos"].items():
        i = red.por_id.get(tramo_id)
        if i is None or not _parada_cerca(fila):
            continue
        serie = fila.get("buses_parada_h", [0] * BINS)
        hora_max = max(sum(serie[b : b + 4]) / 4 for b in range(0, BINS, 4))
        if hora_max <= 0:
            continue
        tramo = red.tramos[i]
        tramo.factor_capacidad *= factor_bloqueo(tramo.pistas, hora_max)
        cambiados.add(i)
    return cambiados


def ajustar_demanda_base(red, datos):
    """Suma a la demanda de hoy los autos equivalentes de los buses que no están en los conteos.

    Los buses siguen el horario del GTFS y no crecen con el horizonte.

    Args:
        red: la red, antes de calcular la situación de hoy.
        datos: lo que devuelve `cargar`.

    Returns:
        Los índices de los tramos que cambiaron.
    """
    por_bus = AUTOS_POR_BUS - datos["buses_en_conteos"]
    cambiados = set()
    if por_bus <= 0:
        return cambiados
    for tramo_id, fila in datos["tramos"].items():
        i = red.por_id.get(tramo_id)
        if i is None or fila.get("pista_solo_bus") or not any(fila["buses_h"]):
            continue
        tramo = red.tramos[i]
        tramo.demanda_base = [d + por_bus * buses for d, buses in zip(tramo.demanda_base, fila["buses_h"])]
        cambiados.add(i)
    return cambiados
