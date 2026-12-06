"""P5 y P6: el banco de 17 proyectos de Conchalí con más y menos demanda, flujo de saturación y años de horizonte.

    python3 apps/model/validacion/banco.py [--salida banco.json]

Simula cada proyecto del banco en siete corridas: la de referencia, la demanda de hoy ×0,95 y ×1,05, el flujo de
saturación y la capacidad por clase ×1,1 y ×0,9, y el horizonte un año y dos años después del año base. Calcula:

- P5: veredictos que cambian con ±5 % de demanda de hoy, contados por proyecto y corrida.
- P6: casos en que el costo social baja cuando la red se carga más, contados por proyecto y trío de corridas.

El modelo no expone esos cambios, así que el banco los aplica a las constantes de capacidad de `red.py` y a la
demanda de cada tramo mientras dura cada corrida.
"""

import argparse
import json
import sys
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import red  # noqa: E402
from servidor import AQUI, Modelo  # noqa: E402
from zona import cargar_zona  # noqa: E402

ZONA = "conchali"
# Sitios del banco: el punto de la demo y siete celdas de 250 m de Conchalí elegidas al azar una vez.
SITIO_A_PUNTO = {
    "demo": (-70.6952, -33.3670),
    "celda0": (-70.677398, -33.372482),
    "celda1": (-70.658570, -33.397360),
    "celda2": (-70.677398, -33.386052),
    "celda3": (-70.693536, -33.367959),
    "celda4": (-70.680087, -33.383790),
    "celda5": (-70.674708, -33.374744),
    "celda6": (-70.658570, -33.383790),
}
SITIO_A_TIPOS = {
    "demo": ("mall", "clinica", "colegio", "residencial"),
    "celda0": ("clinica", "mall"),
    "celda1": ("colegio", "mall"),
    "celda2": ("residencial", "mall"),
    "celda3": ("mall",),
    "celda4": ("clinica", "mall"),
    "celda5": ("colegio", "mall"),
    "celda6": ("residencial", "mall"),
}
# Mitad del ancho del terreno, en grados: unos 150 × 90 m.
MEDIO_LADO_TERRENO_GRADOS = 0.0008
# Un costo que baja menos que esto, en puntos porcentuales, no cuenta en P6.
TOLERANCIA_P6_PUNTOS = 0.1
DECIMALES = 2


@dataclass(frozen=True)
class Corrida:
    """Una corrida del banco: factores sobre la demanda de hoy y sobre la capacidad, y año de horizonte."""

    nombre: str
    factor_demanda: float
    factor_saturacion: float
    horizonte: int


REFERENCIA = Corrida("referencia", 1.0, 1.0, red.ANO_BASE)
CORRIDAS = (
    REFERENCIA,
    Corrida("demanda_-5", 0.95, 1.0, red.ANO_BASE),
    Corrida("demanda_+5", 1.05, 1.0, red.ANO_BASE),
    Corrida("saturacion_+10", 1.0, 1.1, red.ANO_BASE),
    Corrida("saturacion_-10", 1.0, 0.9, red.ANO_BASE),
    Corrida("horizonte_+1", 1.0, 1.0, red.ANO_BASE + 1),
    Corrida("horizonte_+2", 1.0, 1.0, red.ANO_BASE + 2),
)
CORRIDAS_P5 = ("demanda_-5", "demanda_+5")
# Tríos de corridas ordenados de menos a más carga de la red.
TRIO_A_CORRIDAS = {
    "demanda": ("demanda_-5", "referencia", "demanda_+5"),
    "saturacion": ("saturacion_+10", "referencia", "saturacion_-10"),
    "horizonte": ("referencia", "horizonte_+1", "horizonte_+2"),
}
META_P5 = 2
META_P6 = 0


@contextmanager
def red_perturbada(factor_demanda, factor_saturacion):
    """Multiplica la demanda de hoy de cada tramo y la capacidad de `red.py` mientras dura el bloque.

    Args:
        factor_demanda: factor sobre el flujo de `network.json` de cada tramo.
        factor_saturacion: factor sobre el flujo de saturación por pista y la capacidad por clase.

    Returns:
        Un administrador de contexto que deja `red.py` como estaba al salir.
    """
    saturacion, clase_a_capacidad, iniciar = red.SATURACION_PISTA, dict(red.CAP_PISTA), red.Tramo.__init__
    factor_corrida = factor_demanda

    def iniciar_perturbado(tramo, raw, plan=None, factor_demanda=1.0):
        iniciar(tramo, raw, plan, factor_demanda * factor_corrida)

    red.SATURACION_PISTA = saturacion * factor_saturacion
    red.CAP_PISTA.update({clase: capacidad * factor_saturacion for clase, capacidad in clase_a_capacidad.items()})
    red.Tramo.__init__ = iniciar_perturbado
    try:
        yield
    finally:
        red.SATURACION_PISTA = saturacion
        red.CAP_PISTA.update(clase_a_capacidad)
        red.Tramo.__init__ = iniciar


def _terreno(lon, lat):
    d = MEDIO_LADO_TERRENO_GRADOS
    return [[lon - d, lat + d / 2], [lon + d, lat + d / 2], [lon + d, lat - d / 2], [lon - d, lat - d / 2]]


def simular_banco(modelo, horizonte):
    """Simula los proyectos del banco en un año de horizonte.

    Args:
        modelo: el `Modelo` de la zona, cargado con la perturbación de la corrida.
        horizonte: año de evaluación.

    Returns:
        Diccionario proyecto -> {"cumple", "costo_max_pct", "segundos"}, o {"error"} si el modelo no pudo simularlo.
    """
    proyecto_a_resultado = {}
    for sitio, (lon, lat) in SITIO_A_PUNTO.items():
        for tipo in SITIO_A_TIPOS[sitio]:
            pedido = {"tipo": tipo, "poligono": _terreno(lon, lat), "caracteristicas": {}, "horizonte": horizonte}
            try:
                respuesta = modelo.proyecto(pedido)
            except ValueError as error:
                proyecto_a_resultado[f"{sitio}-{tipo}"] = {"error": str(error)}
                continue
            metricas = respuesta["metricas"]
            proyecto_a_resultado[f"{sitio}-{tipo}"] = {
                "cumple": metricas["cumple"],
                "costo_max_pct": round(max(p["costo_social_delta_pct"] for p in metricas["periodos"].values()), DECIMALES),
                "segundos": respuesta["segundos"],
            }
    return proyecto_a_resultado


def correr(zona):
    """Simula el banco en todas las corridas, cargando el modelo una vez por par de factores.

    Args:
        zona: la `Zona` del banco.

    Returns:
        Diccionario nombre de corrida -> resultado de `simular_banco`.
    """
    factores_a_corridas = {}
    for corrida in CORRIDAS:
        factores_a_corridas.setdefault((corrida.factor_demanda, corrida.factor_saturacion), []).append(corrida)
    corrida_a_resultados = {}
    for (factor_demanda, factor_saturacion), corridas in factores_a_corridas.items():
        with red_perturbada(factor_demanda, factor_saturacion):
            modelo = Modelo(zona, AQUI / "tipologias.json")
            for corrida in corridas:
                corrida_a_resultados[corrida.nombre] = simular_banco(modelo, corrida.horizonte)
                print(f"{corrida.nombre}: {sum(r.get('cumple', False) for r in corrida_a_resultados[corrida.nombre].values())} "
                      f"de {len(corrida_a_resultados[corrida.nombre])} cumplen", flush=True)
    return corrida_a_resultados


def puntuar(corrida_a_resultados):
    """P5 y P6 de las corridas.

    Args:
        corrida_a_resultados: el resultado de `correr`.

    Returns:
        Diccionario con P5 (veredictos que cambian contra la referencia) y P6 (casos en que el costo baja con más
        carga), cada uno con su meta y la lista de casos, y los proyectos que alguna corrida no pudo simular.
    """
    proyectos = [p for p in corrida_a_resultados[REFERENCIA.nombre]
                 if all("error" not in resultados[p] for resultados in corrida_a_resultados.values())]
    referencia = corrida_a_resultados[REFERENCIA.nombre]
    cambios = [{"proyecto": p, "corrida": c, "cumple_referencia": referencia[p]["cumple"]}
               for c in CORRIDAS_P5 for p in proyectos if corrida_a_resultados[c][p]["cumple"] != referencia[p]["cumple"]]
    violaciones = []
    for p in proyectos:
        for trio, corridas in TRIO_A_CORRIDAS.items():
            costos = [corrida_a_resultados[c][p]["costo_max_pct"] for c in corridas]
            if any(antes > despues + TOLERANCIA_P6_PUNTOS for antes, despues in zip(costos, costos[1:])):
                violaciones.append({"proyecto": p, "trio": trio, "costos_pct": dict(zip(corridas, costos))})
    return {
        "proyectos": len(proyectos),
        "cumplen_referencia": sum(referencia[p]["cumple"] for p in proyectos),
        "P5": {"cambios": len(cambios), "meta": META_P5, "casos": cambios},
        "P6": {"violaciones": len(violaciones), "meta": META_P6, "casos": violaciones},
        "sin_simular": sorted({p for resultados in corrida_a_resultados.values() for p, r in resultados.items() if "error" in r}),
        "segundos_max": max(r["segundos"] for resultados in corrida_a_resultados.values() for r in resultados.values() if "segundos" in r),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--salida", type=Path, default=Path("banco.json"))
    args = parser.parse_args()

    corrida_a_resultados = correr(cargar_zona(ZONA))
    resumen = puntuar(corrida_a_resultados)
    args.salida.write_text(json.dumps({"resumen": resumen, "corridas": corrida_a_resultados}, ensure_ascii=False, indent=1))
    print()
    print(f"Referencia: {resumen['cumplen_referencia']} de {resumen['proyectos']} proyectos cumplen")
    print(f"P5  {resumen['P5']['cambios']} veredictos cambian con ±5 % de demanda (meta ≤ {META_P5}): "
          f"{[(c['proyecto'], c['corrida']) for c in resumen['P5']['casos']]}")
    print(f"P6  {resumen['P6']['violaciones']} casos en que el costo baja con más carga (meta {META_P6}):")
    for v in resumen["P6"]["casos"]:
        print(f"    {v['proyecto']:22s} {v['trio']:10s} {v['costos_pct']}")
    print(f"Sin simular: {resumen['sin_simular']}; pedido más lento {resumen['segundos_max']} s")


if __name__ == "__main__":
    main()
