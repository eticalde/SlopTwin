"""Horas que pierden los autos que ya circulan y los buses, por el proyecto."""

CLAVE = "demora"
SEGUNDOS_HORA = 3600
MINUTOS_POR_HORA = 60
# Por debajo de esto (unos 20 segundos al día) un tramo no se lista como lugar donde se pierde tiempo.
MIN_HORAS_TRAMO = 0.005


def _por_periodo(serie, contexto):
    resultado = {nombre: round(sum(serie[b] for b in contexto.bins_de(horas)), 1) for nombre, horas in contexto.periodos.items()}
    return resultado


def _demora_autos(contexto):
    """Veh·h que pierde el tránsito que ya circula, por bin y por tramo: su flujo de hoy con el tiempo de viaje con proyecto."""
    base, esc = contexto.base, contexto.esc
    horas = contexto.horas_por_bin
    serie = [0.0] * len(base.flujo[0])
    tramo_a_veh_h = {}
    for i in esc.cambiados:
        for b, flujo in enumerate(base.flujo[i]):
            veh_h = flujo * horas * (esc.tiempo_s[i][b] - base.tiempo_s[i][b]) / SEGUNDOS_HORA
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
            en_tramo = (esc.tiempo_s[ti][b] - base.tiempo_s[ti][b]) * largo / max(contexto.red.tramos[ti].largo, 1) / SEGUNDOS_HORA
            demora += en_tramo
            tramo_a_bus_h[ti] = tramo_a_bus_h.get(ti, 0.0) + buses_h * horas * en_tramo
        por_bus.append(demora)
        bus_h.append(buses_h * horas * demora)
    return por_bus, bus_h, tramo_a_bus_h


def _viaje_bus_h(recorrido, contexto):
    """Horas que tarda un bus en recorrer sus tramos sin proyecto, por bin: el tiempo de auto de `network.json` por el factor de bus."""
    bins_por_hora = round(SEGUNDOS_HORA / contexto.red.bin_s)
    por_bin = []
    for b in range(len(recorrido.buses_por_hora)):
        factor = contexto.factor_bus.en_hora(b // bins_por_hora)
        segundos = sum(largo / (contexto.red.tramos[ti].vel_red[b] / 3.6) for ti, largo in recorrido.tramo_a_largo_m.items())
        por_bin.append(segundos * factor / SEGUNDOS_HORA)
    return por_bin


def _pct_periodos(demora_bus_h, viaje_bus_h, contexto):
    """Demora como porcentaje del tiempo de viaje de los buses, por período."""
    resultado = {}
    for nombre, horas in contexto.periodos.items():
        bins = contexto.bins_de(horas)
        viaje = sum(viaje_bus_h[b] for b in bins)
        resultado[nombre] = round(100 * sum(demora_bus_h[b] for b in bins) / viaje, 2) if viaje else 0.0
    return resultado


def calcular(contexto):
    """Demora de los autos que ya circulan y de los buses, por día y por período.

    Args:
        contexto: el `Contexto` de la simulación.

    Returns:
        `autos_veh_h` y `buses_bus_h`: horas perdidas en el día y por período.
        `buses_demora_pct_viaje`: bus·h perdidos sobre bus·h de viaje sin proyecto de los recorridos con demora, por período.
        `recorridos`: cada recorrido con demora, del más al menos afectado, con sus bus·h, los minutos que pierde cada bus
        y los que tarda sin proyecto en cada bin, y la demora como porcentaje de su tiempo de viaje por período.
        `tramos`: cada tramo donde se pierde tiempo, con los veh·h de autos y los bus·h del día, del que más pierde al que menos.
        `valor_tiempo_clp_h` y `fuente_valor_tiempo`: el valor oficial para pasar personas·h a pesos.
        `factor_bus`: tiempo de bus sobre tiempo de auto por período y su fuente.
        La conversión a personas usa la ocupación que fija quien mira el resultado. La demora de un bus es la de un auto
        en los mismos tramos; el factor solo da su tiempo de viaje.
    """
    autos, tramo_a_veh_h = _demora_autos(contexto)
    recorridos = []
    buses_total = [0.0] * len(autos)
    tramo_a_bus_h = {}
    viaje_total = [0.0] * len(autos)
    for recorrido in contexto.recorridos:
        por_bus, bus_h, bus_h_por_tramo = _demora_recorrido(recorrido, contexto)
        if round(sum(bus_h), 2) <= 0:
            continue
        viaje_por_bus = _viaje_bus_h(recorrido, contexto)
        viaje_bus_h = [h * buses_h * contexto.horas_por_bin for h, buses_h in zip(viaje_por_bus, recorrido.buses_por_hora)]
        for b, valor in enumerate(viaje_bus_h):
            viaje_total[b] += valor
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
                "min_viaje_bus": [round(h * MINUTOS_POR_HORA, 2) for h in viaje_por_bus],
                "demora_pct_viaje": _pct_periodos(bus_h, viaje_bus_h, contexto),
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
        "buses_demora_pct_viaje": _pct_periodos(buses_total, viaje_total, contexto),
        "recorridos": recorridos,
        "tramos": tramos,
        "valor_tiempo_clp_h": contexto.valor_tiempo.valor_h,
        "fuente_valor_tiempo": contexto.valor_tiempo.fuente,
        "factor_bus": {"por_periodo": contexto.factor_bus.periodo_a_factor, "fuente": contexto.factor_bus.fuente},
    }
    return resultado
