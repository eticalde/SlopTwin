from red import LOCALES, distancia_m

CORREDORES_BUS = ("independencia", "américo vespucio")
SEGUNDOS_HORA = 3600


def categoria_imiv(veh_h):
    if veh_h < 20:
        return "Sin IMIV"
    if veh_h <= 80:
        return "Básico"
    if veh_h <= 250:
        return "Intermedio"
    return "Mayor"


def metricas_periodo(red, base, esc, area, horas, criterios):
    bins = range(horas[0] * 4, horas[1] * 4)
    costo_base = costo_esc = 0.0
    vh_base = vh_esc = 0.0
    km_agregado = km_local = 0.0
    corredor = {"base": [0.0, 0.0], "esc": [0.0, 0.0]}
    fallas = []
    sat_max = 0.0
    tope = criterios["saturacion_max"]
    tolerancia = criterios["tolerancia_sobre_tope"]
    for i in area:
        tramo = red.tramos[i]
        largo_km = tramo.largo / 1000
        x_base_max = max(base.x[i][b] for b in bins)
        x_esc_max = max(esc.x[i][b] for b in bins)
        sat_max = max(sat_max, x_esc_max)
        sube_sobre_tope = x_base_max <= tope < x_esc_max
        empeora_saturado = x_base_max > tope and x_esc_max - x_base_max > tolerancia
        if sube_sobre_tope or empeora_saturado:
            fallas.append(
                {
                    "id": tramo.id,
                    "nombre": tramo.nombre,
                    "cls": tramo.cls,
                    "tipo": "nuevo" if sube_sobre_tope else "ya_saturado",
                    "base": round(x_base_max, 2),
                    "con_proyecto": round(x_esc_max, 2),
                }
            )
        for b in bins:
            fb, tb, te = base.flujo[i][b], base.tiempo_s[i][b], esc.tiempo_s[i][b]
            costo_base += fb * tb
            costo_esc += fb * te
            vh_base += fb * tb / SEGUNDOS_HORA / 4
            vh_esc += esc.flujo[i][b] * te / SEGUNDOS_HORA / 4
            agregado = esc.agregado[i][b] * largo_km / 4
            km_agregado += agregado
            if tramo.cls in LOCALES:
                km_local += agregado
            if tramo.cls != "motorway" and any(c in tramo.nombre.lower() for c in CORREDORES_BUS):
                vb, ve = base.velocidad[i][b], esc.velocidad[i][b]
                corredor["base"][0] += vb * largo_km
                corredor["base"][1] += largo_km
                corredor["esc"][0] += ve * largo_km
                corredor["esc"][1] += largo_km
    delta = (costo_esc / costo_base - 1) * 100 if costo_base else 0.0
    resultado = {
        "costo_social_delta_pct": round(delta, 1),
        "veh_h_adicionales": round(vh_esc - vh_base),
        "saturacion_max": round(sat_max, 2),
        "arcos_sobre_85": fallas,
        "pct_local": round(100 * km_local / km_agregado, 1) if km_agregado else 0.0,
        "vel_corredores": {
            "base": round(corredor["base"][0] / corredor["base"][1], 1) if corredor["base"][1] else None,
            "con_proyecto": round(corredor["esc"][0] / corredor["esc"][1], 1) if corredor["esc"][1] else None,
        },
    }
    resultado["cumple"] = delta <= criterios["costo_social_max_pct"] and not fallas
    return resultado


def area_influencia(red, spec, escenarios):
    """Tramos por donde pasan al menos `umbral_veh_h` autos del mall en algún período y escenario, dentro del radio."""
    sitio = (spec["sitio"]["lon"], spec["sitio"]["lat"])
    umbral = spec.get("umbral_veh_h", 30)
    bins = [b for h0, h1 in spec["periodos"].values() for b in range(h0 * 4, h1 * 4)]
    area = set()
    for esc in escenarios:
        for i, agregado in enumerate(esc.agregado):
            if max(agregado[b] for b in bins) >= umbral:
                area.add(i)
        # Los tramos que cierran las obras y los de sus desvíos también son parte del impacto del proyecto.
        area.update(esc.cerrados)
        area.update(i for caminos in esc.desvio_de.values() for camino in caminos for i in camino)
    dentro = sorted(i for i in area if distancia_m(red.tramos[i].medio, sitio) <= spec["area_influencia_m"])
    return dentro


def metricas(red, spec, base, esc, area):
    criterios = spec["criterios"]
    periodos = {
        nombre: metricas_periodo(red, base, esc, area, horas, criterios)
        for nombre, horas in spec["periodos"].items()
    }
    viajes = getattr(esc, "viajes_hora", {})
    punta = max(viajes.values()) if viajes else 0
    resultado = {
        "viajes_auto_punta": punta,
        "categoria_imiv": categoria_imiv(punta),
        "tramos_area": len(area),
        "periodos": periodos,
        "cumple": all(p["cumple"] for p in periodos.values()),
    }
    return resultado
