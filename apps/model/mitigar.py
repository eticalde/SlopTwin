import copy

from metricas import metricas
from simular import Escenario

PCT_SEMAFORO = 15


HOLGURA_CRUCE = 0.7


def proponer(red, esc, fallas, ya_tocados, bins):
    """Una ronda de medidas para los tramos que no cumplen.

    Verde extra solo donde las calles que cruzan tienen holgura; una pista más en los enlaces.
    Lo que no tiene medida posible queda para justificar con medidas de gestión (art. 3.6.11).
    """
    semaforos, enlaces, sin_medida = [], [], []
    for falla in fallas:
        i = red.por_id[falla["id"]]
        tramo = red.tramos[i]
        if tramo.id in ya_tocados:
            continue
        if tramo.cls == "link":
            enlaces.append(tramo.id)
            continue
        cruces = esc.cruces(i)
        holgura = all(max(esc.x[j][b] for b in bins) <= HOLGURA_CRUCE for j in cruces)
        if tramo.cls != "motorway" and cruces and holgura:
            semaforos.append(tramo.id)
        else:
            sin_medida.append(falla)
    medidas = []
    if semaforos:
        medidas.append({"tipo": "editar_semaforo", "tramos": semaforos, "capacidad_pct": PCT_SEMAFORO, "motivo": "Más verde para los tramos que pasan el 85 %"})
    if enlaces:
        medidas.append({"tipo": "editar_tramo", "tramos": enlaces, "pistas": 1, "motivo": "Ensanchar los enlaces que pasan el 85 %"})
    return medidas, sin_medida


def mitigar(red, spec, base, escenario, area, rondas=4):
    """Agrega medidas hasta cumplir o hasta que no queden medidas posibles; devuelve el escenario y la historia de rondas."""
    actual = copy.deepcopy(escenario)
    tocados = set()
    historia = []
    for ronda in range(rondas + 1):
        esc = Escenario(red, spec, actual)
        resumen = metricas(red, spec, base, esc, area)
        fallas = [f for p in resumen["periodos"].values() for f in p["arcos_sobre_85"]]
        historia.append({"ronda": ronda, "cumple": resumen["cumple"], "fallas": len(fallas), "metricas": resumen})
        if resumen["cumple"] or ronda == rondas:
            break
        bins = [b for h0, h1 in spec["periodos"].values() for b in range(h0 * 4, h1 * 4)]
        medidas, sin_medida = proponer(red, esc, fallas, tocados, bins)
        historia[-1]["sin_medida"] = sin_medida
        if not medidas:
            break
        for m in medidas:
            tocados.update(m["tramos"])
        actual["intervenciones"].extend(medidas)
    return actual, esc, historia
