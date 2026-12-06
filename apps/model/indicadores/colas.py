"""Colas por sobredemanda: autos que llegan a un tramo cuando ya no le cabe más flujo y esperan al bin siguiente."""

from .parametros import FUENTE_METROS_POR_AUTO, METROS_POR_AUTO_EN_COLA

CLAVE = "colas"
COLA_MIN_M = METROS_POR_AUTO_EN_COLA


def ultima_cuadra_m(red):
    """Largo de la última cuadra de cada tramo, entre el cruce anterior y el final del tramo.

    Args:
        red: la red del modelo.

    Returns:
        Una lista con un largo en metros por tramo, en el orden de `red.tramos`.
    """
    largos = [t.largo for t in red.tramos]
    for _, _, ti, largo in red.arcos:
        # Los arcos de un tramo van en orden de recorrido: el último que se lee es la última cuadra.
        largos[ti] = largo
    return largos


def serie_cola_autos(demanda_veh_h, capacidad_veh_h, horas_por_bin):
    """Cola acumulada en cada bin con el análisis determinístico de entrada y salida.

    La cola crece con lo que llega por sobre la capacidad y se vacía con la holgura de los bines siguientes.

    Args:
        demanda_veh_h: autos por hora que quieren pasar en cada bin.
        capacidad_veh_h: autos por hora que puede pasar el tramo.
        horas_por_bin: duración de un bin, en horas.

    Returns:
        Autos en cola al final de cada bin.
    """
    cola = 0.0
    serie = []
    for demanda in demanda_veh_h:
        cola = max(0.0, cola + (demanda - capacidad_veh_h) * horas_por_bin)
        serie.append(cola)
    return serie


def _metros(serie_autos, pistas):
    return [round(autos * METROS_POR_AUTO_EN_COLA / max(pistas, 1)) for autos in serie_autos]


def _ventana(serie_m, pico):
    """Primer y último bin con cola alrededor del pico."""
    desde = pico
    while desde > 0 and serie_m[desde - 1] > 0:
        desde -= 1
    hasta = pico
    while hasta < len(serie_m) - 1 and serie_m[hasta + 1] > 0:
        hasta += 1
    return desde, hasta


def calcular(contexto):
    """Colas por sobredemanda en los tramos que cambian con el proyecto.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        `tramos`: cada tramo con cola, de la más larga a la más corta, con su cola por bin en metros,
        los autos detenidos en el peor momento, la de la situación base, el largo de su última cuadra y si la cola pasa al cruce anterior.
        `metros_por_auto` y `fuente_metros_por_auto`: el largo que ocupa cada auto detenido.
    """
    red, base, esc = contexto.red, contexto.base, contexto.esc
    horas = contexto.horas_por_bin
    cuadras = ultima_cuadra_m(red)
    tramos = []
    for i in sorted(esc.cambiados):
        tramo = red.tramos[i]
        capacidad_esc = esc.capacidad(i)
        capacidad_base = base.capacidad(i)
        autos = serie_cola_autos([x * capacidad_esc for x in esc.x[i]], capacidad_esc, horas)
        con = _metros(autos, esc.pistas[i])
        if max(con) < COLA_MIN_M:
            continue
        sin = _metros(serie_cola_autos([x * capacidad_base for x in base.x[i]], capacidad_base, horas), tramo.pistas)
        pico = max(range(len(con)), key=lambda b: con[b])
        desde, hasta = _ventana(con, pico)
        tramos.append(
            {
                "id": tramo.id,
                "nombre": tramo.nombre or "Calle sin nombre",
                "cuadra_m": round(cuadras[i]),
                "cola_max_m": con[pico],
                "autos_max": round(autos[pico]),
                "cola_max_base_m": max(sin),
                "bin_max": pico,
                "desde_bin": desde,
                "hasta_bin": hasta,
                "pasa_al_cruce": con[pico] > cuadras[i],
                "serie_m": con,
            }
        )
    tramos.sort(key=lambda t: (-t["cola_max_m"], t["id"]))
    resultado = {"tramos": tramos, "metros_por_auto": METROS_POR_AUTO_EN_COLA, "fuente_metros_por_auto": FUENTE_METROS_POR_AUTO}
    return resultado
