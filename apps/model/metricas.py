from red import LOCALES, distancia_m

CORREDORES_BUS = ("independencia", "américo vespucio")
# Calles con más autos del proyecto que se listan por período, junto a los tramos sobre el 85 %.
CALLES_PROYECTO_MAX = 10
# Supuesto: un tramo cuenta contra el proyecto solo si el proyecto (sus viajes y lo que desvían sus obras) es al menos
# esta parte del flujo del tramo en el período; con menos, el cambio de saturación es del orden del error del modelo.
CUOTA_PROYECTO_MIN = 0.05
# Supuesto: un tramo que queda a menos de esto del tope del 85 % está en el límite: se informa aparte y no decide solo
# el veredicto, porque el error del modelo en el grado de saturación es mayor que esa distancia.
BANDA_LIMITE = 0.02
# Un tramo que lleva más de esta parte del aumento del costo social domina el resultado.
CUOTA_TRAMO_DOMINANTE = 0.5
# Supuesto: bajo estos autos en la hora punta, el costo social del modelo no se compara con el IMP de un IMIV, que sale
# de modelar la red local y sus cruces (en los IMIV de Conchalí, el modelo da 1,5 a 2,3 puntos menos).
PROYECTO_CHICO_VEH_H = 300
SEGUNDOS_HORA = 3600


def calles_con_proyecto(calle_a_fila):
    """Las calles con más autos del proyecto en la punta, con el mayor aumento de saturación de sus tramos.

    Args:
        calle_a_fila: por nombre de calle, `{"nombre", "veh_h", "delta_x"}` con los máximos de sus tramos.

    Returns:
        Hasta CALLES_PROYECTO_MAX calles con al menos un auto del proyecto, de la más cargada a la menos.
    """
    filas = sorted(calle_a_fila.values(), key=lambda f: -f["veh_h"])[:CALLES_PROYECTO_MAX]
    return [
        {"nombre": f["nombre"], "veh_h_proyecto": round(f["veh_h"]), "delta_saturacion_pp": round(100 * f["delta_x"], 1)}
        for f in filas
        if f["veh_h"] >= 1
    ]


def categoria_imiv(veh_h):
    if veh_h < 20:
        return "Sin IMIV"
    if veh_h <= 80:
        return "Básico"
    if veh_h <= 250:
        return "Intermedio"
    return "Mayor"


def falla_de_tramo(tramo, x_base_max, x_esc_max, cuota_proyecto, tope, tolerancia):
    """Si el tramo no cumple el criterio de saturación y de qué forma.

    Cuenta contra el proyecto solo si el proyecto es al menos CUOTA_PROYECTO_MIN de su flujo y la saturación sube más que
    la tolerancia. Entonces es `nuevo` si pasa sobre el tope, `ya_saturado` si ya estaba sobre él y `bajo_tope` si queda
    justo bajo él, dentro de BANDA_LIMITE.

    Args:
        tramo: el tramo de la red.
        x_base_max: mayor grado de saturación del período sin proyecto.
        x_esc_max: mayor grado de saturación del período con proyecto.
        cuota_proyecto: parte del flujo del tramo en el período que pone el proyecto.
        tope: grado de saturación máximo del criterio.
        tolerancia: aumento permitido sobre un tramo ya saturado.

    Returns:
        La falla, con `en_limite` si queda a menos de BANDA_LIMITE del tope, o None si el tramo cumple.
    """
    if cuota_proyecto < CUOTA_PROYECTO_MIN or x_esc_max - x_base_max <= tolerancia:
        return None
    sobre_tope = x_esc_max > tope
    en_limite = abs(x_esc_max - tope) <= BANDA_LIMITE
    if not (sobre_tope or en_limite):
        return None
    tipo = "ya_saturado" if x_base_max > tope else "nuevo" if sobre_tope else "bajo_tope"
    falla = {
        "id": tramo.id,
        "nombre": tramo.nombre,
        "cls": tramo.cls,
        "tipo": tipo,
        "base": round(x_base_max, 2),
        "con_proyecto": round(x_esc_max, 2),
        "cuota_proyecto_pct": round(100 * cuota_proyecto, 1),
        "en_limite": en_limite,
    }
    return falla


def tramo_dominante(red, tramo_a_aumento):
    """El tramo que lleva la mayor parte del aumento del costo social del período.

    Args:
        red: la red del modelo.
        tramo_a_aumento: segundos que suma cada tramo al costo social del período.

    Returns:
        `id`, `nombre` y `cuota_pct` (su parte de la suma de los aumentos positivos), o None si nada aumenta.
    """
    positivos = {i: v for i, v in tramo_a_aumento.items() if v > 0}
    if not positivos:
        return None
    i = max(positivos, key=positivos.get)
    return {"id": red.tramos[i].id, "nombre": red.tramos[i].nombre or "calle sin nombre", "cuota_pct": round(100 * positivos[i] / sum(positivos.values()), 1)}


def metricas_periodo(red, base, esc, area, horas, criterios):
    bins = range(horas[0] * 4, horas[1] * 4)
    costo_base = costo_esc = 0.0
    vh_base = vh_esc = 0.0
    km_agregado = km_local = 0.0
    corredor = {"base": [0.0, 0.0], "esc": [0.0, 0.0]}
    fallas, en_limite = [], []
    calle_a_fila = {}
    tramo_a_aumento = {}
    sat_max = 0.0
    tope = criterios["saturacion_max"]
    tolerancia = criterios["tolerancia_sobre_tope"]
    for i in area:
        tramo = red.tramos[i]
        largo_km = tramo.largo / 1000
        x_base_max = max(base.x[i][b] for b in bins)
        x_esc_max = max(esc.x[i][b] for b in bins)
        sat_max = max(sat_max, x_esc_max)
        # Los tramos sin nombre (casi siempre ramales) no son una calle que se pueda nombrar en la lista.
        if tramo.nombre:
            fila = calle_a_fila.setdefault(tramo.nombre, {"nombre": tramo.nombre, "veh_h": 0.0, "delta_x": 0.0})
            fila["veh_h"] = max(fila["veh_h"], max(esc.agregado[i][b] for b in bins))
            fila["delta_x"] = max(fila["delta_x"], x_esc_max - x_base_max)
        demanda = sum(esc.demanda[i][b] for b in bins)
        del_proyecto = sum(esc.agregado[i][b] + esc.desviado[i][b] for b in bins)
        cuota_proyecto = del_proyecto / demanda if demanda else 0.0
        falla = falla_de_tramo(tramo, x_base_max, x_esc_max, cuota_proyecto, tope, tolerancia)
        if falla:
            (en_limite if falla["en_limite"] else fallas).append(falla)
        aumento = 0.0
        for b in bins:
            fb, tb, te = base.flujo[i][b], base.tiempo_s[i][b], esc.tiempo_s[i][b]
            costo_base += fb * tb
            costo_esc += fb * te
            aumento += fb * (te - tb)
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
        tramo_a_aumento[i] = aumento
    delta = (costo_esc / costo_base - 1) * 100 if costo_base else 0.0
    dominante = tramo_dominante(red, tramo_a_aumento)
    resultado = {
        "costo_social_delta_pct": round(delta, 1),
        "tramo_dominante": dominante,
        "un_tramo_domina": bool(dominante and dominante["cuota_pct"] > 100 * CUOTA_TRAMO_DOMINANTE),
        "veh_h_adicionales": round(vh_esc - vh_base),
        "saturacion_max": round(sat_max, 2),
        "arcos_sobre_85": fallas,
        "arcos_limite": en_limite,
        "calles_proyecto": calles_con_proyecto(calle_a_fila),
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
    cumple = all(p["cumple"] for p in periodos.values())
    limite = any(p["arcos_limite"] for p in periodos.values())
    resultado = {
        "viajes_auto_punta": punta,
        "categoria_imiv": categoria_imiv(punta),
        "tramos_area": len(area),
        "periodos": periodos,
        "cumple": cumple,
        "veredicto": "no cumple" if not cumple else "en el límite" if limite else "cumple",
        # DS 30 art. 3.6.11 b: si el costo social cumple y solo falla la saturación de arcos, y no es factible bajarla
        # con obras, bastan medidas de gestión (controladores, cámaras, integración a la UOCT). No cambia `veredicto`.
        "admite_medidas_gestion": not cumple and all(p["costo_social_delta_pct"] <= criterios["costo_social_max_pct"] for p in periodos.values()),
        "un_tramo_domina": any(p["un_tramo_domina"] for p in periodos.values()),
        "costo_comparable_imp": punta >= PROYECTO_CHICO_VEH_H,
    }
    return resultado
