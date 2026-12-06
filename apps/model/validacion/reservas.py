"""Simula los IMIV de data/imiv/ con el modelo de su zona y compara el resultado con lo que declara cada informe.

    python3 apps/model/validacion/reservas.py --asistido data/imiv/asistido [--punto catalogo] [--salida reservas.json]

Ningún dato de estos informes entra a la calibración del modelo, salvo Plaza Premium, que se usó para elegir el
modelo y por eso solo cuenta en P4. Cada informe se simula como un terreno chico en el punto que imprime el informe
(o el del catálogo si no lo trae), con el tipo de uso que declara, en su año de corte. Calcula:

- P2: informes no rechazados que cumplen en el modelo.
- P3: informes con impacto en el costo social (IMP) sobre el límite que el modelo detecta, y falsas alarmas.
- P4: Plaza Premium V3 cumple el costo social en la punta tarde y V2 no.
- S1 y S2: sesgo, error absoluto medio y correlación de Spearman entre el mayor IMP y el mayor costo del modelo.
"""

import argparse
import csv
import json
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from red import ANO_BASE  # noqa: E402
from servidor import AQUI, Modelo  # noqa: E402
from zona import RAIZ, cargar_zona  # noqa: E402

CARPETA_IMIV = RAIZ / "data" / "imiv"
ZONAS = ("conchali", "santa-lucia", "el-cortijo")
RESOLUCION_RECHAZADO = "rechazado"
PUNTO_INFORME = "informe"
PUNTO_CATALOGO = "catalogo"
# Mitad del ancho del terreno, en grados: unos 150 × 90 m, más chico que cualquier manzana de las zonas.
MEDIO_LADO_TERRENO_GRADOS = 0.0008
# Hora del perfil del tipo con que se comparan los autos que declara el informe en cada período.
PERIODO_A_HORA = {"pm": 7, "md": 13, "pt": 18}
# Los colegios declaran su punta en la mañana, que es la que fija su tamaño.
TIPO_A_PERIODO_TAMANO = {"colegio": "pm"}
# Nombres de período de los informes, en mayúsculas, y el período del modelo al que corresponden.
PERIODO_INFORME_A_MODELO = {
    "PM": "PM-L", "PML": "PM-L", "PM-L": "PM-L", "PUNTA MAÑANA": "PM-L",
    "PT": "PT-L", "PTL": "PT-L", "PT-L": "PT-L", "PUNTA TARDE": "PT-L",
    "MD": "PMd-L", "PMD": "PMd-L", "PMD-F": "PMd-L",
}
CAMPOS_ASISTIDOS = ("superficie_m2", "usos", "veh_h_pm", "veh_h_md", "veh_h_pt", "impacto_max_pct", "impacto_max_periodo",
                    "impacto_max_corte", "estado", "resolucion")
TIPO_POR_DEFECTO = "residencial"
USO_VIVIENDA = "Vivienda"
# Tipo del modelo de los informes que no son vivienda, decidido a mano con sus usos y su nombre. None: el informe no
# se simula, porque ningún tipo del modelo se le parece, mueve menos de 20 autos por hora o repite otro informe.
INFORME_A_TIPO = {
    "2023-06-15_IMIV_Mayor_Colegios_Hellens_y_San_Martin_-_DESISTIDO": "colegio",
    "2024-03-18_IMIV_Mayor_Colegios_Hellens_College_y_San_Martin": "colegio",
    "2023-08-11_IMIV_Plaza_Premium_Panamericana": "mall",
    "2025-01-03_IMIV_Plaza_Premium_Panamericana_V3": "mall",
    "2022-09-08_IMIV_Basico_Uni_Kitchens_Independencia": None,
    "2025-03-25_IMIV_Centro_de_Bodegas_Puente_Verde": None,
    "2024-10-07_IMIV_Edificio_San_Francisco": "mall",
    "2024-11-25_IMIV_Campus_Urbano_Santa_Lucia": "mall",
    "2023-02-13_IMIV_Mayor_Colegio_Pedro_de_Valdivia_Educacion_Media": "colegio",
    "2023-02-15_IMIV_Mayor_Ampliacion_Colegio_Pedro_de_Valdivia_Ensenanza_Pre-Basica_y": "colegio",
    "2024-11-15_IMIV_Local_anexo_Colegio_Santa_Maria_de_Santiago": "colegio",
    "2023-02-23_IMIV_Basico_Jardin_Infantil_Catedral": "jardin",
    "2022-11-07_IMIV_Basico_Local_Comercial_Vicuna_Mackenna_923": None,
    "2022-12-19_IMIV_Basico_Rondizonni_Wood": None,
    "2022-10-04_IMIV_Basico_Edificio_Eleuterio_Ramirez": None,
    "2024-02-16_IMIV_1_y_2_Juzgados_de_Letras_del_Trabajo_y_Juzgado_de_Cobranza_Labora": None,
    # El catálogo los ubica fuera de la red de Santa Lucía: Av. Carlos Valdovinos y Bascuñán Guerrero.
    "2023-05-26_IMIV_Mayor_Proyecto_Carlos_Valdovinos": None,
    "2025-06-09_IMIV_Centro_Comercial_Outlet_Meiggs": None,
    # El mismo informe que el de 2024-07-19.
    "2024-06-12_IMIV_Intermedio_Edificio_Miraflores_476": None,
}
# Zonas donde solo se simulan los informes de la lista: en El Cortijo, el resto aún no tiene tipo ni punto revisados.
ZONA_A_INFORMES_REVISADOS = {
    "el-cortijo": {"2023-09-07_IMIV_Intermedio_Edificio_Los_Libertadores", "2022-12-06_IMIV_Basico_Los_Sauces_3"},
}
PLAZA_PREMIUM_V2 = "2023-08-11_IMIV_Plaza_Premium_Panamericana"
PLAZA_PREMIUM_V3 = "2025-01-03_IMIV_Plaza_Premium_Panamericana_V3"
PERIODO_P4 = "PT-L"
DECIMALES = 2


def _numero(valor):
    try:
        return float(valor)
    except (TypeError, ValueError):
        return None


def _leer_csv(ruta):
    if not ruta.exists():
        return []
    with ruta.open(newline="", encoding="utf-8") as archivo:
        return list(csv.DictReader(archivo))


def leer_informes(zona_id, asistido=None):
    """Informes de una zona con su IMP por período en el año de corte, completados con la lectura asistida.

    La lectura asistida solo llena campos vacíos de `informes_<zona>.csv` y suma filas de impacto.

    Args:
        zona_id: id de la zona, por ejemplo "santa-lucia".
        asistido: carpeta con `modelo_informes_<zona>.csv` y `modelo_impacto_<zona>.csv`, o None.

    Returns:
        Diccionario informe -> fila del CSV, con `imp_periodo` (período del modelo -> IMP %) y `corte` agregados.
    """
    informe_a_fila = {f["informe"]: f for f in _leer_csv(CARPETA_IMIV / f"informes_{zona_id}.csv")}
    impactos = _leer_csv(CARPETA_IMIV / f"impacto_{zona_id}.csv")
    if asistido:
        for fila in _leer_csv(Path(asistido) / f"modelo_informes_{zona_id}.csv"):
            base = informe_a_fila.setdefault(fila["informe"], fila)
            for campo in CAMPOS_ASISTIDOS:
                if not base.get(campo) and fila.get(campo):
                    base[campo] = fila[campo]
        impactos += _leer_csv(Path(asistido) / f"modelo_impacto_{zona_id}.csv")
    informe_a_impactos = {}
    for fila in impactos:
        # La lectura asistida a veces corta el nombre de la carpeta del informe.
        informe = next((k for k in informe_a_fila if k.startswith(fila["informe"][:50])), fila["informe"])
        informe_a_impactos.setdefault(informe, []).append(fila)
    for informe, fila in informe_a_fila.items():
        filas_impacto = informe_a_impactos.get(informe, [])
        cortes = sorted({int(i["corte"]) for i in filas_impacto})
        corte = int(fila["impacto_max_corte"]) if fila.get("impacto_max_corte") else (cortes[-1] if cortes else None)
        imp_periodo = {}
        for i in filas_impacto:
            periodo = PERIODO_INFORME_A_MODELO.get(i["periodo"].upper(), i["periodo"])
            valor = _numero(i["impacto_pct"])
            # Un informe con varios conjuntos de escenarios en el mismo corte se juzga por el mayor.
            if int(i["corte"]) == corte and valor is not None and valor > imp_periodo.get(periodo, float("-inf")):
                imp_periodo[periodo] = valor
        if not imp_periodo and _numero(fila.get("impacto_max_pct")) is not None:
            periodo = (fila.get("impacto_max_periodo") or "").upper()
            imp_periodo[PERIODO_INFORME_A_MODELO.get(periodo, periodo)] = _numero(fila["impacto_max_pct"])
        fila["imp_periodo"] = imp_periodo
        fila["corte"] = corte
    return informe_a_fila


def tipo_de(zona_id, informe, fila):
    """Tipo del modelo con que se simula un informe, o None si no se simula.

    Args:
        zona_id: id de la zona del informe.
        informe: id del informe (nombre de su carpeta).
        fila: fila del informe, de `leer_informes`.

    Returns:
        Id de un tipo de `tipologias.json`, o None si el informe no trae superficie ni autos, no tiene tipo
        parecido en el modelo o no está revisado.
    """
    if zona_id in ZONA_A_INFORMES_REVISADOS and informe not in ZONA_A_INFORMES_REVISADOS[zona_id]:
        return None
    sin_datos = not _numero(fila.get("superficie_m2")) and not any(_numero(fila.get(f"veh_h_{p}")) for p in PERIODO_A_HORA)
    return None if sin_datos else INFORME_A_TIPO.get(informe, TIPO_POR_DEFECTO)


def superficie(tipo, fila):
    """Superficie que se simula, y la regla que la fijó.

    Si el informe declara autos por hora, la superficie es la que da esos autos en su período más cargado con la tasa
    y el perfil del tipo. Si no, en vivienda es la superficie residencial de sus usos, y en el resto la del informe.

    Args:
        tipo: tipo del catálogo del modelo, con `tasa_veh_h_100m2` y `perfil`.
        fila: fila del informe.

    Returns:
        (superficie en m², regla en palabras).
    """
    periodo_a_autos = {p: _numero(fila.get(f"veh_h_{p}")) for p in PERIODO_A_HORA}
    periodo_a_autos = {p: v for p, v in periodo_a_autos.items() if v}
    perfil = {int(h): f for h, f in (tipo.get("perfil") or {}).items()}
    if periodo_a_autos and perfil:
        periodo = TIPO_A_PERIODO_TAMANO.get(tipo["id"]) or max(periodo_a_autos, key=periodo_a_autos.get)
        autos = periodo_a_autos.get(periodo) or max(periodo_a_autos.values())
        factor = perfil.get(PERIODO_A_HORA[periodo]) or max(perfil.values())
        return round(autos / (tipo["tasa_veh_h_100m2"] / 100 * factor), -1), f"{autos:g} autos/h en {periodo}"
    usos = json.loads(fila["usos"]) if fila.get("usos") else {}
    if tipo["id"] == TIPO_POR_DEFECTO and usos.get(USO_VIVIENDA):
        return round(usos[USO_VIVIENDA], -1), "superficie de vivienda de sus usos"
    return round(_numero(fila["superficie_m2"]), -1), "superficie del informe"


def punto(fila, cual):
    """Punto donde se simula el informe: el que imprime el informe, o el del catálogo si no lo trae o se pide.

    Args:
        fila: fila del informe.
        cual: PUNTO_INFORME o PUNTO_CATALOGO.

    Returns:
        (lon, lat, cual se usó).
    """
    if cual == PUNTO_INFORME and fila.get("lon_informe"):
        return float(fila["lon_informe"]), float(fila["lat_informe"]), PUNTO_INFORME
    return float(fila["lon"]), float(fila["lat"]), PUNTO_CATALOGO


def _terreno(lon, lat):
    d = MEDIO_LADO_TERRENO_GRADOS
    return [[lon - d, lat + d / 2], [lon + d, lat + d / 2], [lon + d, lat - d / 2], [lon - d, lat - d / 2]]


def simular_informe(modelo, zona_id, informe, fila, tipo_id, cual_punto):
    """Simula un informe y resume el resultado junto a lo que declara.

    Args:
        modelo: el `Modelo` de la zona.
        zona_id: id de la zona.
        informe: id del informe.
        fila: fila del informe, de `leer_informes`.
        tipo_id: tipo del modelo.
        cual_punto: PUNTO_INFORME o PUNTO_CATALOGO.

    Returns:
        Diccionario con lo declarado y lo simulado; con `error` si el modelo no pudo simularlo.
    """
    lon, lat, usado = punto(fila, cual_punto)
    sup, regla = superficie(modelo.tipos[tipo_id], fila)
    horizonte = max(ANO_BASE, fila["corte"] or ANO_BASE)
    fila_salida = {
        "informe": informe, "zona": zona_id, "tipo": tipo_id, "punto": usado, "superficie_m2": sup, "regla_superficie": regla,
        "horizonte": horizonte, "resolucion": fila.get("resolucion") or "", "imp_periodo": fila["imp_periodo"],
    }
    pedido = {"tipo": tipo_id, "poligono": _terreno(lon, lat), "caracteristicas": {"superficie_m2": sup}, "horizonte": horizonte}
    try:
        respuesta = modelo.proyecto(pedido)
    except ValueError as error:
        return {**fila_salida, "error": str(error)}
    metricas = respuesta["metricas"]
    return {
        **fila_salida,
        "viajes_auto_punta": metricas["viajes_auto_punta"],
        "costo_periodo": {p: v["costo_social_delta_pct"] for p, v in metricas["periodos"].items()},
        "arcos_sobre_85": max(len(v["arcos_sobre_85"]) for v in metricas["periodos"].values()),
        "cumple": metricas["cumple"],
        "veredicto": metricas["veredicto"],
    }


def _rangos(valores):
    orden = sorted(range(len(valores)), key=lambda i: valores[i])
    rangos = [0.0] * len(valores)
    i = 0
    while i < len(orden):
        j = i
        while j + 1 < len(orden) and valores[orden[j + 1]] == valores[orden[i]]:
            j += 1
        for k in range(i, j + 1):
            rangos[orden[k]] = (i + j) / 2
        i = j + 1
    return rangos


def spearman(a, b):
    """Correlación de Spearman, con rangos promedio en los empates.

    Args:
        a: valores de la primera variable.
        b: valores de la segunda, en el mismo orden.

    Returns:
        El coeficiente, o None con menos de tres pares o una variable constante.
    """
    if len(a) < 3:
        return None
    ra, rb = _rangos(a), _rangos(b)
    if statistics.pstdev(ra) == 0 or statistics.pstdev(rb) == 0:
        return None
    return statistics.correlation(ra, rb)


def puntuar(filas, limite_pct):
    """P2, P3, P4, S1 y S2 de las simulaciones.

    Args:
        filas: resultados de `simular_informe`.
        limite_pct: tope del aumento del costo social del país, en %.

    Returns:
        Diccionario con cada criterio, los informes que fallan y los que el modelo no pudo simular.
    """
    simuladas = [f for f in filas if "error" not in f]
    fuera_muestra = [f for f in simuladas if f["informe"] not in (PLAZA_PREMIUM_V2, PLAZA_PREMIUM_V3)]
    no_rechazados = [f for f in fuera_muestra if f["resolucion"] != RESOLUCION_RECHAZADO]
    con_imp = [f for f in fuera_muestra if f["imp_periodo"]]
    pares = [(max(f["imp_periodo"].values()), max(f["costo_periodo"].values())) for f in con_imp]
    grandes = [f for f, (imp, _) in zip(con_imp, pares) if imp > limite_pct]
    chicos = [f for f, (imp, _) in zip(con_imp, pares) if imp <= limite_pct]
    costos = [c for _, c in pares]
    resumen = {
        "P2": {"cumplen": sum(f["cumple"] for f in no_rechazados), "informes": len(no_rechazados),
               "no_cumplen": sorted(f["informe"] for f in no_rechazados if not f["cumple"])},
        "P3": {"detectados": sum(max(f["costo_periodo"].values()) > limite_pct for f in grandes), "informes": len(grandes),
               "falsas_alarmas": sorted(f["informe"] for f in chicos if max(f["costo_periodo"].values()) > limite_pct)},
        "S1": {"informes": len(pares), "sesgo": round(statistics.mean(m - i for i, m in pares), DECIMALES) if pares else None,
               "error_absoluto": round(statistics.mean(abs(m - i) for i, m in pares), DECIMALES) if pares else None},
        "S2": {"informes": len(pares), "spearman": spearman([i for i, _ in pares], costos) if pares else None},
        "sin_simular": sorted(f["informe"] for f in filas if "error" in f),
    }
    if resumen["S2"]["spearman"] is not None:
        resumen["S2"]["spearman"] = round(resumen["S2"]["spearman"], DECIMALES)
    informe_a_fila = {f["informe"]: f for f in simuladas}
    if PLAZA_PREMIUM_V2 in informe_a_fila and PLAZA_PREMIUM_V3 in informe_a_fila:
        v2 = informe_a_fila[PLAZA_PREMIUM_V2]["costo_periodo"][PERIODO_P4]
        v3 = informe_a_fila[PLAZA_PREMIUM_V3]["costo_periodo"][PERIODO_P4]
        resumen["P4"] = {"V3_pct": v3, "V2_pct": v2, "cumple": v3 <= limite_pct < v2}
    return resumen


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--asistido", type=Path, help="Carpeta de la lectura asistida que completa los informes")
    parser.add_argument("--punto", choices=(PUNTO_INFORME, PUNTO_CATALOGO), default=PUNTO_INFORME)
    parser.add_argument("--salida", type=Path, default=Path("reservas.json"))
    args = parser.parse_args()

    filas = []
    limite_pct = None
    for zona_id in ZONAS:
        candidatos = [(i, f, tipo_de(zona_id, i, f)) for i, f in leer_informes(zona_id, args.asistido).items()]
        candidatos = [c for c in candidatos if c[2]]
        if not candidatos:
            continue
        modelo = Modelo(cargar_zona(zona_id), AQUI / "tipologias.json")
        limite_pct = modelo.catalogo["criterios"]["costo_social_max_pct"]
        for informe, fila, tipo_id in candidatos:
            resultado = simular_informe(modelo, zona_id, informe, fila, tipo_id, args.punto)
            filas.append(resultado)
            costo = resultado.get("costo_periodo") or resultado.get("error")
            print(f"{zona_id:12s} {informe[:55]:55s} {tipo_id:12s} IMP {fila['imp_periodo']} modelo {costo}", flush=True)
    resumen = puntuar(filas, limite_pct)
    args.salida.write_text(json.dumps({"resumen": resumen, "informes": filas}, ensure_ascii=False, indent=1))
    print()
    print(f"P2  {resumen['P2']['cumplen']}/{resumen['P2']['informes']} no rechazados cumplen; no cumplen: {resumen['P2']['no_cumplen']}")
    print(f"P3  {resumen['P3']['detectados']}/{resumen['P3']['informes']} detectados; falsas alarmas: {resumen['P3']['falsas_alarmas']}")
    if "P4" in resumen:
        p4 = resumen["P4"]
        print(f"P4  V3 {p4['V3_pct']} %, V2 {p4['V2_pct']} % en {PERIODO_P4}: {'cumple' if p4['cumple'] else 'no cumple'}")
    print(f"S1  sesgo {resumen['S1']['sesgo']}, error absoluto {resumen['S1']['error_absoluto']} ({resumen['S1']['informes']} informes)")
    print(f"S2  Spearman {resumen['S2']['spearman']}")
    print(f"Sin simular: {len(resumen['sin_simular'])}")


if __name__ == "__main__":
    main()
