import argparse
import json
import time
from pathlib import Path

from metricas import area_influencia, metricas
from mitigar import mitigar
from red import Red
from simular import Escenario

AQUI = Path(__file__).parent
DATA_FRONT = AQUI.parent / "front" / "public" / "data"


def main():
    parser = argparse.ArgumentParser(description="Simula los escenarios de una especificación y los deja para el front.")
    parser.add_argument("spec", type=Path, help="Especificación, por ejemplo escenarios/el_cortijo.json")
    parser.add_argument("--red", type=Path, default=DATA_FRONT / "network.json")
    parser.add_argument("--out", type=Path, default=DATA_FRONT)
    args = parser.parse_args()

    spec = json.loads(args.spec.read_text())
    red = Red(args.red)
    print(f"Red: {len(red.tramos)} tramos, {len(red.nodos)} nodos, {len(red.arcos)} arcos")

    base = Escenario(red, spec, {"intervenciones": []})
    inicio = time.time()
    simulados = [base if e["id"] == "base" else Escenario(red, spec, e) for e in spec["escenarios"]]
    print(f"Escenarios simulados en {time.time() - inicio:.1f} s")
    area = area_influencia(red, spec, simulados)
    print(f"Área de influencia: {len(area)} tramos")
    salida = []
    for escenario, esc in zip(spec["escenarios"], simulados):
        historia = None
        if escenario.get("mitigar"):
            escenario, esc, historia = mitigar(red, spec, base, escenario, area)
            print(f"{escenario['id']}: {len(historia) - 1} rondas de mitigación")
        resumen = metricas(red, spec, base, esc, area)
        accesos = [{"lon": red.nodos[n][0], "lat": red.nodos[n][1]} for n in esc.accesos]
        archivo = None
        if esc is not base:
            archivo = f"scenarios/{escenario['id']}/network.json"
            destino = args.out / archivo
            destino.parent.mkdir(parents=True, exist_ok=True)
            destino.write_text(json.dumps(esc.overlay(), separators=(",", ":"), ensure_ascii=False))
        entrada = {**escenario, "archivo": archivo, "accesos": accesos, "metricas": resumen}
        if historia:
            entrada["rondas"] = [{k: v for k, v in h.items() if k != "metricas"} | {"periodos": {n: {"costo_social_delta_pct": p["costo_social_delta_pct"], "fallas": len(p["arcos_sobre_85"])} for n, p in h["metricas"]["periodos"].items()}} for h in historia]
        salida.append(entrada)
        estado = "cumple" if resumen["cumple"] else "no cumple"
        print(f"{escenario['id']}: {resumen['viajes_auto_punta']} veh/h en la punta, {estado}")
        for nombre, p in resumen["periodos"].items():
            print(
                f"  {nombre}: costo social {p['costo_social_delta_pct']:+.1f} %, saturación máx. {p['saturacion_max']},"
                f" {len(p['arcos_sobre_85'])} tramos sobre el tope, {p['pct_local']} % por calles locales"
            )

    indice = {
        "proyecto": spec["proyecto"],
        "sitio": spec["sitio"],
        "periodos": spec["periodos"],
        "area_influencia_m": spec["area_influencia_m"],
        "area_influencia": [red.tramos[i].id for i in area],
        "criterios": spec["criterios"],
        "supuestos": spec.get("supuestos", []),
        "escenarios": salida,
    }
    (args.out / "scenarios.json").write_text(json.dumps(indice, indent=2, ensure_ascii=False))
    print(f"Escrito {args.out / 'scenarios.json'}")


if __name__ == "__main__":
    main()
