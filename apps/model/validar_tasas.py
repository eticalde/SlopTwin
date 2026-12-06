"""Compara las tasas del DS 30 que usa el gemelo con los flujos inducidos que declaran los IMIV de data/imiv/.

Uso: python3 apps/model/validar_tasas.py [--asistido data/imiv/asistido] [--salida validacion.csv]
"""

import argparse
import csv
import json
import statistics
from pathlib import Path

from normativa import cargar_perfil
from tasas_ds30 import veh_h_por_periodo

AQUI = Path(__file__).resolve().parent
CARPETA_IMIV = AQUI.parents[1] / "data" / "imiv"
# Los IMIV de data/imiv/ son de Chile.
PAIS_IMIV = "CL"
COLUMNAS_FLUJO = ("veh_h_pm", "veh_h_md", "veh_h_pt", "veh_h_sab")
# La columna de fin de semana de informes.py junta mediodía y tarde; se compara con el mayor de los dos.
COLUMNA_A_PERIODOS = {"veh_h_pm": ("PM-L",), "veh_h_md": ("PMd-L",), "veh_h_pt": ("PT-L",), "veh_h_sab": ("PMd-F", "PT-F")}
# Palabras del uso de suelo, tal como lo escriben las fichas, que identifican cada tipo del gemelo.
PALABRA_A_TIPO = {
    "viviend": "residencial",
    "residencial": "residencial",
    "departamento": "residencial",
    "educa": "colegio",
    "colegio": "colegio",
    "médic": "clinica",
    "clínic": "clinica",
    "hospital": "clinica",
    "centro comercial": "mall",
}
CUOTA_USO_DOMINANTE = 0.9


def _leer(carpeta, patron):
    informe_a_fila = {}
    for ruta in sorted(carpeta.glob(patron)):
        with ruta.open(newline="") as archivo:
            for fila in csv.DictReader(archivo):
                informe_a_fila[fila["informe"]] = fila
    return informe_a_fila


def informes_con_flujos(asistido=None):
    """Junta los informes de `informes_<zona>.csv` y, si se da, completa sus vacíos con la lectura asistida.

    Los valores de `informes.py` nunca se reemplazan: la lectura asistida solo llena campos vacíos.

    Args:
        asistido: carpeta con `modelo_informes_<zona>.csv`, o None.

    Returns:
        Lista de filas con usos y al menos un flujo inducido.
    """
    informe_a_fila = _leer(CARPETA_IMIV, "informes_*.csv")
    if asistido:
        for informe, fila in _leer(Path(asistido), "modelo_informes_*.csv").items():
            base = informe_a_fila.setdefault(informe, {})
            for campo, valor in fila.items():
                if valor and not base.get(campo):
                    base[campo] = valor
    return [f for f in informe_a_fila.values() if f.get("usos") and any(f.get(c) for c in COLUMNAS_FLUJO)]


def _tipo_del_uso(uso):
    texto = uso.lower()
    return next((tipo for palabra, tipo in PALABRA_A_TIPO.items() if palabra in texto), None)


def comparar(filas, tipos, ruta_tablas):
    """Predice con el DS 30 los flujos de cada informe de uso dominante conocido y los compara con los declarados.

    Args:
        filas: salida de `informes_con_flujos`.
        tipos: diccionario del id de tipo a su entrada de tipologias.json.
        ruta_tablas: archivo con las tablas transcritas del DS 30.

    Returns:
        Lista de comparaciones por informe y período: tipo, superficie, declarado, DS 30 y error relativo.
    """
    comparaciones = []
    for fila in filas:
        usos = json.loads(fila["usos"])
        total = sum(usos.values())
        uso, superficie = max(usos.items(), key=lambda par: par[1])
        tipo = _tipo_del_uso(uso)
        if not total or superficie / total < CUOTA_USO_DOMINANTE or tipo not in tipos or "ds30" not in tipos[tipo]:
            continue
        prediccion = veh_h_por_periodo(tipos[tipo]["ds30"], superficie, ruta_tablas)
        for columna, periodos in COLUMNA_A_PERIODOS.items():
            if not fila.get(columna):
                continue
            declarado = float(fila[columna])
            ds30 = max(prediccion[p] for p in periodos)
            comparaciones.append({
                "informe": fila["informe"],
                "tipo": tipo,
                "superficie_m2": round(superficie),
                "periodo": "/".join(periodos),
                "declarado_veh_h": declarado,
                "ds30_veh_h": round(ds30, 1),
                "error_pct": round((ds30 - declarado) / declarado * 100, 1) if declarado else None,
            })
    return comparaciones


def main():
    parser = argparse.ArgumentParser(description="Compara las tasas del DS 30 del gemelo con los flujos de los IMIV.")
    parser.add_argument("--asistido", type=Path, help="carpeta con la lectura asistida (modelo_informes_<zona>.csv)")
    parser.add_argument("--salida", type=Path, help="CSV con cada comparación")
    args = parser.parse_args()
    catalogo = json.loads((AQUI / "tipologias.json").read_text())
    tipos = {t["id"]: t for t in catalogo["tipos"]}
    comparaciones = comparar(informes_con_flujos(args.asistido), tipos, cargar_perfil(PAIS_IMIV).tablas_tasas)
    if args.salida:
        with args.salida.open("w", newline="") as archivo:
            escritor = csv.DictWriter(archivo, fieldnames=list(comparaciones[0]) if comparaciones else ["informe"])
            escritor.writeheader()
            escritor.writerows(comparaciones)
    for tipo in sorted({c["tipo"] for c in comparaciones}):
        del_tipo = [c for c in comparaciones if c["tipo"] == tipo and c["error_pct"] is not None]
        informes = {c["informe"] for c in del_tipo}
        errores = [abs(c["error_pct"]) for c in del_tipo]
        if not errores:
            print(f"{tipo}: sin flujos declarados distintos de cero")
            continue
        dentro_20 = sum(e <= 20 for e in errores)
        print(f"{tipo}: {len(informes)} informes, {len(errores)} períodos; error absoluto mediano {statistics.median(errores):.0f} %; {dentro_20} períodos dentro de ±20 %")


if __name__ == "__main__":
    main()
