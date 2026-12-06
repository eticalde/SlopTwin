"""Cuánto dura la congestión: horas del día que cada tramo pasa sobre el tope de saturación del IMIV."""

CLAVE = "duracion"
MAX_TRAMOS = 6


def horas_sobre(serie_x, tope, horas_por_bin):
    """Horas del día en que la demanda pasa `tope` veces la capacidad.

    Args:
        serie_x: demanda sobre capacidad en cada bin.
        tope: grado de saturación que se cuenta como congestión.
        horas_por_bin: duración de un bin, en horas.

    Returns:
        Las horas sobre el tope.
    """
    return sum(x > tope for x in serie_x) * horas_por_bin


def calcular(contexto):
    """Tramos cuya congestión dura más con el proyecto, del que más horas suma al que menos.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        `tope`: el grado de saturación del IMIV.
        `tramos`: hasta MAX_TRAMOS tramos con las horas sobre el tope sin y con proyecto y la saturación por bin de ambos.
        `tramo_a_horas`: para cada tramo que suma horas, las horas sobre el tope sin y con proyecto, para el mapa.
    """
    red, base, esc = contexto.red, contexto.base, contexto.esc
    tope = contexto.criterios["saturacion_max"]
    horas = contexto.horas_por_bin
    tramos = []
    tramo_a_horas = {}
    for i in sorted(esc.cambiados):
        sin = horas_sobre(base.x[i], tope, horas)
        con = horas_sobre(esc.x[i], tope, horas)
        if con <= sin:
            continue
        tramo = red.tramos[i]
        tramo_a_horas[tramo.id] = [sin, con]
        tramos.append(
            {
                "id": tramo.id,
                "nombre": tramo.nombre or "Calle sin nombre",
                "horas_base": sin,
                "horas_con": con,
                "x_base": [round(x, 2) for x in base.x[i]],
                "x_con": [round(x, 2) for x in esc.x[i]],
            }
        )
    tramos.sort(key=lambda t: (-(t["horas_con"] - t["horas_base"]), -t["horas_con"], t["id"]))
    resultado = {"tope": tope, "tramos": tramos[:MAX_TRAMOS], "tramo_a_horas": tramo_a_horas}
    return resultado
