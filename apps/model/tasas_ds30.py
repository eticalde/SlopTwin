"""Autos por hora que induce un proyecto según las tasas del DS 30 (art. 1.2.3), transcritas en las tablas que nombra el perfil de Chile."""

import json
import re
from functools import reduce

PERIODOS = ("PM-L", "PMd-L", "PT-L", "PMd-F", "PT-F")
SENTIDOS = ("entrada", "salida")
# Cada tasa es un vector [transporte privado veh/h, transporte público, peatones, ciclos].
TRANSPORTE_PRIVADO = 0
CUADRO_VIVIENDA = "vivienda_departamentos"
TRAMO_SP = re.compile(r"^(?:(?P<desde>[\d.]+)<)?SP(?:<=(?P<hasta>[\d.]+)|>(?P<sobre>[\d.]+))?$")
TOTAL_LINEAL = re.compile(r"^\s*(?P<a>[\d.]+)\s*\+\s*(?P<b>[\d.]+)\s*\*\s*\(SP-(?P<c>[\d.]+)\)\s*$")
PROPORCION_DEL_BASE = re.compile(r"^\s*(?P<f>[\d.]+)\s*\*\s*total_base\s*$")


def _en_tramo(clave, sp):
    tramo = TRAMO_SP.match(clave)
    if tramo is None:
        raise ValueError(f"Tramo de SP sin formato conocido: {clave}")
    if tramo["sobre"]:
        return sp > float(tramo["sobre"])
    return (tramo["desde"] is None or sp > float(tramo["desde"])) and sp <= float(tramo["hasta"])


def _vivienda_por_unidad(cuadro, sp):
    """Autos por hora y por vivienda en cada período, entrada más salida, para el tamaño medio SP."""
    por_periodo = dict.fromkeys(PERIODOS, 0.0)
    for sentido in SENTIDOS:
        tramo = next(t for clave, t in cuadro[sentido].items() if _en_tramo(clave, sp))
        if "base" not in tramo:
            for periodo in PERIODOS:
                por_periodo[periodo] += tramo[periodo][TRANSPORTE_PRIVADO]
            continue
        lineal = TOTAL_LINEAL.match(tramo["total_base"])
        proporcion = PROPORCION_DEL_BASE.match(tramo["otros_periodos"])
        if lineal is None or proporcion is None:
            raise ValueError(f"Fórmula de vivienda sin formato conocido: {tramo['total_base']}, {tramo['otros_periodos']}")
        total_base = float(lineal["a"]) + float(lineal["b"]) * (sp - float(lineal["c"]))
        for periodo in PERIODOS:
            total = total_base if periodo == tramo["base"] else float(proporcion["f"]) * total_base
            por_periodo[periodo] += total * tramo["reparto"][TRANSPORTE_PRIVADO]
    return por_periodo


def veh_h_por_periodo(ds30, superficie_m2, ruta_tablas):
    """Autos por hora, entrada más salida, que induce el proyecto en cada período del art. 1.2.2.

    Args:
        ds30: bloque `ds30` de un tipo en tipologias.json: `cuadro`, la ruta dentro de las tasas
            (por ejemplo ["salud", "atencion_primaria_secundaria_terciaria"]), y `m2_por_unidad`, los m²
            del proyecto que equivalen a una unidad del cuadro (100 m², un estudiante o una vivienda).
        superficie_m2: superficie construida del proyecto.
        ruta_tablas: archivo con las tablas transcritas del DS 30.

    Returns:
        Diccionario del período a los autos por hora.
    """
    tasas = json.loads(ruta_tablas.read_text())["tasas"]
    cuadro = reduce(lambda nodo, clave: nodo[clave], ds30["cuadro"], tasas)
    if ds30["cuadro"][0] == CUADRO_VIVIENDA:
        por_unidad = _vivienda_por_unidad(cuadro, ds30["m2_por_unidad"])
    else:
        por_unidad = {p: sum(cuadro[s][p][TRANSPORTE_PRIVADO] for s in SENTIDOS) for p in PERIODOS}
    unidades = superficie_m2 / ds30["m2_por_unidad"]
    return {p: v * unidades for p, v in por_unidad.items()}


def tasa_critica(ds30, ruta_tablas):
    """La tasa del período más crítico, que es la que fija la categoría del IMIV (art. 1.2.6).

    Args:
        ds30: bloque `ds30` de un tipo en tipologias.json.
        ruta_tablas: archivo con las tablas transcritas del DS 30.

    Returns:
        Tupla con los autos por hora cada 100 m² construidos y el período en que se dan.
    """
    por_periodo = veh_h_por_periodo(ds30, 100, ruta_tablas)
    periodo = max(por_periodo, key=por_periodo.get)
    return round(por_periodo[periodo], 3), periodo
