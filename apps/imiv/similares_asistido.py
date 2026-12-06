import argparse
import concurrent.futures as cf
import csv
import json
import re
from pathlib import Path

import informes as inf
import modelo_lenguaje as ml

DATOS = inf.ROOT / "apps" / "front" / "public" / "data" / "imiv"
SALIDA = inf.ROOT / "data" / "imiv" / "asistido" / "modelo_similares.csv"
INFORMES_PARALELOS = 6
CAMPOS = ("nombre", "tipo", "comuna", "superficie_m2", "usos", "veh_h_pt")
COLUMNAS = ("id", "similar", "por_que")
ID_ESTUDIO = re.compile(r"^[a-z0-9-]+$")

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


def _json(texto: str) -> dict:
    """Objeto JSON de la salida del modelo, o vacío si no se puede leer."""
    inicio, fin = texto.find("{"), texto.rfind("}")
    try:
        objeto = json.loads(texto[inicio:fin + 1]) if 0 <= inicio < fin else {}
    except json.JSONDecodeError:
        return {}
    return objeto if isinstance(objeto, dict) else {}


def explicar_pares(proyecto: dict, parecidos: list[dict]) -> dict[str, str]:
    """Pide al modelo una frase por cada parecido de un proyecto.

    Args:
        proyecto: datos del proyecto, con los campos de `CAMPOS` que tenga.
        parecidos: archivos de detalle de sus parecidos.

    Returns:
        Id de cada parecido a su frase; el que el modelo no explica queda fuera.
    """
    ids = [p["id"] for p in parecidos]
    entrada = {"proyecto": proyecto, "parecidos": [{"id": p["id"], **ficha(p)} for p in parecidos]}
    texto = ml.llamar_modelo(PROMPT, [{"type": "input_text", "text": json.dumps(entrada, ensure_ascii=False)}])
    id_to_frase = {}
    for parecido in _json(texto).get("parecidos") or []:
        por_que = " ".join(str(parecido.get("por_que") or "").split())
        if parecido.get("id") in ids and por_que:
            id_to_frase[parecido["id"]] = por_que
    return id_to_frase


def leer_detalle(estudio: str, datos: Path = DATOS) -> dict:
    """Archivo de detalle de un estudio; lanza ValueError si el id no es de un estudio publicado."""
    ruta = datos / f"{estudio}.json"
    if not ID_ESTUDIO.match(estudio) or not ruta.is_file():
        raise ValueError(f"No hay un estudio {estudio!r}")
    return json.loads(ruta.read_text(encoding="utf-8"))


def explicar(detalle: dict, id_to_detalle: dict) -> list[dict]:
    """Filas de `COLUMNAS` con la frase de cada parecido de un estudio publicado."""
    parecidos = [id_to_detalle[s["id"]] for s in detalle["similares"]]
    id_to_frase = explicar_pares(ficha(detalle), parecidos)
    return [{"id": detalle["id"], "similar": i, "por_que": f} for i, f in id_to_frase.items()]


def main() -> None:
    """Explica los parecidos de todos los archivos de detalle y escribe `modelo_similares.csv`."""
    parser = argparse.ArgumentParser(description="Explica con el modelo de lenguaje por qué se parecen los IMIV parecidos.")
    parser.add_argument("--datos", type=Path, default=DATOS, help="Carpeta con los archivos de detalle del front")
    parser.add_argument("--salida", type=Path, default=SALIDA)
    args = parser.parse_args()
    id_to_detalle = {
        d["id"]: d for d in (json.loads(p.read_text(encoding="utf-8")) for p in sorted(args.datos.glob("*.json")) if p.name not in ("index.json", "vectores.json"))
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
