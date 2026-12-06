"""Autos del proyecto que pasan por calles locales, y por qué tipo de calle viajan."""

from red import LOCALES

CLAVE = "desvio_local"
MAX_CALLES = 8
GRUPOS = ("autopista", "troncal", "colectora", "local")
CLASE_A_GRUPO = {
    "motorway": "autopista",
    "link": "autopista",
    "trunk": "troncal",
    "primary": "troncal",
    "secondary": "colectora",
    "tertiary": "colectora",
    "residential": "local",
    "unclassified": "local",
}


def autos_dia(serie_veh_h, horas_por_bin):
    """Autos en el día a partir de una serie de autos por hora en cada bin.

    Args:
        serie_veh_h: autos por hora en cada bin del día.
        horas_por_bin: duración de un bin, en horas.

    Returns:
        La suma de autos que pasan en el día.
    """
    return sum(serie_veh_h) * horas_por_bin


def reparto_por_clase(red, esc):
    """Parte de los autos-km del proyecto en cada grupo de calles, en el día.

    Args:
        red: la red del modelo.
        esc: el escenario con proyecto.

    Returns:
        Porcentaje de autos-km por grupo de `GRUPOS`; todos en cero si el proyecto no genera viajes.
    """
    grupo_a_km = dict.fromkeys(GRUPOS, 0.0)
    for i, agregado in enumerate(esc.agregado):
        km = sum(agregado) * red.tramos[i].largo / 1000
        if km:
            grupo_a_km[CLASE_A_GRUPO.get(red.tramos[i].cls, "colectora")] += km
    total = sum(grupo_a_km.values())
    reparto = {g: round(100 * km / total, 1) if total else 0.0 for g, km in grupo_a_km.items()}
    return reparto


def calcular(contexto):
    """Calles locales que reciben autos del proyecto, de la que más a la que menos, y el reparto por tipo de calle.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        `calles`: hasta MAX_CALLES calles locales con los autos al día de hoy y los que suma el proyecto en su tramo más cargado.
        `calles_total`: cuántas calles locales reciben autos del proyecto.
        `autos_km_dia_locales`: autos-km del proyecto en calles locales en el día.
        `reparto_pct`: porcentaje de autos-km del proyecto por tipo de calle.
    """
    red, esc = contexto.red, contexto.esc
    horas = contexto.horas_por_bin
    calle_a_fila = {}
    autos_km = 0.0
    for i in sorted(esc.cambiados):
        tramo = red.tramos[i]
        if tramo.cls not in LOCALES:
            continue
        agregados = autos_dia(esc.agregado[i], horas)
        if round(agregados) < 1:
            continue
        autos_km += agregados * tramo.largo / 1000
        clave = tramo.nombre or tramo.id
        fila = calle_a_fila.get(clave)
        if fila is None or agregados > fila["autos_dia_agregados"]:
            calle_a_fila[clave] = {
                "nombre": tramo.nombre or "Calle sin nombre",
                "tramo": tramo.id,
                "autos_dia_hoy": round(autos_dia(tramo.flujo_base, horas)),
                "autos_dia_agregados": round(agregados),
            }
    calles = sorted(calle_a_fila.values(), key=lambda f: (-f["autos_dia_agregados"], f["nombre"]))
    resultado = {
        "calles": calles[:MAX_CALLES],
        "calles_total": len(calles),
        "autos_km_dia_locales": round(autos_km),
        "reparto_pct": reparto_por_clase(red, esc),
    }
    return resultado
