"""Comparación de accesos: cuánta cola extra aporta cada acceso por grupo de calles."""

from indicadores.desvio_local import GRUPOS, CLASE_A_GRUPO

TOLERANCIA_COLA_M = 15
GRUPO_A_NOMBRE = {
    "autopista": "la autopista",
    "troncal": "avenidas troncales",
    "colectora": "colectoras",
    "local": "calles de barrio",
}


def cola_por_grupo(red, tramos_cola):
    """Cola extra de metros por grupo de calles, sobre la situación base.

    Args:
        red: la red del modelo.
        tramos_cola: los tramos con cola, como los devuelve `colas.calcular`.

    Returns:
        Dict con los cuatro grupos de `GRUPOS` y la suma de cola extra (`cola_max_m` menos
        `cola_max_base_m`, sin negativos) de cada grupo.
    """
    metros = dict.fromkeys(GRUPOS, 0)
    for tramo in tramos_cola:
        i = red.por_id[tramo["id"]]
        extra = max(0, tramo["cola_max_m"] - tramo["cola_max_base_m"])
        grupo = CLASE_A_GRUPO.get(red.tramos[i].cls, "colectora")
        metros[grupo] += extra
    return metros


def peor_cola(red, tramos_cola):
    """El tramo con la mayor cola extra sobre la base.

    Args:
        red: la red del modelo.
        tramos_cola: los tramos con cola, como los devuelve `colas.calcular`.

    Returns:
        `{"nombre", "metros", "grupo"}` del tramo con más cola extra, o None si no hay tramos con cola.
    """
    mejor = None
    for tramo in tramos_cola:
        i = red.por_id[tramo["id"]]
        extra = max(0, tramo["cola_max_m"] - tramo["cola_max_base_m"])
        if mejor is None or extra > mejor["metros"]:
            grupo = CLASE_A_GRUPO.get(red.tramos[i].cls, "colectora")
            mejor = {"nombre": tramo["nombre"], "metros": extra, "grupo": grupo}
    return mejor


def _nombre_grupos(grupos):
    return ", ".join(GRUPO_A_NOMBRE[g] for g in grupos)


def veredicto(referencia, otro):
    """Compara la cola extra de un acceso con la del acceso de referencia.

    Args:
        referencia: el dict `cola_m` del acceso de referencia.
        otro: el dict `cola_m` del acceso a comparar.

    Returns:
        `{"clase", "texto"}`: "igual", "alivia", "empeora" o "traslada", con una frase corta.
    """
    total_referencia = sum(referencia.values())
    total_otro = sum(otro.values())
    cambio_total = total_otro - total_referencia
    bajos = {g: otro[g] - referencia[g] for g in GRUPOS if otro[g] - referencia[g] < -TOLERANCIA_COLA_M}
    altos = {g: otro[g] - referencia[g] for g in GRUPOS if otro[g] - referencia[g] > TOLERANCIA_COLA_M}
    if bajos and altos:
        bajada = sum(-d for d in bajos.values())
        subida = sum(d for d in altos.values())
        texto = f"Saca {bajada} m de cola de {_nombre_grupos(bajos)} y agrega {subida} m en {_nombre_grupos(altos)}."
        return {"clase": "traslada", "texto": texto}
    if not bajos and not altos:
        return {"clase": "igual", "texto": "La cola total queda igual que con el acceso actual."}
    if cambio_total < -TOLERANCIA_COLA_M:
        return {"clase": "alivia", "texto": f"Saca {-cambio_total} m de cola en total."}
    if cambio_total > TOLERANCIA_COLA_M:
        return {"clase": "empeora", "texto": f"Agrega {cambio_total} m de cola en total."}
    return {"clase": "igual", "texto": "La cola total queda igual que con el acceso actual."}
