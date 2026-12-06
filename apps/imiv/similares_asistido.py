import argparse
import concurrent.futures as cf
import csv
import json
from pathlib import Path

import informes as inf
import modelo_lenguaje as ml
from informes_asistido import _json

DATOS = inf.ROOT / "apps" / "front" / "public" / "data" / "imiv"
SALIDA = inf.ROOT / "data" / "imiv" / "asistido" / "modelo_similares.csv"
INFORMES_PARALELOS = 6
CAMPOS = ("nombre", "tipo", "comuna", "superficie_m2", "usos", "veh_h_pt")
COLUMNAS = ("id", "similar", "por_que")

PROMPT = """Explicas a un urbanista por qué dos proyectos con informe de mitigación vial (IMIV) en Chile se parecen.
Recibes un proyecto y una lista de proyectos parecidos. El parecido se calculó solo con la mezcla de usos (m² por uso),
la superficie edificada y los autos en la hora punta tarde. Los nombres pueden decir el uso cuando faltan los usos.

Para cada parecido escribe una frase en español de Chile, de 25 palabras como máximo, que diga en qué se parecen
y, si importa, en qué difieren. Usa solo los datos entregados: no supongas ubicación, accesos, vías ni calidad del
proyecto. Redondea las cifras. Un dato vacío no se menciona.

Responde solo con JSON: {"parecidos": [{"id": "<id del parecido>", "por_que": "<frase>"}]}"""


def ficha(detalle: dict) -> dict:
    """Los datos de un estudio con que se calculó el parecido, más su nombre, tipo y comuna."""
    return {k: detalle.get(k) for k in CAMPOS}


def explicar(detalle: dict, id_to_detalle: dict) -> list[dict]:
    """Pide al modelo una frase por cada parecido de un estudio.

    Args:
        detalle: archivo de detalle del estudio, con `similares`.
        id_to_detalle: todos los archivos de detalle por id.

    Returns:
        Filas de `COLUMNAS`; un parecido que el modelo no explica queda fuera.
    """
    ids = [s["id"] for s in detalle["similares"]]
    entrada = {"proyecto": ficha(detalle), "parecidos": [{"id": i, **ficha(id_to_detalle[i])} for i in ids]}
    texto = ml.llamar_modelo(PROMPT, [{"type": "input_text", "text": json.dumps(entrada, ensure_ascii=False)}])
    filas = []
    for parecido in _json(texto).get("parecidos") or []:
        por_que = " ".join(str(parecido.get("por_que") or "").split())
        if parecido.get("id") in ids and por_que:
            filas.append({"id": detalle["id"], "similar": parecido["id"], "por_que": por_que})
    return filas


def main() -> None:
    """Explica los parecidos de todos los archivos de detalle y escribe `modelo_similares.csv`."""
    parser = argparse.ArgumentParser(description="Explica con el modelo de lenguaje por qué se parecen los IMIV parecidos.")
    parser.add_argument("--datos", type=Path, default=DATOS, help="Carpeta con los archivos de detalle del front")
    parser.add_argument("--salida", type=Path, default=SALIDA)
    args = parser.parse_args()
    id_to_detalle = {
        d["id"]: d for d in (json.loads(p.read_text(encoding="utf-8")) for p in sorted(args.datos.glob("*.json")) if p.name != "index.json")
    }
    con_parecidos = [d for d in id_to_detalle.values() if d.get("similares")]
    with cf.ThreadPoolExecutor(INFORMES_PARALELOS) as pool:
        filas = [f for lote in pool.map(lambda d: explicar(d, id_to_detalle), con_parecidos) for f in lote]
    args.salida.parent.mkdir(parents=True, exist_ok=True)
    with args.salida.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=COLUMNAS)
        writer.writeheader()
        writer.writerows(sorted(filas, key=lambda f: (f["id"], f["similar"])))
    pares = sum(len(d["similares"]) for d in con_parecidos)
    print(f"{args.salida.name}: {len(filas)} de {pares} parecidos explicados, de {len(con_parecidos)} estudios")


if __name__ == "__main__":
    main()
