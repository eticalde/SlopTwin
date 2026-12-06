import copy

from metricas import metricas
from red import LOCALES
from simular import Escenario

PCT_SEMAFORO = 15


HOLGURA_CRUCE = 0.7


def proponer(red, esc, fallas, ya_tocados, bins, ensanchar=False):
    """Una ronda de medidas para los tramos que no cumplen.

    Verde extra solo donde las calles que cruzan tienen holgura; una pista más en los enlaces.
    Con ensanchar, los demás tramos reciben una pista más, salvo autopistas y calles locales (ahí no se ensancha un pasaje).
    Lo que no tiene medida posible queda para justificar con medidas de gestión (art. 3.6.11).
    """
    semaforos, enlaces, ensanches, sin_medida = [], [], [], []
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
        elif ensanchar and tramo.cls != "motorway" and tramo.cls not in LOCALES:
            ensanches.append(tramo.id)
        else:
            sin_medida.append(falla)
    medidas = []
    if semaforos:
        medidas.append({"tipo": "editar_semaforo", "obra": "reprogramacion", "tramos": semaforos, "capacidad_pct": PCT_SEMAFORO, "motivo": "Reprogramar semáforos para dar más verde"})
    if enlaces:
        medidas.append({"tipo": "editar_tramo", "obra": "pista", "tramos": enlaces, "pistas": 1, "motivo": "Pista adicional en enlaces"})
    if ensanches:
        medidas.append({"tipo": "editar_tramo", "obra": "ensanche", "tramos": ensanches, "pistas": 1, "motivo": "Ensanche de calzada, una pista más"})
    return medidas, sin_medida


def mitigar(red, spec, base, escenario, area, rondas=4, ensanchar=False):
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
        medidas, sin_medida = proponer(red, esc, fallas, tocados, bins, ensanchar)
        historia[-1]["sin_medida"] = sin_medida
        if not medidas:
            break
        for m in medidas:
            tocados.update(m["tramos"])
        actual["intervenciones"].extend(medidas)
    return actual, esc, historia
