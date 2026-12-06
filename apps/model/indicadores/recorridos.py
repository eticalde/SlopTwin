"""Empareja cada recorrido de bus del GTFS con los tramos de la red por los que pasa."""

import json
import math
from dataclasses import dataclass
from pathlib import Path

PASO_MUESTRA_M = 20
TOLERANCIA_M = 15
COSENO_MIN = math.cos(math.radians(45))
CELDA_M = 60
METROS_POR_GRADO_LAT = 110_540
METROS_POR_GRADO_LON_ECUADOR = 111_320


@dataclass(frozen=True)
class Recorrido:
    """Un sentido de un recorrido de bus, con su frecuencia y los metros que recorre sobre cada tramo."""

    id: str
    ruta: str
    destino: str
    buses_por_hora: tuple
    tramo_a_largo_m: dict


class _Plano:
    def __init__(self, lat0):
        self.kx = METROS_POR_GRADO_LON_ECUADOR * math.cos(math.radians(lat0))

    def xy(self, punto):
        return punto[0] * self.kx, punto[1] * METROS_POR_GRADO_LAT


def _celda(x, y):
    return math.floor(x / CELDA_M), math.floor(y / CELDA_M)


def _indice_de_lados(red, plano):
    """Cada lado de cada tramo, en las celdas de una grilla que toca, para buscar tramos cercanos sin recorrerlos todos."""
    celda_a_lados = {}
    for ti, tramo in enumerate(red.tramos):
        puntos = [plano.xy(p) for p in tramo.puntos]
        for a, b in zip(puntos, puntos[1:]):
            x0, x1 = sorted((a[0], b[0]))
            y0, y1 = sorted((a[1], b[1]))
            c0 = _celda(x0 - TOLERANCIA_M, y0 - TOLERANCIA_M)
            c1 = _celda(x1 + TOLERANCIA_M, y1 + TOLERANCIA_M)
            for cx in range(c0[0], c1[0] + 1):
                for cy in range(c0[1], c1[1] + 1):
                    celda_a_lados.setdefault((cx, cy), []).append((ti, a, b))
    return celda_a_lados


def _muestras(puntos):
    """Puntos cada PASO_MUESTRA_M metros a lo largo de la línea, con la dirección unitaria del lado donde caen."""
    muestras = []
    resto = 0.0
    for (x0, y0), (x1, y1) in zip(puntos, puntos[1:]):
        largo = math.hypot(x1 - x0, y1 - y0)
        if largo == 0:
            continue
        ux, uy = (x1 - x0) / largo, (y1 - y0) / largo
        d = resto
        while d < largo:
            muestras.append((x0 + ux * d, y0 + uy * d, ux, uy))
            d += PASO_MUESTRA_M
        resto = d - largo
    return muestras


def _tramo_mas_cercano(celda_a_lados, x, y, ux, uy):
    """El tramo con el lado más cercano a la muestra, dentro de la tolerancia y en el mismo sentido."""
    mejor, mejor_d = None, TOLERANCIA_M
    for ti, (ax, ay), (bx, by) in celda_a_lados.get(_celda(x, y), ()):
        dx, dy = bx - ax, by - ay
        largo2 = dx * dx + dy * dy
        if largo2 == 0:
            continue
        largo = math.sqrt(largo2)
        if (dx * ux + dy * uy) / largo < COSENO_MIN:
            continue
        t = max(0.0, min(1.0, ((x - ax) * dx + (y - ay) * dy) / largo2))
        d = math.hypot(x - ax - t * dx, y - ay - t * dy)
        if d < mejor_d or (d == mejor_d and mejor is not None and ti < mejor):
            mejor, mejor_d = ti, d
    return mejor


def emparejar_recorridos(red, ruta_buses):
    """Empareja los recorridos de `buses.json` con los tramos de la red, por cercanía y sentido.

    Args:
        red: la red del modelo.
        ruta_buses: ruta a `buses.json`, con los trazados GTFS recortados al área y sus buses por hora.

    Returns:
        Una tupla de `Recorrido`, en el orden del archivo. Un recorrido que no toca la red queda con `tramo_a_largo_m` vacío.
    """
    rutas = json.loads(Path(ruta_buses).read_text())["routes"]
    lats = [p[1] for p in red.nodos]
    plano = _Plano(sum(lats) / len(lats))
    celda_a_lados = _indice_de_lados(red, plano)
    recorridos = []
    for ruta in rutas:
        puntos = [plano.xy(p) for p in zip(ruta["coords"][0::2], ruta["coords"][1::2])]
        tramo_a_largo_m = {}
        for x, y, ux, uy in _muestras(puntos):
            ti = _tramo_mas_cercano(celda_a_lados, x, y, ux, uy)
            if ti is not None:
                tramo_a_largo_m[ti] = tramo_a_largo_m.get(ti, 0.0) + PASO_MUESTRA_M
        recorridos.append(
            Recorrido(
                id=ruta["id"],
                ruta=ruta["route"],
                destino=ruta["headsign"],
                buses_por_hora=tuple(ruta["bph"]),
                tramo_a_largo_m=tramo_a_largo_m,
            )
        )
    return tuple(recorridos)
