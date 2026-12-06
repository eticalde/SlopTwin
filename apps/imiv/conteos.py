import csv
import datetime as dt
import re
import sys
import unicodedata
import warnings
from collections import Counter, defaultdict
from enum import Enum
from pathlib import Path

import openpyxl
import xlrd

from fetch import ZONES

warnings.filterwarnings("ignore")

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "data" / "imiv" / "docs"
OUT = ROOT / "data" / "imiv"
CONVENCIONES_CSV = OUT / "convenciones_acceso.csv"

COLUMNS = [
    "zona", "informe", "archivo", "hoja", "cruce", "calle_1", "calle_2", "fecha", "dia_tipo",
    "hora_inicio", "minutos", "movimiento", "acceso", "veh", "veh_eq",
]

# Planillas que no son conteos vehiculares por movimiento.
EXCLUDE = [
    "peat", "satura", "fsat", "ciclos", "paradero", "densidad", "cola", "tiempos_de_viaje",
    "tiempo_de_viaje", "mediciones_de_viaje", "velocidad", "accidente", "inducido", "flujos_proy",
    "tasas", "pv2", "medicionesx",
]

# Cabeceras de clase, comparadas en minúsculas y sin espacios ni puntuación (ver `compactar`).
MOTOR_SUBCADENAS = ("auto", "liv", "tax", "tx", "bus", "cam", "moto", "furg", "escolar", "troncal", "minib")
MOTOR_PREFIJOS = ("col", "art", "c2e", "c+2e")
MOTOR_CODIGOS = ("vl", "bu", "buar", "bart", "biu", "ob", "fesc")
VEHICULOS_SIN_CLASE = ("veh", "vehiculo")
BICICLETA_PREFIJO = "bic"
TOTAL_SUBCADENAS = ("veq", "total", "suma", "tveh", "+cam", "%")

MONTHS = {
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7,
    "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
}

# Hojas de flujos proyectados, no medidos. Los códigos de situación van como palabra aparte del
# nombre de la hoja («BBDD_VEH_SB»): SB es la situación base y SP, SC, SCP y SCPM la situación con
# proyecto, sin y con mitigación. SA, la situación actual, es la medición y se lee.
CODIGOS_SITUACION_PROYECTADA = {"sb", "sp", "sc", "scp", "scpm"}
PALABRAS_SITUACION_PROYECTADA = ("situacion base", "con proyecto", "proyectad", "futur")

# Letras de `acceso`, las mismas del `SENTIDO` de las planillas («S - N», «O - P»).
PUNTO_CARDINAL_TO_LETRA = {"norte": "N", "sur": "S", "oriente": "O", "poniente": "P"}
# Celda de leyenda que da el punto cardinal de un acceso numérico: «1_NORTE», «Acceso 2: Oriente».
LEYENDA_ACCESO_RE = re.compile(r"^(?:acceso\s*)?(\d)\s*[_.:-]?\s*(norte|sur|oriente|poniente)$")


class ConvencionAcceso(Enum):
    """Numeración de accesos de un informe cuyas planillas no dicen el punto cardinal de cada dígito."""

    HORARIA = "horaria"
    ALTERNA = "alterna"


CONVENCION_TO_DIGITO_LETRA = {
    ConvencionAcceso.HORARIA: {"1": "N", "2": "O", "3": "S", "4": "P"},
    ConvencionAcceso.ALTERNA: {"1": "N", "2": "S", "3": "P", "4": "O"},
}

MINUTOS_CUARTO = 15
CODIGOS_CUARTO = range(1, 5)

TIME_RE = re.compile(r"(\d{1,2}):(\d{2})(?::\d{2})?")
DATE_RE = re.compile(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})")
ISO_RE = re.compile(r"(\d{4})-(\d{2})-(\d{2})")


def norm(value) -> str:
    text = unicodedata.normalize("NFKD", str(value or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", text).strip().lower()


def compactar(header: str) -> str:
    """Quita espacios, puntos, guiones, guiones bajos y comas de una cabecera normalizada.

    Args:
        header: cabecera normalizada con `norm`.

    Returns:
        La cabecera compactada, como «c+2e» para «cam + 2 e».
    """
    return re.sub(r"[\s.\-_,]", "", header)


def es_total(header: str) -> bool:
    """Indica si una cabecera es un total o un equivalente de otras columnas.

    Args:
        header: cabecera compactada con `compactar`.

    Returns:
        True si la cabecera nombra un total.
    """
    return any(s in header for s in TOTAL_SUBCADENAS)


def es_motor(header: str) -> bool:
    """Indica si una cabecera nombra una clase de vehículo motorizado.

    Args:
        header: cabecera compactada con `compactar`.

    Returns:
        True para autos, taxis, buses, camiones, motos y transporte escolar; False para bicicletas y totales.
    """
    if not header or header.startswith(BICICLETA_PREFIJO) or es_total(header):
        return False
    return (
        header in MOTOR_CODIGOS
        or header.startswith(MOTOR_PREFIJOS)
        or any(s in header for s in MOTOR_SUBCADENAS)
    )


def columnas_motor(heads):
    """Columnas de vehículos motorizados de una fila de cabecera.

    Las clases van de izquierda a derecha y terminan en el primer total: lo que viene después
    (equivalentes, subtotales, una segunda tabla) no se suma. «VEH» o «VEHICULO» sin otra
    palabra son los autos cuando abren las clases; después de otras clases son su total.

    Args:
        heads: cabeceras normalizadas con `norm`, en el orden de la planilla.

    Returns:
        Índices de las columnas que suman `veh`.
    """
    columnas = []
    for j, head in enumerate(heads):
        header = compactar(head)
        if columnas and (es_total(header) or header in VEHICULOS_SIN_CLASE):
            break
        if (not columnas and header in VEHICULOS_SIN_CLASE) or es_motor(header):
            columnas.append(j)
    return columnas


def number(value):
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    try:
        return float(str(value).replace(",", "."))
    except ValueError:
        return None


def read_sheets(path: Path):
    """Entrega (nombre de hoja, filas) con fechas ya convertidas."""
    if path.suffix.lower() == ".xls":
        book = xlrd.open_workbook(str(path))
        for sheet in book.sheets():
            rows = []
            for r in range(sheet.nrows):
                row = []
                for c in range(sheet.ncols):
                    cell = sheet.cell(r, c)
                    if cell.ctype == xlrd.XL_CELL_DATE:
                        try:
                            row.append(xlrd.xldate_as_datetime(cell.value, book.datemode))
                        except Exception:
                            row.append(cell.value)
                    else:
                        row.append(cell.value)
                rows.append(row)
            yield sheet.name, rows
    else:
        book = openpyxl.load_workbook(str(path), read_only=True, data_only=True)
        for sheet in book.worksheets:
            rows = [list(r) for r in sheet.iter_rows(values_only=True)]
            yield sheet.title, rows


def parse_date(value):
    if isinstance(value, dt.datetime):
        return value.date() if value.year > 1950 else None
    if isinstance(value, dt.date):
        return value
    text = str(value or "")
    m = DATE_RE.search(text)
    if m:
        d, mo, y = (int(g) for g in m.groups())
        try:
            return dt.date(y, mo, d)
        except ValueError:
            return None
    m = ISO_RE.search(text)
    if m:
        return dt.date(*(int(g) for g in m.groups()))
    m = re.search(r"(\d{1,2}) de ([a-z]+) de (\d{4})", norm(text))
    if m and m.group(2) in MONTHS:
        return dt.date(int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)))
    return None


def parse_time(value):
    """(minutos desde medianoche, duración del intervalo o None)."""
    if value is None or value == "":
        return None, None
    if isinstance(value, dt.datetime):
        return value.hour * 60 + value.minute, None
    if isinstance(value, dt.time):
        return value.hour * 60 + value.minute, None
    if isinstance(value, (int, float)):
        if 0 <= value < 1:
            minutes = round(value * 24 * 60)
            return minutes, None
        if float(value).is_integer() and 0 <= value < 24:
            return int(value) * 60, None
        if float(value).is_integer() and 100 <= value < 2400:
            return int(value) // 100 * 60 + int(value) % 100, None
        return None, None
    times = TIME_RE.findall(str(value))
    if not times:
        return None, None
    start = int(times[0][0]) * 60 + int(times[0][1])
    length = None
    if len(times) > 1:
        end = int(times[1][0]) * 60 + int(times[1][1])
        length = (end - start) % (24 * 60) or None
    return start, length


def parse_quarter(value):
    """Cuarto «12.3» = hora 12, tercer cuarto."""
    x = number(value)
    if x is None:
        return None
    hour = int(x)
    quarter = round((x - hour) * 10)
    if not 0 <= hour < 24 or not 1 <= quarter <= 4:
        return None
    return hour * 60 + (quarter - 1) * MINUTOS_CUARTO


def day_type(date, *hints):
    if date:
        wd = date.weekday()
        return "sabado" if wd == 5 else "domingo" if wd == 6 else "laboral"
    for hint in hints:
        h = norm(hint)
        if "sab" in h:
            return "sabado"
        if "dom" in h:
            return "domingo"
        if any(d in h for d in ("lun", "mar", "mie", "jue", "vie", "laboral")):
            return "laboral"
    return ""


def split_streets(name: str):
    parts = re.split(r"\s*/\s*|\s+con\s+|\s*-\s*|\s+y\s+", name.strip(), maxsplit=1, flags=re.I)
    if len(parts) == 2 and all(parts):
        return parts[0].strip(), parts[1].strip()
    return "", ""


def access_of(mov: str, sentido: str = "") -> str:
    """Acceso por el que entra un movimiento.

    Args:
        mov: código del movimiento, como «21».
        sentido: sentido de la planilla, como «S - N»; vacío si no lo trae.

    Returns:
        La letra del origen del sentido. Sin sentido, el primer dígito de un movimiento de dos
        dígitos, que la leyenda del informe traduce después a letra. Vacío si no hay ninguno.
    """
    if sentido.strip():
        return sentido.split("-")[0].strip().upper()
    digits = re.sub(r"\D", "", mov)
    return digits[0] if len(digits) == 2 else ""


def leyenda_accesos(rows):
    """Pares (dígito, letra) de las celdas que nombran un acceso numérico, como «1_NORTE».

    Args:
        rows: filas de una hoja.

    Returns:
        Conjunto de pares, como {("1", "N"), ("2", "O")}.
    """
    pares = set()
    for row in rows:
        for value in row:
            if not isinstance(value, str):
                continue
            m = LEYENDA_ACCESO_RE.match(norm(value))
            if m:
                pares.add((m.group(1), PUNTO_CARDINAL_TO_LETRA[m.group(2)]))
    return pares


def clean_cruce(text: str) -> str:
    text = re.sub(r"^\s*intersecci[oó]n\s*:?\s*", "", str(text), flags=re.I)
    return re.sub(r"\s+", " ", text).strip()


def find_header(rows):
    """Fila de cabecera de una tabla larga, con las columnas que importan."""
    for i, row in enumerate(rows[:15]):
        heads = [norm(v) for v in row]
        cols = {}
        for j, h in enumerate(heads):
            if h in ("mov", "movimiento", "mov."):
                cols.setdefault("mov", j)
            elif h in ("hora", "hora1", "hora inicio"):
                cols.setdefault("hora", j)
            elif h == "min":
                cols.setdefault("min", j)
            elif h == "cuarto":
                cols.setdefault("cuarto", j)
            elif h == "etiquetas de fila":
                cols.setdefault("intervalo", j)
            elif h in ("interseccion", "lugar", "nombre", "nombre pc", "cruce"):
                cols.setdefault("nombre", j)
            elif h in ("pc", "punto", "punto de control"):
                cols.setdefault("pc", j)
            elif h == "fecha":
                cols.setdefault("fecha", j)
            elif h in ("dia", "día"):
                cols.setdefault("dia", j)
            elif h in ("veq", "total_veq"):
                cols.setdefault("veq", j)
            elif h == "sentido":
                cols.setdefault("sentido", j)
        classes = columnas_motor(heads)
        has_time = any(k in cols for k in ("hora", "cuarto", "intervalo"))
        if "mov" in cols and has_time and len(classes) >= 2:
            cols["clases"] = classes
            return i, cols
    return None, None


def read_long(rows, sheet):
    start, cols = find_header(rows)
    if cols is None:
        return []
    records = []
    for row in rows[start + 1:]:
        def cell(key):
            j = cols.get(key)
            return row[j] if j is not None and j < len(row) else None

        mov = cell("mov")
        if mov is None or str(mov).strip() == "":
            continue
        if isinstance(mov, float) and mov.is_integer():
            mov = int(mov)
        counts = [number(row[j]) for j in cols["clases"] if j < len(row)]
        counts = [c for c in counts if c is not None]
        if not counts:
            continue

        minute, length = None, None
        date = parse_date(cell("fecha"))
        if "intervalo" in cols:
            minute, length = parse_time(cell("intervalo"))
            date = date or parse_date(cell("intervalo"))
        if minute is None and "cuarto" in cols:
            minute = parse_quarter(cell("cuarto"))
            length = MINUTOS_CUARTO if minute is not None else None
        if minute is None and "hora" in cols:
            minute, length = parse_time(cell("hora"))
            extra = number(cell("min"))
            if minute is not None and extra is not None and minute % 60 == 0:
                minute += int(extra)
        if minute is None:
            continue

        name = cell("nombre")
        pc = cell("pc")
        if isinstance(pc, float) and pc.is_integer():
            pc = int(pc)
        cruce = clean_cruce(name) if name not in (None, "") else (f"PC {pc}" if pc not in (None, "") else "")
        if not cruce:
            continue
        veq = number(cell("veq"))
        records.append({
            "hoja": sheet,
            "cruce": cruce,
            "fecha": date,
            "dia_tipo": day_type(date, cell("dia"), sheet),
            "minuto": minute,
            "minutos": length,
            "movimiento": str(mov).strip(),
            "acceso": access_of(str(mov), str(cell("sentido") or "")),
            "veh": sum(counts),
            "veh_eq": veq,
        })
    return records


def read_blocks(rows, sheet):
    """Formato de láminas: un bloque de columnas por movimiento."""
    flat = [[str(v) if v is not None else "" for v in row] for row in rows]
    cruce, date = "", None
    for row in flat[:12]:
        for v in row:
            if not cruce and re.search(r"intersecci[oó]n\s*:", v, re.I):
                cruce = clean_cruce(v)
            if date is None and re.search(r"fecha\s*:", v, re.I):
                date = parse_date(v.split(":", 1)[1])
    if not cruce:
        return []

    markers = []
    for r, row in enumerate(flat):
        for c, v in enumerate(row):
            m = re.search(r"movimiento\s*:?\s*([\w.-]+)", v, re.I)
            if m:
                markers.append((r, c, m.group(1)))
    if not markers:
        return []

    records = []
    marker_rows = sorted({r for r, _, _ in markers})
    for r, c, mov in markers:
        if r + 1 >= len(flat):
            continue
        header = [norm(v) for v in flat[r + 1]]
        hora_cols = [j for j in range(max(0, c - 5), min(len(header), c + 2)) if header[j] == "hora"]
        if not hora_cols:
            continue
        hc = hora_cols[-1] if hora_cols[-1] <= c else hora_cols[0]
        fin = next((j for j in range(hc + 1, len(header)) if not header[j] or header[j] == "hora"), len(header))
        classes = [hc + 1 + j for j in columnas_motor(header[hc + 1:fin])]
        if not classes:
            continue
        sentido = ""
        for v in flat[r][c + 1:c + 14]:
            m = re.search(r"sentido\s*:?\s*(.+)", v, re.I)
            if m:
                sentido = m.group(1).strip()
                break
        end = next((x for x in marker_rows if x > r), len(flat))
        for row in rows[r + 2:end]:
            if hc >= len(row):
                continue
            minute, length = parse_time(row[hc])
            if minute is None or not TIME_RE.search(str(row[hc])):
                continue
            counts = [number(row[j]) for j in classes if j < len(row)]
            counts = [x for x in counts if x is not None]
            if not counts:
                continue
            records.append({
                "hoja": sheet,
                "cruce": cruce,
                "fecha": date,
                "dia_tipo": day_type(date, sheet),
                "minuto": minute,
                "minutos": length,
                "movimiento": mov,
                "acceso": access_of(mov, sentido),
                "veh": sum(counts),
                "veh_eq": None,
            })
    return records


def corregir_cuartos(records):
    """Lee como cuartos de hora las horas de inicio escritas como código de cuarto.

    Algunas planillas anotan 07:01, 07:02, 07:03 y 07:04 para el primer al cuarto cuarto de
    las 07h. Se corrige solo una hoja y fecha cuyas horas sin duración caen todas en los minutos
    01 a 04 y usan más de un código; cualquier otro minuto deja la hoja intacta.

    Args:
        records: registros con `archivo`, `hoja`, `fecha`, `minuto` y `minutos`; se modifican en el lugar.

    Returns:
        None.
    """
    hoja_to_registros = defaultdict(list)
    for rec in records:
        if not rec["minutos"]:
            hoja_to_registros[(rec["archivo"], rec["hoja"], rec["fecha"])].append(rec)
    for registros in hoja_to_registros.values():
        codigos = {rec["minuto"] % 60 for rec in registros}
        if len(codigos) < 2 or not codigos <= set(CODIGOS_CUARTO):
            continue
        for rec in registros:
            hora, codigo = divmod(rec["minuto"], 60)
            rec["minuto"] = hora * 60 + (codigo - 1) * MINUTOS_CUARTO
            rec["minutos"] = MINUTOS_CUARTO


def fill_lengths(records):
    """Duración del intervalo cuando la planilla no la dice: el paso entre conteos seguidos."""
    groups = defaultdict(set)
    for rec in records:
        groups[(rec["archivo"], rec["hoja"], rec["cruce"], rec["movimiento"], rec["fecha"])].add(rec["minuto"])
    steps = {}
    for key, minutes in groups.items():
        ordered = sorted(minutes)
        diffs = [b - a for a, b in zip(ordered, ordered[1:]) if b > a]
        steps[key] = min(diffs) if diffs else 15
    for rec in records:
        if not rec["minutos"]:
            step = steps[(rec["archivo"], rec["hoja"], rec["cruce"], rec["movimiento"], rec["fecha"])]
            rec["minutos"] = step if step in (5, 10, 15, 30, 60) else 15


def es_hoja_proyectada(sheet: str) -> bool:
    """Indica si una hoja trae flujos proyectados a otra situación en vez de conteos medidos.

    Args:
        sheet: nombre de la hoja, tal como viene en la planilla.

    Returns:
        True si el nombre lleva un código de situación base o con proyecto, o lo dice en palabras.
    """
    nombre = norm(sheet)
    palabras = set(re.split(r"[^a-z0-9]+", nombre))
    return bool(palabras & CODIGOS_SITUACION_PROYECTADA) or any(p in nombre for p in PALABRAS_SITUACION_PROYECTADA)


def cruces_solo_proyectados(zona, medidos, proyectados):
    """Pendientes por los cruces que solo aparecen en hojas de flujos proyectados.

    Args:
        zona: zona de los registros.
        medidos: registros leídos de hojas medidas, con `informe` y `cruce`.
        proyectados: registros de hojas proyectadas, con `informe`, `archivo`, `hoja` y `cruce`.

    Returns:
        Una fila de `conteos_pendientes.csv` por cruce, archivo y hoja proyectada sin medición del cruce
        en el mismo informe.
    """
    cruces_medidos = {(rec["informe"], norm(rec["cruce"])) for rec in medidos}
    pendientes = {}
    for rec in proyectados:
        if (rec["informe"], norm(rec["cruce"])) in cruces_medidos:
            continue
        clave = (rec["informe"], rec["archivo"], rec["hoja"], norm(rec["cruce"]))
        pendientes.setdefault(clave, {
            "zona": zona,
            "informe": rec["informe"],
            "archivo": rec["archivo"],
            "motivo": f"cruce «{rec['cruce']}» solo con flujos proyectados (hoja {rec['hoja']})",
        })
    return list(pendientes.values())


def traducir_accesos(records, informe_to_leyenda, informe_to_convencion):
    """Cambia cada acceso numérico por su letra, según la leyenda o la convención de su informe.

    Cada informe numera sus accesos a su manera (unos 1 norte y 2 sur, otros 1 norte y 2
    oriente), así que vale la leyenda de sus propias planillas. Un dígito que la leyenda no
    nombra, o al que le da más de una letra, queda como está. La convención de
    `convenciones_acceso.csv` se usa solo en un informe cuyas planillas no traen ningún punto
    cardinal, ni en una leyenda ni en un sentido.

    Args:
        records: registros con `informe` y `acceso`; se modifican en el lugar.
        informe_to_leyenda: pares (dígito, letra) de las leyendas de cada informe.
        informe_to_convencion: convención de accesos de los informes que la tienen.

    Returns:
        None.
    """
    informe_to_digito_letra = {}
    for informe, pares in informe_to_leyenda.items():
        digito_to_letras = defaultdict(set)
        for digito, letra in pares:
            digito_to_letras[digito].add(letra)
        informe_to_digito_letra[informe] = {d: min(ls) for d, ls in digito_to_letras.items() if len(ls) == 1}
    informes = {rec["informe"] for rec in records}
    informes_con_sentido = {rec["informe"] for rec in records if rec["acceso"] and not rec["acceso"].isdigit()}
    for informe in sorted(informes & informe_to_convencion.keys()):
        convencion = informe_to_convencion[informe]
        if informe_to_leyenda.get(informe) or informe in informes_con_sentido:
            print(f"  {informe}: sus planillas dicen los puntos cardinales, se ignora la convención {convencion.value}")
            continue
        informe_to_digito_letra[informe] = CONVENCION_TO_DIGITO_LETRA[convencion]
    for rec in records:
        digito_to_letra = informe_to_digito_letra.get(rec["informe"], {})
        rec["acceso"] = digito_to_letra.get(rec["acceso"], rec["acceso"])


def accesos_sin_letra(zona, rows):
    """Pendientes por los archivos que dejan accesos numéricos sin traducir.

    Args:
        zona: zona de las filas.
        rows: filas de `conteos_<zona>.csv`.

    Returns:
        Una fila de `conteos_pendientes.csv` por informe y archivo, con los dígitos que quedaron.
    """
    archivo_to_digitos = defaultdict(set)
    for row in rows:
        if row["acceso"].isdigit():
            archivo_to_digitos[(row["informe"], row["archivo"])].add(row["acceso"])
    return [
        {
            "zona": zona,
            "informe": informe,
            "archivo": archivo,
            "motivo": f"acceso numérico sin leyenda ni convención del informe ({', '.join(sorted(digitos))})",
        }
        for (informe, archivo), digitos in archivo_to_digitos.items()
    ]


def leer_convenciones(path: Path):
    """Convención de accesos de cada informe, según una tabla validada a mano.

    Args:
        path: CSV con columnas `informe`, `convencion` y `evidencia`.

    Returns:
        Diccionario de carpeta de informe a ConvencionAcceso; vacío si el archivo no existe.
    """
    if not path.exists():
        return {}
    with open(path, newline="", encoding="utf-8") as fh:
        return {row["informe"]: ConvencionAcceso(row["convencion"]) for row in csv.DictReader(fh)}


def wanted(path: Path) -> bool:
    rel = norm(str(path.relative_to(DOCS))).replace(" ", "_")
    if path.suffix.lower() not in (".xls", ".xlsx", ".xlsm"):
        return False
    if not re.search(r"medici|conteo|flujo", rel):
        return False
    return not any(x in rel for x in EXCLUDE)


def main(zonas):
    pending = []
    by_zone = defaultdict(list)
    read_ok = Counter()
    procesadas = set()
    informe_to_leyenda = defaultdict(set)
    informe_to_convencion = leer_convenciones(CONVENCIONES_CSV)
    for zona in zonas:
        if not (DOCS / zona).is_dir():
            print(
                f"{zona}: se omite, falta data/imiv/docs/{zona}/. Bájalo con "
                f"python3 apps/imiv/fetch.py --zones {zona} y python3 apps/imiv/publish_docs.py"
            )
            continue
        procesadas.add(zona)
        files = sorted(p for p in (DOCS / zona).rglob("*") if p.is_file() and wanted(p))
        proyectados = []
        for path in files:
            rel = path.relative_to(DOCS / zona)
            informe = rel.parts[0]
            archivo = str(rel.relative_to(informe))
            try:
                found, found_proyectados = [], []
                for sheet, rows in read_sheets(path):
                    if "obsolet" in norm(sheet):
                        continue
                    informe_to_leyenda[informe] |= leyenda_accesos(rows)
                    registros = read_long(rows, sheet) or read_blocks(rows, sheet)
                    (found_proyectados if es_hoja_proyectada(sheet) else found).extend(registros)
            except Exception as exc:
                pending.append({"zona": zona, "informe": informe, "archivo": archivo, "motivo": f"no se pudo abrir: {exc}"})
                continue
            for rec in found + found_proyectados:
                rec.update(zona=zona, informe=informe, archivo=archivo)
            proyectados += found_proyectados
            if not found:
                if not found_proyectados:
                    pending.append({"zona": zona, "informe": informe, "archivo": archivo, "motivo": "formato no reconocido"})
                continue
            by_zone[zona] += found
            read_ok[zona] += 1
        pending += cruces_solo_proyectados(zona, by_zone.get(zona, []), proyectados)

    for zona, records in by_zone.items():
        corregir_cuartos(records)
        fill_lengths(records)
        traducir_accesos(records, informe_to_leyenda, informe_to_convencion)
        seen = set()
        rows = []
        for rec in records:
            key = (rec["informe"], norm(rec["cruce"]), rec["fecha"], rec["minuto"], rec["movimiento"])
            if key in seen:
                continue
            seen.add(key)
            calle_1, calle_2 = split_streets(rec["cruce"])
            rows.append({
                "zona": zona,
                "informe": rec["informe"],
                "archivo": rec["archivo"],
                "hoja": rec["hoja"],
                "cruce": rec["cruce"],
                "calle_1": calle_1,
                "calle_2": calle_2,
                "fecha": rec["fecha"].isoformat() if rec["fecha"] else "",
                "dia_tipo": rec["dia_tipo"],
                "hora_inicio": f"{rec['minuto'] // 60 % 24:02d}:{rec['minuto'] % 60:02d}",
                "minutos": rec["minutos"],
                "movimiento": rec["movimiento"],
                "acceso": rec["acceso"],
                "veh": f"{rec['veh']:g}",
                "veh_eq": f"{rec['veh_eq']:g}" if rec["veh_eq"] is not None else "",
            })
        with open(OUT / f"conteos_{zona}.csv", "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=COLUMNS)
            writer.writeheader()
            writer.writerows(rows)
        pending += accesos_sin_letra(zona, rows)

        cruces = {(r["informe"], norm(r["cruce"])) for r in rows}
        hours = Counter(int(r["hora_inicio"][:2]) for r in rows)
        print(f"{zona}: {read_ok[zona]} archivos leídos, {len(rows)} filas, {len(cruces)} cruces")
        print("  horas:", " ".join(f"{h}h:{n}" for h, n in sorted(hours.items())))

    pendientes_csv = OUT / "conteos_pendientes.csv"
    if pendientes_csv.exists():
        with open(pendientes_csv, newline="", encoding="utf-8") as fh:
            pending += [r for r in csv.DictReader(fh) if r["zona"] not in procesadas]
    zona_to_orden = {zona: i for i, zona in enumerate(ZONES)}
    pending.sort(key=lambda r: zona_to_orden.get(r["zona"], len(zona_to_orden)))
    with open(pendientes_csv, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=["zona", "informe", "archivo", "motivo"])
        writer.writeheader()
        writer.writerows(pending)
    print(f"pendientes: {len(pending)} filas (data/imiv/conteos_pendientes.csv)")


if __name__ == "__main__":
    main(sys.argv[1:] or list(ZONES))
