"""Horas que pierden los autos que ya circulan y los buses, por el proyecto."""

from .parametros import FUENTE_VALOR_TIEMPO, VALOR_TIEMPO_CLP_H

CLAVE = "demora"
MINUTOS_POR_HORA = 60
# Por debajo de esto (unos 20 segundos al día) un tramo no se lista como lugar donde se pierde tiempo.
MIN_HORAS_TRAMO = 0.005


def demora_horas(largo_km, vel_con, vel_sin):
    """Horas extra que tarda un vehículo en recorrer `largo_km` a `vel_con` en vez de `vel_sin` (km/h).

    Args:
        largo_km: distancia recorrida, en km.
        vel_con: velocidad con proyecto, en km/h.
        vel_sin: velocidad sin proyecto, en km/h.

    Returns:
        La diferencia de tiempo de viaje en horas; negativa si con proyecto se va más rápido.
    """
    return largo_km * (1 / vel_con - 1 / vel_sin)


def _por_periodo(serie, contexto):
    resultado = {nombre: round(sum(serie[b] for b in contexto.bins_de(horas)), 1) for nombre, horas in contexto.periodos.items()}
    return resultado


def _demora_autos(contexto):
    """Veh·h que pierde el tránsito que ya circula, por bin y por tramo: su flujo de hoy con las velocidades con proyecto."""
    red, base, esc = contexto.red, contexto.base, contexto.esc
    horas = contexto.horas_por_bin
    serie = [0.0] * len(base.flujo[0])
    tramo_a_veh_h = {}
    for i in esc.cambiados:
        largo_km = red.tramos[i].largo / 1000
        for b, flujo in enumerate(base.flujo[i]):
            veh_h = flujo * horas * demora_horas(largo_km, esc.velocidad[i][b], base.velocidad[i][b])
            serie[b] += veh_h
            tramo_a_veh_h[i] = tramo_a_veh_h.get(i, 0.0) + veh_h
    return serie, tramo_a_veh_h


def _demora_recorrido(recorrido, contexto):
    """Horas por bus y bus·h por bin de un recorrido, y bus·h del día en cada tramo que cambia."""
    base, esc = contexto.base, contexto.esc
    horas = contexto.horas_por_bin
    tocados = [(ti, largo) for ti, largo in recorrido.tramo_a_largo_m.items() if ti in esc.cambiados]
    por_bus = []
    bus_h = []
    tramo_a_bus_h = {}
    for b, buses_h in enumerate(recorrido.buses_por_hora):
        demora = 0.0
        for ti, largo in tocados:
            en_tramo = demora_horas(largo / 1000, esc.velocidad[ti][b], base.velocidad[ti][b])
            demora += en_tramo
            tramo_a_bus_h[ti] = tramo_a_bus_h.get(ti, 0.0) + buses_h * horas * en_tramo
        por_bus.append(demora)
        bus_h.append(buses_h * horas * demora)
    return por_bus, bus_h, tramo_a_bus_h


def calcular(contexto):
    """Demora de los autos que ya circulan y de los buses, por día y por período.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        `autos_veh_h` y `buses_bus_h`: horas perdidas en el día y por período.
        `recorridos`: cada recorrido con demora, del más al menos afectado, con sus bus·h y los minutos por bus en cada bin.
        `tramos`: cada tramo donde se pierde tiempo, con los veh·h de autos y los bus·h del día, del que más pierde al que menos.
        `valor_tiempo_clp_h` y `fuente_valor_tiempo`: el valor oficial para pasar personas·h a pesos.
        La conversión a personas usa la ocupación que fija quien mira el resultado.
    """
    autos, tramo_a_veh_h = _demora_autos(contexto)
    recorridos = []
    buses_total = [0.0] * len(autos)
    tramo_a_bus_h = {}
    for recorrido in contexto.recorridos:
        por_bus, bus_h, bus_h_por_tramo = _demora_recorrido(recorrido, contexto)
        if round(sum(bus_h), 2) <= 0:
            continue
        for b, valor in enumerate(bus_h):
            buses_total[b] += valor
        for ti, valor in bus_h_por_tramo.items():
            tramo_a_bus_h[ti] = tramo_a_bus_h.get(ti, 0.0) + valor
        recorridos.append(
            {
                "id": recorrido.id,
                "ruta": recorrido.ruta,
                "destino": recorrido.destino,
                "bus_h_dia": round(sum(bus_h), 2),
                "bus_h_periodos": _por_periodo(bus_h, contexto),
                "min_por_bus": [round(h * MINUTOS_POR_HORA, 2) for h in por_bus],
            }
        )
    recorridos.sort(key=lambda r: (-r["bus_h_dia"], r["id"]))
    tramos = []
    for i in sorted(set(tramo_a_veh_h) | set(tramo_a_bus_h)):
        veh_h, bus_h = tramo_a_veh_h.get(i, 0.0), tramo_a_bus_h.get(i, 0.0)
        if veh_h + bus_h >= MIN_HORAS_TRAMO:
            tramo = contexto.red.tramos[i]
            tramos.append({"id": tramo.id, "nombre": tramo.nombre or "Calle sin nombre", "veh_h": round(veh_h, 3), "bus_h": round(bus_h, 3)})
    tramos.sort(key=lambda t: (-(t["veh_h"] + t["bus_h"]), t["id"]))
    resultado = {
        "autos_veh_h": {"dia": round(sum(autos), 1), "periodos": _por_periodo(autos, contexto)},
        "buses_bus_h": {"dia": round(sum(buses_total), 2), "periodos": _por_periodo(buses_total, contexto)},
        "recorridos": recorridos,
        "tramos": tramos,
        "valor_tiempo_clp_h": VALOR_TIEMPO_CLP_H,
        "fuente_valor_tiempo": FUENTE_VALOR_TIEMPO,
    }
    return resultado
