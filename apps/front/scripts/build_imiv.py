import argparse
import csv
import json
import math
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

COORD_DIGITS = 5
GROUP_COORD_DIGITS = 4
SLUG_MAX_CHARS = 60
MODEL_ROWS_MAX = 600
GEH_OK = 5
MINUTES_PER_HOUR = 60
WORKDAY = "laboral"
DESISTED = "desistido"
RESOLUTIONS = {"aprobado", "rechazado", DESISTED}
DEFAULT_TIPOLOGIA = "mall"
# De dónde sale el punto de un estudio: el que imprime su informe o, si no lo trae, el del catálogo.
POINT_FROM_REPORT = "informe"
POINT_FROM_CATALOG = "catalogo"

ASSISTED = "asistido"
# Métodos de lectura asistida que pasaron la verificación contra el texto del informe (los de OCR, con segunda lectura).
TRUSTED_METHODS = {"modelo_texto", "ocr+modelo", "ocr_mistral+modelo", "ocr_vision+modelo", "reocr+modelo"}
# Campos de `modelo_informes_<zona>.csv` que completan los vacíos de la lectura determinista.
ASSISTED_REPORT_FIELDS = (
    "superficie_m2", "usos", "veh_h_pm", "veh_h_md", "veh_h_pt", "veh_h_sab",
    "impacto_max_pct", "impacto_max_periodo", "impacto_max_corte", "arcos_no_cumplen",
    "resolucion", "resolucion_numero", "resolucion_fecha",
)
# Tablas asistidas que usa el front. La calibración (`modelo_vs_observado`) queda fuera: la mayoría de sus filas no pasa el GEH.
ASSISTED_TABLES = ("impacto", "razones", "saturacion")
# Grupo de `verificacion_<zona>.csv` que respalda cada campo o tabla asistida.
ASSISTED_KEY_TO_GROUP = {
    "superficie_m2": "ficha", "usos": "ficha",
    "veh_h_pm": "inducido", "veh_h_md": "inducido", "veh_h_pt": "inducido", "veh_h_sab": "inducido",
    "impacto": "impacto", "saturacion": "saturacion",
    "resolucion": "resolucion", "resolucion_numero": "resolucion", "resolucion_fecha": "resolucion", "razones": "resolucion",
}
VERIFIED = "ok"
# La segunda lectura cita el PDF con su ruta completa; el valor ya lo citó con el nombre que dio el modelo.
SECOND_READING = "segunda_lectura"

STUDY_PREFIX = re.compile(r"^(imiv|eistu|ivb)(\s+(mayor|intermedio|basico|complementario))?\b")
VERSION_MARKER = re.compile(r"\b(v\s?\d+|version\s+(\d+|dos|tres|cuatro|cinco|corregida)|desistido)\b")
PAGE_SUFFIX = re.compile(r"\s+(p\.\s[\d, ]+|\(sin texto\))$")
METHOD_SUFFIX = re.compile(r"\s+\([a-z_+]+\)$")
DRIVE_SHARE_SUFFIX = re.compile(r"\?usp=\w+$")

# Palabras del uso principal de la ficha SEIM, o del nombre, que identifican un tipo de `tipologias.json`.
USE_KEYWORD_TO_TIPOLOGIA = {
    "vivienda": "residencial",
    "habitacional": "residencial",
    "comercio": "mall",
    "educacion": "colegio",
    "salud": "clinica",
}
NAME_KEYWORD_TO_TIPOLOGIA = {
    "jardin infantil": "jardin",
    "sala cuna": "jardin",
    "colegio": "colegio",
    "liceo": "colegio",
    "escuela": "colegio",
    "clinica": "clinica",
    "hospital": "clinica",
    "centro comercial": "mall",
    "mall": "mall",
    "strip center": "mall",
    "outlet": "mall",
    "condominio": "residencial",
    "conjunto habitacional": "residencial",
    "departamentos": "residencial",
    "viviendas": "residencial",
}

# Palabras de cada uso de la ficha que lo asignan a una categoría; un uso que nombra varias reparte sus m² entre ellas.
USE_KEYWORD_TO_CATEGORY = {
    "vivienda": "vivienda", "habitacional": "vivienda", "residencial": "vivienda",
    "comerci": "comercio", "local": "comercio", "restaurant": "comercio", "fuente de soda": "comercio",
    "bodega": "productivo", "industri": "productivo", "productiv": "productivo", "deposito": "productivo",
    "distribucion": "productivo", "logistic": "productivo",
    "servicio": "servicios", "oficina": "servicios", "corporativo": "servicios", "medico": "servicios",
    "educacion": "educacion",
    "deporte": "esparcimiento", "esparcimiento": "esparcimiento", "gimnasio": "esparcimiento",
}
USE_CATEGORIES = sorted(set(USE_KEYWORD_TO_CATEGORY.values()))
# Categoría de uso de cada tipo de `tipologias.json`, para los estudios cuya ficha no trae usos.
TIPOLOGIA_TO_CATEGORY = {
    "residencial": "vivienda", "mall": "comercio", "colegio": "educacion", "jardin": "educacion", "clinica": "servicios",
    "parque": "esparcimiento",
}
VECTOR_DIGITS = 4
SIMILAR_MAX = 5
SIMILAR_DIGITS = 3


def _fold(text):
    """Minúsculas sin tildes."""
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()


def _number(value):
    """Número de un campo de CSV, o None si viene vacío."""
    value = (value or "").strip()
    if not value:
        return None
    number = float(value)
    return int(number) if number.is_integer() else number


def _text(value):
    """Texto de un campo de CSV, o None si viene vacío."""
    value = (value or "").strip()
    return value or None


def read_csv(path):
    """Lee un CSV de `data/imiv/`.

    Args:
        path: ruta del archivo.

    Returns:
        Lista de filas como diccionarios; vacía si el archivo no existe.
    """
    if not path.exists():
        return []
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def slugify(text):
    """Convierte un texto en un identificador para URL y nombres de archivo.

    Args:
        text: texto de origen.

    Returns:
        Minúsculas sin tildes, con guiones entre palabras y como máximo `SLUG_MAX_CHARS` caracteres.
    """
    slug = re.sub(r"[^a-z0-9]+", "-", _fold(text)).strip("-")
    if len(slug) > SLUG_MAX_CHARS:
        slug = slug[:SLUG_MAX_CHARS].rsplit("-", 1)[0]
    return slug


def project_name(nombre):
    """Nombre del proyecto sin el tipo de estudio ni las marcas de versión o desistimiento.

    Args:
        nombre: nombre del estudio en el catálogo.

    Returns:
        Nombre normalizado, igual para todas las versiones de un mismo proyecto.
    """
    name = _fold(nombre).strip()
    name = STUDY_PREFIX.sub("", name)
    name = VERSION_MARKER.sub(" ", name)
    return " ".join(re.sub(r"[^a-z0-9]+", " ", name).split())


def resolution_from_name(nombre):
    """Dictamen que se deduce del nombre del catálogo.

    Args:
        nombre: nombre del estudio en el catálogo.

    Returns:
        `desistido` si el nombre lo dice; None en otro caso.
    """
    return DESISTED if "desistido" in _fold(nombre) else None


def assign_ids(catalog):
    """Da a cada estudio un id estable a partir de su fecha y su nombre.

    Args:
        catalog: filas de `catalogo.csv`, ya ordenadas.

    Returns:
        Lista de ids en el mismo orden; los repetidos llevan un sufijo numérico.
    """
    seen = defaultdict(int)
    ids = []
    for row in catalog:
        base = f"{row['fecha']}-{slugify(row['nombre'])}"
        seen[base] += 1
        ids.append(base if seen[base] == 1 else f"{base}-{seen[base]}")
    return ids


def assign_groups(ids, catalog):
    """Junta las versiones de un mismo proyecto: mismas coordenadas del catálogo a 4 decimales y mismo nombre normalizado.

    El catálogo repite el punto en todas las versiones de un proyecto; el que imprime cada informe puede variar entre ellas.

    Args:
        ids: id de cada estudio, en el orden de `catalog`.
        catalog: filas de `catalogo.csv`, en orden de fecha.

    Returns:
        Diccionario `id_to_group` con el id del grupo de cada estudio, que es el id de su primera versión.
    """
    key_to_group = {}
    id_to_group = {}
    for study_id, row in zip(ids, catalog):
        key = (round(float(row["lon"]), GROUP_COORD_DIGITS), round(float(row["lat"]), GROUP_COORD_DIGITS), project_name(row["nombre"]))
        id_to_group[study_id] = key_to_group.setdefault(key, study_id)
    return id_to_group


def folder_url(carpeta):
    """URL de la carpeta sin la cuenta ni el parámetro de compartir, que no cambian a qué carpeta lleva.

    Args:
        carpeta: columna `carpeta` del catálogo.

    Returns:
        La URL acortada, el texto tal cual si no es una URL de Drive, o None si viene vacía.
    """
    url = _text(carpeta)
    if not url:
        return None
    return DRIVE_SHARE_SUFFIX.sub("", url.replace("/drive/u/0/", "/drive/"))


def catalog_key(row):
    """Clave que une una fila de `informes_<zona>.csv` con su fila del catálogo.

    Args:
        row: fila con `nombre`, `fecha` y `carpeta`.

    Returns:
        Tupla con los tres campos.
    """
    return row["nombre"], row["fecha"], row["carpeta"].strip()


def source_files(fuente):
    """Nombres de los PDF citados en la columna `fuente`, sin páginas y sin repetir.

    Args:
        fuente: texto de la columna `fuente` de `informes_<zona>.csv`.

    Returns:
        Lista de nombres de archivo en el orden en que aparecen.
    """
    files = []
    for part in (fuente or "").split(";"):
        name = PAGE_SUFFIX.sub("", METHOD_SUFFIX.sub("", part.strip()))
        if name and name not in files:
            files.append(name)
    return files


def main_use_tipologia(usos, nombre):
    """Tipo de `tipologias.json` que corresponde al uso principal del estudio.

    Args:
        usos: JSON con los m² de cada uso de la ficha, o vacío.
        nombre: nombre del estudio.

    Returns:
        Id del tipo; el del mall cuando ni el uso principal ni el nombre lo dejan claro.
    """
    if usos:
        main_use = _fold(max(json.loads(usos).items(), key=lambda item: item[1])[0])
        for keyword, tipologia in USE_KEYWORD_TO_TIPOLOGIA.items():
            if keyword in main_use:
                return tipologia
    folded = _fold(nombre)
    for keyword, tipologia in NAME_KEYWORD_TO_TIPOLOGIA.items():
        if keyword in folded:
            return tipologia
    return DEFAULT_TIPOLOGIA


def peak_hour(rows):
    """Hora punta de un cruce: la ventana de 60 minutos completa con más vehículos.

    Usa los días laborales si los hay.

    Args:
        rows: filas de `conteos_<zona>.csv` de un cruce.

    Returns:
        `{veh_h_punta, fecha, hora}`, o None si ninguna ventana queda completa.
    """
    workday = [r for r in rows if r["dia_tipo"] == WORKDAY]
    date_to_starts = defaultdict(lambda: defaultdict(lambda: {"veh": 0.0, "minutos": 0}))
    for r in workday or rows:
        h, m = r["hora_inicio"].split(":")
        slot = date_to_starts[r["fecha"]][int(h) * MINUTES_PER_HOUR + int(m)]
        slot["veh"] += float(r["veh"])
        slot["minutos"] = max(slot["minutos"], int(r["minutos"]))
    best = None
    for fecha in sorted(date_to_starts):
        starts = date_to_starts[fecha]
        for start in sorted(starts):
            window = [starts[s] for s in starts if start <= s < start + MINUTES_PER_HOUR]
            if sum(w["minutos"] for w in window) < MINUTES_PER_HOUR:
                continue
            total = round(sum(w["veh"] for w in window))
            if best is None or total > best["veh_h_punta"]:
                best = {"veh_h_punta": total, "fecha": fecha, "hora": f"{start // 60:02d}:{start % 60:02d}"}
    return best


def junctions(cruces, conteos):
    """Cruces con conteo de un estudio, con su ubicación y su hora punta.

    Args:
        cruces: filas de `cruces_<zona>.csv` del estudio.
        conteos: filas de `conteos_<zona>.csv` del estudio.

    Returns:
        Lista de cruces con `cruce`, `lon`, `lat`, `veh_h_punta`, `fecha` y `hora`; lo que falta queda en None.
    """
    cruce_to_rows = defaultdict(list)
    for r in conteos:
        cruce_to_rows[r["cruce"]].append(r)
    result = []
    for c in cruces:
        peak = peak_hour(cruce_to_rows[c["cruce"]]) if cruce_to_rows[c["cruce"]] else None
        result.append(
            {
                "cruce": c["cruce"],
                "lon": _number(c["lon"]),
                "lat": _number(c["lat"]),
                "veh_h_punta": peak["veh_h_punta"] if peak else None,
                "fecha": peak["fecha"] if peak else None,
                "hora": peak["hora"] if peak else None,
            }
        )
    return result


def model_summary(rows):
    """Resume la comparación entre flujo observado y modelado de la calibración, por período.

    Args:
        rows: filas de `modelo_vs_observado_<zona>.csv` de un estudio.

    Returns:
        Diccionario `periodo_to_summary` con `movimientos`, `pct_geh_bajo_5`, `observado_total`,
        `modelado_total` y hasta `MODEL_ROWS_MAX` filas.
    """
    periodo_to_rows = defaultdict(list)
    for r in rows:
        periodo_to_rows[r["periodo"]].append(r)
    summary = {}
    for periodo, group in periodo_to_rows.items():
        geh = [float(r["geh"]) for r in group]
        summary[periodo] = {
            "movimientos": len(group),
            "pct_geh_bajo_5": round(100 * sum(g < GEH_OK for g in geh) / len(geh), 1),
            "observado_total": round(sum(float(r["observado"]) for r in group)),
            "modelado_total": round(sum(float(r["modelado"]) for r in group)),
            "filas": [
                {
                    "giro": f"{r['a_nodo']}-{r['b_nodo']}-{r['c_nodo']}",
                    "observado": _number(r["observado"]),
                    "modelado": _number(r["modelado"]),
                    "capacidad": _number(r["capacidad"]),
                    "geh": _number(r["geh"]),
                }
                for r in group[:MODEL_ROWS_MAX]
            ],
        }
    return summary


def report_fields(row):
    """Campos de una fila de `informes_<zona>.csv` con números y textos tipados; los vacíos quedan en None.

    Args:
        row: fila de `informes_<zona>.csv`.

    Returns:
        Diccionario con las columnas del informe y `fuentes`, la lista de PDF citados.
    """
    numeric = {"superficie_m2", "veh_h_pm", "veh_h_md", "veh_h_pt", "veh_h_sab", "impacto_max_pct", "arcos_no_cumplen"}
    point = {"lon", "lat", "lon_informe", "lat_informe"}
    fields = {k: (_number(v) if k in numeric else _text(v)) for k, v in row.items() if k not in point | {"usos"}}
    fields["usos"] = json.loads(row["usos"]) if row["usos"] else None
    fields["resolucion"] = row["resolucion"] if row["resolucion"] in RESOLUTIONS else None
    fields["fuentes"] = source_files(row["fuente"])
    return fields


def _trusted(row):
    """Si todos los métodos de una fila asistida están en `TRUSTED_METHODS`."""
    return set(row["metodo"].split(",")) <= TRUSTED_METHODS


def read_assisted(assisted_dir, zone):
    """Lee la lectura asistida de una zona, solo con filas de métodos confiables.

    Args:
        assisted_dir: carpeta `data/imiv/asistido/`.
        zone: nombre de la zona.

    Returns:
        Diccionario `informe_to_assisted` con `row` (fila de `modelo_informes`, o None), las filas de cada tabla de
        `ASSISTED_TABLES` y `verificacion`, las verificaciones que pasaron.
    """
    informe_to_assisted = defaultdict(lambda: {"row": None, "verificacion": [], **{t: [] for t in ASSISTED_TABLES}})
    for r in read_csv(assisted_dir / f"modelo_informes_{zone}.csv"):
        if _trusted(r):
            informe_to_assisted[r["informe"]]["row"] = r
    for table in ASSISTED_TABLES:
        for r in read_csv(assisted_dir / f"modelo_{table}_{zone}.csv"):
            if _trusted(r):
                informe_to_assisted[r["informe"]][table].append(r)
    for r in read_csv(assisted_dir / f"verificacion_{zone}.csv"):
        if r["resultado"] == VERIFIED and r["metodo"] in TRUSTED_METHODS:
            informe_to_assisted[r["informe"]]["verificacion"].append(r)
    return informe_to_assisted


def read_measures(assisted_dir, zone):
    """Lee las medidas de mitigación comprometidas de una zona, solo con filas de métodos confiables.

    Args:
        assisted_dir: carpeta `data/imiv/asistido/`.
        zone: nombre de la zona.

    Returns:
        Diccionario `informe_to_measures` con las filas de `modelo_medidas_<zona>.csv` de cada carpeta.
    """
    informe_to_measures = defaultdict(list)
    for r in read_csv(assisted_dir / f"modelo_medidas_{zone}.csv"):
        if _trusted(r):
            informe_to_measures[r["informe"]].append(r)
    return informe_to_measures


def read_zones(imiv_dir):
    """Junta por carpeta de informe los CSV de todas las zonas descargadas, con su lectura asistida.

    Args:
        imiv_dir: carpeta `data/imiv/`.

    Returns:
        Diccionario `informe_to_data` con la fila de `informes`, las filas de cada CSV de esa carpeta, `asistido`,
        lo que devuelve `read_assisted` para la carpeta, y `medidas`, sus medidas comprometidas.
    """
    tables = ("impacto", "razones", "saturacion", "modelo_vs_observado", "conteos", "cruces")
    informe_to_data = {}
    for path in sorted(imiv_dir.glob("informes_*.csv")):
        zone = path.stem.removeprefix("informes_")
        table_to_rows = {t: defaultdict(list) for t in tables}
        for table in tables:
            for r in read_csv(imiv_dir / f"{table}_{zone}.csv"):
                table_to_rows[table][r["informe"]].append(r)
        informe_to_assisted = read_assisted(imiv_dir / ASSISTED, zone)
        informe_to_measures = read_measures(imiv_dir / ASSISTED, zone)
        for row in read_csv(path):
            if row["informe"] in informe_to_data:
                print(f"{row['informe']} aparece en más de una zona; se usa la primera")
                continue
            informe_to_data[row["informe"]] = {
                "row": row,
                **{t: table_to_rows[t][row["informe"]] for t in tables},
                "asistido": informe_to_assisted[row["informe"]],
                "medidas": informe_to_measures[row["informe"]],
            }
    return informe_to_data


def available(data):
    """Qué datos leídos tiene un estudio.

    Args:
        data: datos de una carpeta, como los devuelve `read_zones`, o None.

    Returns:
        `{pronostico, conteos, resolucion, modelo}` con un booleano cada uno.
    """
    if not data:
        return {"pronostico": False, "conteos": False, "resolucion": False, "modelo": False}
    row = data["row"]
    forecast_fields = ("veh_h_pm", "veh_h_md", "veh_h_pt", "veh_h_sab", "impacto_max_pct", "arcos_no_cumplen")
    return {
        "pronostico": bool(data["impacto"] or data["saturacion"] or any(row[f] for f in forecast_fields)),
        "conteos": bool(data["conteos"] or data["cruces"]),
        "resolucion": bool(row["resolucion"] in RESOLUTIONS or data["razones"]),
        "modelo": bool(data["modelo_vs_observado"]),
    }


def merge_assisted(data):
    """Completa con la lectura asistida los campos y tablas que la lectura determinista dejó vacíos, sin pisar ninguno.

    Args:
        data: datos de una carpeta, como los devuelve `read_zones`.

    Returns:
        Copia de `data` con la fila y las tablas completadas, `origen` (`{campo o tabla: "asistido"}`, vacío si nada
        vino de la lectura asistida) y `fuente_asistida` (los PDF citados por las verificaciones de lo que se usó).
    """
    assisted = data["asistido"]
    row = dict(data["row"])
    merged = {**data, "row": row}
    origen = {}
    assisted_row = assisted["row"]
    if assisted_row:
        for field in ASSISTED_REPORT_FIELDS:
            if field == "resolucion" and resolution_from_name(row["nombre"]):
                continue
            if not row[field].strip() and assisted_row[field].strip():
                row[field] = assisted_row[field]
                origen[field] = ASSISTED
    for table in ASSISTED_TABLES:
        if not data[table] and assisted[table]:
            merged[table] = assisted[table]
            origen[table] = ASSISTED
    groups = {ASSISTED_KEY_TO_GROUP[k] for k in origen if k in ASSISTED_KEY_TO_GROUP}
    files = [v["archivo"] for v in assisted["verificacion"] if v["grupo"] in groups and v["campo"] != SECOND_READING and v["archivo"]]
    merged["origen"] = origen
    merged["fuente_asistida"] = list(dict.fromkeys(files))
    return merged


def assisted_index_fields(entry, data, merged):
    """Campos del índice que vienen de la lectura asistida.

    Args:
        entry: entrada del índice, armada con los datos completados.
        data: datos deterministas de la carpeta.
        merged: datos completados, como los devuelve `merge_assisted`.

    Returns:
        Diccionario `{campo: "asistido"}`. `tiene.<dato>` marca las disponibilidades que solo existen por la lectura asistida.
    """
    origen = {f: ASSISTED for f in ("veh_h_pt", "superficie_m2", "resolucion") if f in merged["origen"]}
    if "usos" in merged["origen"] and entry["tipologia"] is not None:
        origen["tipologia"] = ASSISTED
    deterministic = available(data)
    for key, value in entry["tiene"].items():
        if value and not deterministic[key]:
            origen[f"tiene.{key}"] = ASSISTED
    return origen


def has_detail(entry):
    """Si un estudio del índice tiene archivo de detalle; el front usa la misma regla.

    Args:
        entry: entrada del índice.

    Returns:
        True si tiene superficie o algún dato leído.
    """
    return entry["superficie_m2"] is not None or any(entry["tiene"].values())


def study_point(row, report):
    """Punto de un estudio en el mapa: el que imprime su informe o, si no lo trae, el del catálogo.

    Args:
        row: fila de `catalogo.csv`.
        report: fila de `informes_<zona>.csv` del estudio, o vacío.

    Returns:
        Tupla (lon, lat, fuente), con `fuente` igual a `POINT_FROM_REPORT` o `POINT_FROM_CATALOG`.
    """
    lon, lat = _number(report.get("lon_informe")), _number(report.get("lat_informe"))
    if lon is not None and lat is not None:
        return round(lon, COORD_DIGITS), round(lat, COORD_DIGITS), POINT_FROM_REPORT
    return round(float(row["lon"]), COORD_DIGITS), round(float(row["lat"]), COORD_DIGITS), POINT_FROM_CATALOG


def index_entry(study_id, row, data):
    """Entrada del índice de un estudio del catálogo.

    Args:
        study_id: id estable del estudio.
        row: fila de `catalogo.csv`.
        data: datos leídos de su carpeta, ya completados con `merge_assisted`, o None.

    Returns:
        Diccionario con los campos del índice.
    """
    report = data["row"] if data else {}
    resolucion = report.get("resolucion") if report.get("resolucion") in RESOLUTIONS else None
    veh_h_pt = _number(report.get("veh_h_pt"))
    lon, lat, point_source = study_point(row, report)
    return {
        "id": study_id,
        "nombre": row["nombre"].strip(),
        "tipo": row["tipo"],
        "fecha": row["fecha"],
        "comuna": _text(row["comuna"]),
        "consultora": _text(row["consultora"]),
        "lon": lon,
        "lat": lat,
        "fuente_punto": point_source,
        "carpeta": folder_url(row["carpeta"]),
        "resolucion": resolucion or resolution_from_name(row["nombre"]),
        "veh_h_pt": veh_h_pt,
        "superficie_m2": _number(report.get("superficie_m2")),
        "tipologia": main_use_tipologia(report.get("usos"), row["nombre"]) if veh_h_pt is not None else None,
        "tiene": available(data),
        "origen": {},
    }


def measure(row):
    """Una medida comprometida para el archivo de detalle, con su punto redondeado como los estudios."""
    lon, lat = _number(row["lon"]), _number(row["lat"])
    return {
        "n": row["n"],
        "escenario": _text(row["escenario"]),
        "tipo": row["tipo"],
        "descripcion": row["descripcion"],
        "ubicacion": _text(row["ubicacion"]),
        "etapa": _text(row["etapa"]),
        "plazo": _text(row["plazo"]),
        "lon": round(lon, COORD_DIGITS) if lon is not None else None,
        "lat": round(lat, COORD_DIGITS) if lat is not None else None,
        "aproximada": row["verificacion"] == "aproximada",
        "pagina": _number(row["pagina"]),
    }


def detail(entry, row, data):
    """Archivo de detalle de un estudio con datos leídos.

    Args:
        entry: entrada del índice.
        row: fila de `catalogo.csv`.
        data: datos leídos de su carpeta, ya completados con `merge_assisted`.

    Returns:
        Diccionario con los campos del informe, el impacto, las razones, los arcos que no cumplen,
        el resumen del modelo, los cruces con conteo, las medidas comprometidas y `origen`, lo que vino de la
        lectura asistida.
    """
    fields = report_fields(data["row"])
    fields["fuentes"] += [f for f in data["fuente_asistida"] if f not in fields["fuentes"]]
    return {
        "id": entry["id"],
        "grupo": entry["grupo"],
        **fields,
        "carpeta": entry["carpeta"],
        "direccion": _text(row["direccion"]),
        "comuna": entry["comuna"],
        "lon": entry["lon"],
        "lat": entry["lat"],
        "impacto": [
            {
                "corte": _text(r["corte"]),
                "periodo": r["periodo"],
                "costo_base": _number(r["costo_base"]),
                "costo_proyecto": _number(r["costo_proyecto"]),
                "impacto_pct": _number(r["impacto_pct"]),
                "cumple": r["cumple"] == "si" if r["cumple"] else None,
            }
            for r in data["impacto"]
        ],
        "razones": [{"n": int(r["n"]), "texto": r["texto"], "resolucion_numero": _text(r["resolucion_numero"])} for r in data["razones"]],
        "saturacion": [{"arco": r["arco"], "interseccion": _text(r["interseccion"])} for r in data["saturacion"]],
        "modelo": model_summary(data["modelo_vs_observado"]),
        "cruces": junctions(data["cruces"], data["conteos"]),
        "medidas": [measure(r) for r in data["medidas"]],
        "origen": {**data["origen"], **({"medidas": ASSISTED} if data["medidas"] else {})},
    }


def use_mix(usos):
    """Fracción de los m² de la ficha que cae en cada categoría de `USE_CATEGORIES`.

    Args:
        usos: m² de cada uso de la ficha, o None.

    Returns:
        Lista alineada con `USE_CATEGORIES`, o None si ningún uso cae en una categoría.
    """
    category_to_m2 = dict.fromkeys(USE_CATEGORIES, 0.0)
    for use, m2 in (usos or {}).items():
        folded = _fold(use)
        categories = {c for keyword, c in USE_KEYWORD_TO_CATEGORY.items() if keyword in folded}
        for category in categories:
            category_to_m2[category] += m2 / len(categories)
    total = sum(category_to_m2.values())
    return [category_to_m2[c] / total for c in USE_CATEGORIES] if total else None


def name_mix(nombre):
    """Mezcla de usos deducida del nombre del estudio, para cuando la ficha no trae usos.

    Args:
        nombre: nombre del estudio, o None.

    Returns:
        Como `use_mix`: todo en la categoría que nombra, o None si el nombre no dice el uso.
    """
    folded = _fold(nombre or "")
    for keyword, tipologia in NAME_KEYWORD_TO_TIPOLOGIA.items():
        if keyword in folded:
            return [float(c == TIPOLOGIA_TO_CATEGORY[tipologia]) for c in USE_CATEGORIES]
    return use_mix({folded: 1})


def study_vectors(details):
    """Vector estandarizado de cada estudio con usos legibles, en la ficha o en el nombre.

    El vector es la mezcla de usos, el log de la superficie y el log de los autos en punta tarde. Cada columna se
    estandariza; un dato que falta queda en el promedio (0), así no empuja.

    Args:
        details: archivos de detalle, con `id`, `nombre`, `usos`, `superficie_m2` y `veh_h_pt`.

    Returns:
        Promedio y desviación de cada columna, para estandarizar otro proyecto igual, e id de cada estudio a su vector.
    """
    rows = {}
    for d in details:
        mix = use_mix(d["usos"]) or name_mix(d["nombre"])
        if mix is None:
            continue
        size = [math.log10(d[k]) if d[k] else None for k in ("superficie_m2", "veh_h_pt")]
        rows[d["id"]] = mix + size
    columns = list(zip(*rows.values())) if rows else []
    stats = []
    for column in columns:
        values = [v for v in column if v is not None]
        mean = sum(values) / len(values) if values else 0
        sd = math.sqrt(sum((v - mean) ** 2 for v in values) / len(values)) if values else 0
        stats.append((mean, sd or 1))
    vectors = {
        study_id: [(v - mean) / sd if v is not None else 0 for v, (mean, sd) in zip(row, stats)]
        for study_id, row in rows.items()
    }
    return stats, vectors


def similar_studies(details):
    """Estudios con un proyecto parecido a cada uno, por similitud coseno de los vectores de `study_vectors`.

    Args:
        details: archivos de detalle, con `id`, `grupo`, `nombre`, `usos`, `superficie_m2` y `veh_h_pt`.

    Returns:
        Id de cada estudio a sus `SIMILAR_MAX` más parecidos de otros grupos, como `{"id", "score"}` de mayor a menor.
    """
    # ponytail: O(n²) en Python puro, suficiente para cientos de estudios; numpy si pasan de miles.
    _, vectors = study_vectors(details)
    id_to_group = {d["id"]: d["grupo"] for d in details}
    id_to_norm = {i: math.hypot(*v) for i, v in vectors.items()}
    result = {}
    for a, va in vectors.items():
        scores = [
            (sum(x * y for x, y in zip(va, vb)) / (id_to_norm[a] * id_to_norm[b]), b)
            for b, vb in vectors.items()
            if id_to_group[b] != id_to_group[a] and id_to_norm[a] and id_to_norm[b]
        ]
        scores.sort(key=lambda s: (-s[0], s[1]))
        result[a] = [{"id": b, "score": round(s, SIMILAR_DIGITS)} for s, b in scores[:SIMILAR_MAX]]
    return result


def write_json(path, payload):
    """Escribe un JSON compacto en UTF-8.

    Args:
        path: ruta de salida.
        payload: contenido serializable.

    Returns:
        Tamaño del archivo en bytes.
    """
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    return path.stat().st_size


def build(imiv_dir, out):
    """Arma el índice de estudios y un archivo de detalle por estudio con datos leídos.

    Args:
        imiv_dir: carpeta `data/imiv/` con `catalogo.csv` y los CSV de cada zona.
        out: carpeta de salida, `public/data/imiv/`.

    Returns:
        Número de entradas del índice y de archivos de detalle.
    """
    catalog = [r for r in read_csv(imiv_dir / "catalogo.csv") if r["lon"].strip() and r["lat"].strip()]
    catalog.sort(key=lambda r: (r["fecha"], r["nombre"], r["carpeta"].strip()))
    informe_to_data = read_zones(imiv_dir)
    key_to_data = {catalog_key(d["row"]): d for d in informe_to_data.values()}
    matched = set()
    entries = []
    ids = assign_ids(catalog)
    for study_id, row in zip(ids, catalog):
        data = key_to_data.get(catalog_key(row))
        merged = merge_assisted(data) if data else None
        entry = index_entry(study_id, row, merged)
        if data:
            matched.add(data["row"]["informe"])
            entry["origen"] = assisted_index_fields(entry, data, merged)
        entries.append((entry, row, merged))
    id_to_group = assign_groups(ids, catalog)
    for entry, _, _ in entries:
        entry["grupo"] = id_to_group[entry["id"]]
    unmatched = sorted(set(informe_to_data) - matched)
    if unmatched:
        print(f"{len(unmatched)} carpetas sin fila en el catálogo: {', '.join(unmatched)}")

    out.mkdir(parents=True, exist_ok=True)
    for stale in out.glob("*.json"):
        stale.unlink()
    details = [detail(entry, row, data) for entry, row, data in entries if data and has_detail(entry)]
    id_to_similar = similar_studies(details)
    id_to_name = {d["id"]: d["nombre"] for d in details}
    # Frases de `similares_asistido.py`; un par que ya no es parecido queda sin frase.
    explained = imiv_dir / "asistido" / "modelo_similares.csv"
    pair_to_reason = {(r["id"], r["similar"]): r["por_que"] for r in read_csv(explained)} if explained.exists() else {}
    for d in details:
        d["similares"] = [
            {**s, "nombre": id_to_name[s["id"]], "por_que": pair_to_reason.get((d["id"], s["id"]))}
            for s in id_to_similar.get(d["id"], [])
        ]
        write_json(out / f"{d['id']}.json", d)
    # Para que el front compare el proyecto dibujado con los estudios, en la misma escala.
    stats, vectors = study_vectors(details)
    write_json(out / "vectores.json", {
        "categorias": USE_CATEGORIES,
        "tipologia_categoria": TIPOLOGIA_TO_CATEGORY,
        "columnas": [[round(mean, VECTOR_DIGITS), round(sd, VECTOR_DIGITS)] for mean, sd in stats],
        "estudios": [
            {"id": d["id"], "grupo": d["grupo"], "nombre": d["nombre"], "v": [round(x, VECTOR_DIGITS) for x in vectors[d["id"]]]}
            for d in details if d["id"] in vectors
        ],
    })
    size = write_json(out / "index.json", {"estudios": [e for e, _, _ in entries]})
    print(f"index.json: {len(entries)} estudios, {size / 1e3:.0f} kB; {len(details)} archivos de detalle, {len(id_to_similar)} con similares")
    return len(entries), len(details)


def main():
    parser = argparse.ArgumentParser(description="Arma la capa de informes de mitigación (IMIV) del front.")
    parser.add_argument("--imiv", required=True, type=Path, help="Carpeta data/imiv/")
    parser.add_argument("--out", required=True, type=Path, help="Carpeta de salida, public/data/imiv/")
    args = parser.parse_args()
    build(args.imiv, args.out)


if __name__ == "__main__":
    main()
