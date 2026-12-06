"""Colas: autos detenidos en un tramo, en los que esperan detrás de él y en el rojo de su semáforo."""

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


def cola_total(esc, i):
    """Autos en cola de un tramo por bin: los detenidos en él, los que esperan aguas arriba y los que no caben en la cadena."""
    return [c + n for c, n in zip(esc.cola_cadena[i], esc.no_cabe[i])]


def calcular(contexto):
    """Colas en los tramos que cambian con el proyecto.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        `tramos`: cada tramo con cola, del que más crece con el proyecto al que menos, con su cola por bin en metros, los autos en cola
        en el peor momento (con los que esperan aguas arriba), los que caben en el tramo, la demora por auto, los mismos
        valores de la situación base, el largo de su última cuadra y si la cola pasa al cruce anterior.
        `metros_por_auto` y `fuente_metros_por_auto`: el largo que ocupa cada auto detenido.
    """
    red, base, esc = contexto.red, contexto.base, contexto.esc
    cuadras = ultima_cuadra_m(red)
    tramos = []
    for i in sorted(esc.cambiados):
        tramo = red.tramos[i]
        # La cola del tramo con la parte que espera en los tramos de atrás y la que ni cabe en esa cadena: así una
        # mitigación se ve aunque la cola llene la cadena antes y después.
        autos = cola_total(esc, i)
        con = _metros(autos, esc.pistas[i])
        if max(con) < COLA_MIN_M:
            continue
        autos_base = cola_total(base, i)
        sin = _metros(autos_base, tramo.pistas)
        pico = max(range(len(con)), key=lambda b: con[b])
        libre_s = tramo.largo / (tramo.vf / 3.6)
        desde, hasta = _ventana(con, pico)
        tramos.append(
            {
                "id": tramo.id,
                "nombre": tramo.nombre or "Calle sin nombre",
                "cuadra_m": round(cuadras[i]),
                "cola_max_m": con[pico],
                "autos_max": round(autos[pico]),
                "cola_max_base_m": max(sin),
                "autos_max_base": round(max(autos_base), 1),
                "autos_en_tramo": round(esc.cola[i][pico], 1),
                "demora_s_auto": round(esc.tiempo_s[i][pico] - libre_s, 1),
                "demora_s_auto_base": round(base.tiempo_s[i][pico] - libre_s, 1),
                "autos_exacto": round(autos[pico], 2),
                "bin_max": pico,
                "desde_bin": desde,
                "hasta_bin": hasta,
                "pasa_al_cruce": con[pico] > cuadras[i],
                "almacen_autos": round(tramo.largo * esc.pistas[i] / METROS_POR_AUTO_EN_COLA, 1),
                "no_cabe_autos": round(esc.no_cabe[i][pico], 1),
                "serie_m": con,
            }
        )
    tramos.sort(key=lambda t: (-(t["cola_max_m"] - t["cola_max_base_m"]), t["id"]))
    resultado = {"tramos": tramos, "metros_por_auto": METROS_POR_AUTO_EN_COLA, "fuente_metros_por_auto": FUENTE_METROS_POR_AUTO}
    return resultado
