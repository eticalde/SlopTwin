"""Reglas de evaluación de cada país, leídas de data/normativa/<pais>.json."""

import json
from dataclasses import dataclass
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
CARPETA_PERFILES = RAIZ / "data" / "normativa"


@dataclass(frozen=True)
class ValorTiempo:
    """Valor social del tiempo por persona y hora en vehículo."""

    valor_h: float
    moneda: str
    fuente: str


@dataclass(frozen=True)
class CrecimientoHorizonte:
    """Tasa anual con que el estudio de impacto del país lleva el tránsito de hoy al año de horizonte."""

    tasa_anual: float
    fuente: str


@dataclass(frozen=True)
class PerfilPais:
    """Lo que el modelo necesita de la normativa de un país para evaluar un proyecto."""

    pais: str
    nombre: str
    norma: str
    estudio: str
    criterios: dict
    periodos: dict
    crecimiento_horizonte: CrecimientoHorizonte
    valor_tiempo: ValorTiempo
    unidad_costos: str
    costos_obras: dict
    norma_tasas: str
    tablas_tasas: Path


class PerfilIncompleto(ValueError):
    """El perfil del país existe, pero le faltan valores para evaluar."""


def cargar_perfil(pais):
    """Lee el perfil de normativa de un país.

    Args:
        pais: código ISO 3166-1 alfa-2 del país, por ejemplo "CL".

    Returns:
        El `PerfilPais`. Lanza ValueError si el país no tiene perfil, y PerfilIncompleto si el perfil no trae
        todo lo que pide la evaluación.
    """
    ruta = CARPETA_PERFILES / f"{pais.lower()}.json"
    if not ruta.exists():
        raise ValueError(f"No hay perfil de país para «{pais}»: falta {ruta.relative_to(RAIZ)}")
    datos = json.loads(ruta.read_text())
    if not datos["completo"]:
        raise PerfilIncompleto(f"Perfil de país incompleto ({ruta.relative_to(RAIZ)}): {datos['falta']}")
    return PerfilPais(
        pais=datos["pais"],
        nombre=datos["nombre"],
        norma=datos["norma"],
        estudio=datos["estudio"],
        criterios=datos["criterios"],
        periodos=datos["periodos"],
        crecimiento_horizonte=CrecimientoHorizonte(**datos["crecimiento_horizonte"]),
        valor_tiempo=ValorTiempo(**datos["valor_tiempo"]),
        unidad_costos=datos["costos_obras"]["unidad"],
        costos_obras=datos["costos_obras"]["obras"],
        norma_tasas=datos["tasas_viajes"]["norma"],
        tablas_tasas=RAIZ / datos["tasas_viajes"]["tablas"],
    )
