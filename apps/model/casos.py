"""Comprueba el modelo contra expedientes IMIV reales.

    python3 apps/model/casos.py

Simula cada caso de data/casos/imiv_reales.json y compara con lo que resolvió la autoridad: la categoría del
informe y si el costo social supera el tope del país en el período crítico. Termina con error si una comprobación
falla y no está anotada en `desvios_conocidos` del caso.
"""
import json
import math
import sys
from pathlib import Path

from servidor import Modelo
from zona import cargar_zona

AQUI = Path(__file__).resolve().parent
RUTA_CASOS = AQUI.parents[1] / "data" / "casos" / "imiv_reales.json"


def terreno(sitio, lado_m):
    """Cuadrado de `lado_m` centrado en `sitio`, como polígono [lon, lat]."""
    lon, lat = sitio
    dlat = lado_m / 2 / 111_320
    dlon = lado_m / 2 / (111_320 * math.cos(math.radians(lat)))
    return [[lon - dlon, lat - dlat], [lon + dlon, lat - dlat], [lon + dlon, lat + dlat], [lon - dlon, lat + dlat]]


def correr(modelo, caso):
    caracteristicas = {"superficie_m2": caso["superficie_m2"]}
    if "acceso" in caso:
        caracteristicas["acceso"] = caso["acceso"]
    pedido = {"tipo": caso["tipo"], "poligono": terreno(caso["sitio"], caso["lado_m"]), "caracteristicas": caracteristicas, "horizonte": caso["horizonte"]}
    respuesta = modelo.proyecto(pedido)
    metricas = respuesta["metricas"]
    costo = metricas["periodos"][caso["periodo"]]["costo_social_delta_pct"]
    tope = respuesta["criterios"]["costo_social_max_pct"]
    return {
        "veh_h": metricas["viajes_auto_punta"],
        "costo_social_pct": costo,
        "veredicto": metricas["veredicto"],
        "categoria": metricas["categoria_imiv"],
        "costo_sobre_tope": costo > tope,
    }


def main():
    casos = json.loads(RUTA_CASOS.read_text())["casos"]
    modelos = {}
    fallas = 0
    for caso in casos:
        if caso["zona"] not in modelos:
            modelos[caso["zona"]] = Modelo(cargar_zona(caso["zona"]), AQUI / "tipologias.json")
        resultado = correr(modelos[caso["zona"]], caso)
        oficial = caso["oficial"]
        print(f"\n{caso['nombre']} ({caso['periodo']}, {caso['horizonte']})")
        print(f"  oficial: {oficial['resolucion']}; {oficial['veh_h']} veh/h; costo social {oficial['costo_social_pct']} %")
        print(f"  modelo:  {resultado['veredicto']}; {resultado['veh_h']} veh/h; costo social {resultado['costo_social_pct']} %")
        for regla, esperado in caso["esperado"].items():
            if resultado[regla] == esperado:
                print(f"  ok {regla}: {esperado}")
                continue
            desvio = caso.get("desvios_conocidos", {}).get(regla)
            if desvio:
                print(f"  DESVÍO {regla}: esperado {esperado}, modelo {resultado[regla]}. {desvio}")
                continue
            fallas += 1
            print(f"  FALLA {regla}: esperado {esperado}, modelo {resultado[regla]}")
    print(f"\n{'Todas las comprobaciones pasan' if not fallas else f'{fallas} comprobaciones fallan'}")
    sys.exit(1 if fallas else 0)


if __name__ == "__main__":
    main()
