"""Libro de concesion de una rampa nueva sobre una autopista con peaje.

Estima cuántas de las pasadas de los autos del proyecto cruzan un pórtico, el
ingreso de la concesionaria y el rango de costo de la rampa.
"""

import json
import types
from dataclasses import dataclass

# Valor de la UF en CLP (fuente: valor oficial de la UF).
CLP_POR_UF = 39_728
# Supuesto: la hora punta lleva cerca del 10 % del tránsito del día.
FRACCION_DIA_EN_PUNTA = 0.10
# Supuesto: la mitad de las pasadas son viajes nuevos para la autopista y la otra mitad se desvía de otros pórticos.
FRACCION_PASADAS_NUEVAS = 0.5
DIAS_POR_ANIO = 365
# Año por defecto en que abre la rampa del proyecto.
ANIO_APERTURA = 2028
# Estimación sin fuente: un par de rampas urbanas; hay que cotizarlo con el MOP o la concesionaria.
RAMPA_UF = (100_000, 400_000)


@dataclass(frozen=True)
class Concesion:
    autopista: str
    clp_por_pasada: int
    fin_concesion: int
    fuente: str


AUTOPISTA_A_CONCESION = {
    "Autopista Vespucio Norte": Concesion(
        "Autopista Vespucio Norte",
        487,
        2033,
        "MOP, díptico de Vespucio Norte Express, abril de 2026: 283.356 UF en 23,09 millones de transacciones facturables; contrato de 30 años desde el 23-04-2003",
    ),
}


def _autos_punta_autopista(red, esc, autopista):
    """Autos del proyecto por hora en el tramo más cargado de la autopista."""
    return max(
        (max(esc.agregado[i]) for i, tramo in enumerate(red.tramos) if tramo.nombre == autopista),
        default=0,
    )


def libro_concesion(red, esc, autopista, anio_apertura=ANIO_APERTURA):
    """Estima el libro de concesion de una rampa sobre una autopista con peaje.

    Args:
        red: red del modelo; sus `tramos[i]` traen `.nombre`, `.cls` y `.largo`.
        esc: escenario del proyecto; `agregado[i]` es la lista de autos por hora del proyecto en el tramo i.
        autopista: nombre de la autopista; debe estar en `AUTOPISTA_A_CONCESION`.
        anio_apertura: año en que abre la rampa.

    Returns:
        Diccionario con el libro de concesion (ints redondeados), o None si la autopista no tiene concesion registrada.
    """
    concesion = AUTOPISTA_A_CONCESION.get(autopista)
    if concesion is None:
        return None
    autos_punta = _autos_punta_autopista(red, esc, autopista)
    pasadas_dia = autos_punta / FRACCION_DIA_EN_PUNTA
    pasadas_nuevas_dia = pasadas_dia * FRACCION_PASADAS_NUEVAS
    ingreso_uf_anio = pasadas_nuevas_dia * DIAS_POR_ANIO * concesion.clp_por_pasada / CLP_POR_UF
    anios = max(0, concesion.fin_concesion - anio_apertura)
    ingreso_uf_hasta_fin = ingreso_uf_anio * anios
    return {
        "autopista": autopista,
        "autos_punta": round(autos_punta),
        "pasadas_dia": round(pasadas_dia),
        "pasadas_nuevas_dia": round(pasadas_nuevas_dia),
        "fraccion_nuevas": FRACCION_PASADAS_NUEVAS,
        "clp_por_pasada": concesion.clp_por_pasada,
        "ingreso_uf_anio": round(ingreso_uf_anio),
        "anio_apertura": anio_apertura,
        "fin_concesion": concesion.fin_concesion,
        "ingreso_uf_hasta_fin": round(ingreso_uf_hasta_fin),
        "rampa_uf": list(RAMPA_UF),
        "fuentes": [concesion.fuente, f"Valor de la UF: {CLP_POR_UF:,} CLP".replace(",", ".")],
        "supuestos": [
            f"La hora punta lleva cerca del 10 % del tránsito del día (supuesto: {FRACCION_DIA_EN_PUNTA}).",
            f"La mitad de las pasadas son viajes nuevos para la autopista y la otra mitad se desvía de otros pórticos (supuesto: {FRACCION_PASADAS_NUEVAS}).",
            f"El costo de la rampa no tiene fuente (estimación: {RAMPA_UF[0]:,} a {RAMPA_UF[1]:,} UF; hay que cotizarlo con el MOP o la concesionaria).".replace(",", "."),
        ],
    }


if __name__ == "__main__":
    red_demo = types.SimpleNamespace(
        tramos=[
            types.SimpleNamespace(nombre="Autopista Vespucio Norte", cls="motorway", largo=1000),
            types.SimpleNamespace(nombre="Autopista Vespucio Norte", cls="motorway", largo=1000),
            types.SimpleNamespace(nombre="Calle Local", cls="residential", largo=100),
        ]
    )
    esc_demo = types.SimpleNamespace(
        agregado=[
            [0.0, 120.0, 0.0],
            [0.0, 120.0, 0.0],
            [0.0, 50.0, 0.0],
        ]
    )
    ledger = libro_concesion(red_demo, esc_demo, "Autopista Vespucio Norte")
    print(json.dumps(ledger, indent=2, ensure_ascii=False))
    assert ledger["pasadas_dia"] == 1200
    assert ledger["pasadas_nuevas_dia"] == 600
    assert ledger["ingreso_uf_anio"] == round(600 * 365 * 487 / 39728)
    assert libro_concesion(red_demo, esc_demo, "Autopista Inexistente") is None
    esc_vacio = types.SimpleNamespace(agregado=[[0.0], [0.0], [0.0]])
    ledger_vacio = libro_concesion(red_demo, esc_vacio, "Autopista Vespucio Norte")
    assert ledger_vacio["autos_punta"] == 0
    assert ledger_vacio["pasadas_dia"] == 0
    assert ledger_vacio["pasadas_nuevas_dia"] == 0
    assert ledger_vacio["ingreso_uf_anio"] == 0
    assert ledger_vacio["ingreso_uf_hasta_fin"] == 0
