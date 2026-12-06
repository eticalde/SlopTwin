import argparse
import csv
import io
import json
import math
import random
import re
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

AREAS = json.loads(Path(__file__).with_name("areas.json").read_text())
AREA = {}
BINS = 96
BIN_S = 900

CLASSES = {
    "motorway": {"vf": 100, "cap": 2000, "dem": 1.15, "lanes": 3},
    "trunk": {"vf": 70, "cap": 1900, "dem": 1.12, "lanes": 3},
    "primary": {"vf": 50, "cap": 1700, "dem": 1.08, "lanes": 3},
    "secondary": {"vf": 45, "cap": 1500, "dem": 1.0, "lanes": 2},
    "tertiary": {"vf": 40, "cap": 1200, "dem": 0.88, "lanes": 2},
    "residential": {"vf": 30, "cap": 600, "dem": 0.5, "lanes": 1},
    "unclassified": {"vf": 30, "cap": 600, "dem": 0.5, "lanes": 1},
    "link": {"vf": 40, "cap": 1500, "dem": 0.95, "lanes": 1},
}
ARTERIALS = {"motorway", "trunk", "primary", "secondary"}
# Tramos medidos que necesita un tipo de calle para usar su propio factor: con menos, uno o dos conteos fijarían el de todo el tipo.
MIN_MEASURED_SEGMENTS = 3
# Límites del factor que lleva la demanda sintética de una clase a los conteos. El tránsito sintético sobrestima
# en todas las zonas medidas, así que un factor sobre 1 sale de pocos tramos atípicos y no se extiende a la clase.
FACTOR_CLASE_MIN = 0.3
FACTOR_CLASE_MAX = 1.0
# Cómo escala una zona sus tramos sin conteo, si scripts/areas.json no fija otro en "calibracion". "clase": mediana
# de la razón conteo/estimación de su tipo de calle. "osm": ridge sobre esa razón con tipo de calle y atributos OSM.
METODO_CLASE = "clase"
METODO_OSM = "osm"
CALIBRACION_POR_DEFECTO = {"metodo": METODO_CLASE, "factor_min": FACTOR_CLASE_MIN}
# Ajuste "osm": las clases entran como diferencia respecto de primary, que no lleva columna propia.
CLASES_AJUSTE = ["secondary", "tertiary", "residential", "unclassified", "trunk", "link", "motorway"]
PENALIZACION_RIDGE = 1.0
# Minutos contados que necesita una hora de reloj para entrar, escalados a 60. Un conteo de 07:30 a 08:30 deja
# media hora en las 7 y media en las 8; con este mínimo ambas medias horas entran en vez de perderse.
MIN_MINUTOS_HORA = 30
# Acceso numérico sin leyenda en su informe ni convención en convenciones_acceso.csv: se lee con la numeración más común de los IMIV.
ACCESO_NUMERICO_TO_LETRA = {"1": "N", "2": "S", "3": "P", "4": "O"}


def road_class(highway):
    if highway.endswith("_link"):
        return "link"
    return highway


def gauss(t, mu, sd):
    return math.exp(-0.5 * ((t - mu) / sd) ** 2)


def smoothstep(a, b, t):
    x = min(max((t - a) / (b - a), 0.0), 1.0)
    return x * x * (3 - 2 * x)


def demand_shape(hour, inbound):
    am_factor = 1 + 0.2 * inbound
    pm_factor = 1 - 0.2 * inbound
    daytime = 0.1 + 0.25 * smoothstep(6, 9, hour) * (1 - smoothstep(21, 24, hour))
    am = gauss(hour, AREA.get("am_peak", 8.1), 1.0) * am_factor
    midday = 0.55 * gauss(hour, 13.6, 1.6)
    pm = gauss(hour, AREA.get("pm_peak", 18.8), 1.3) * pm_factor
    return 0.85 * (daytime + am + midday + pm)


def bpr_speed(vf, x):
    return vf / (1 + 0.5 * x**4)


def lane_flow(cap, x):
    if x <= 1:
        return cap * x
    return cap * (1 - 0.2 * min(x - 1, 1))


def parse_int(value):
    try:
        return int(str(value).split(";")[0])
    except (TypeError, ValueError):
        return None


def inbound_component(coords):
    (x0, y0), (x1, y1) = coords[0], coords[-1]
    scale = math.cos(math.radians(y0))
    dx, dy = (x1 - x0) * scale, y1 - y0
    downtown = AREA["downtown"]
    cx, cy = (downtown[0] - x0) * scale, downtown[1] - y0
    norm = math.hypot(dx, dy) * math.hypot(cx, cy)
    return (dx * cx + dy * cy) / norm if norm else 0.0


def smooth(values, passes=2):
    out = list(values)
    for _ in range(passes):
        out = [
            (out[(i - 1) % len(out)] + 2 * out[i] + out[(i + 1) % len(out)]) / 4
            for i in range(len(out))
        ]
    return out


def flat(coords, digits=6):
    flat_coords = [round(v, digits) for point in coords for v in point]
    return flat_coords


def build_segments(roads_path, rng):
    elements = json.loads(Path(roads_path).read_text())["elements"]
    segments = []
    for element in elements:
        tags = element["tags"]
        cls = road_class(tags["highway"])
        params = CLASSES[cls]
        coords = [(p["lon"], p["lat"]) for p in element["geometry"]]
        if len(coords) < 2:
            continue
        vf = min(parse_int(tags.get("maxspeed")) or params["vf"], 120)
        oneway = tags.get("oneway")
        total_lanes = parse_int(tags.get("lanes"))
        if oneway == "-1":
            coords = coords[::-1]
            oneway = "yes"
        if oneway in ("yes", "reversible", "alternating"):
            directions = [("fwd", coords, total_lanes or params["lanes"])]
        else:
            fwd = parse_int(tags.get("lanes:forward"))
            bwd = parse_int(tags.get("lanes:backward"))
            half = max(1, (total_lanes or 2 * max(1, params["lanes"] - 1)) // 2)
            directions = [
                ("fwd", coords, fwd or half),
                ("bwd", coords[::-1], bwd or half),
            ]
        segment_noise = math.exp(rng.gauss(0, 0.12))
        for direction, line, lanes in directions:
            inbound = inbound_component(line)
            jitter = smooth([rng.gauss(0, 0.05) for _ in range(BINS)])
            demand = []
            for b in range(BINS):
                hour = (b + 0.5) * BIN_S / 3600
                demand.append(params["dem"] * segment_noise * demand_shape(hour, inbound) * (1 + jitter[b]))
            segments.append(
                {
                    "id": f"{element['id']}-{direction}",
                    "osm_id": element["id"],
                    "name": tags.get("name", ""),
                    "cls": cls,
                    "dir": direction,
                    "oneway": len(directions) == 1,
                    "lanes": lanes,
                    "vf": vf,
                    "coords": flat(line),
                    "demand": demand,
                }
            )
    return segments


def finish_segments(segments):
    """Velocidad BPR y flujo por bin a partir de la demanda relativa a la capacidad."""
    for seg in segments:
        cap = CLASSES[seg["cls"]]["cap"]
        demand = seg.pop("demand")
        speeds = [round(max(bpr_speed(seg["vf"], x), 4.0), 1) for x in demand]
        flows = [round(lane_flow(cap, x) * seg["lanes"]) for x in demand]
        seg["speed"] = speeds
        seg["flow"] = flows


def hourly_counts(imiv, area_id):
    """Autos por hora en día laboral, por tramo de acceso y por cruce, desde los conteos IMIV."""
    counts_path = imiv / f"conteos_{area_id}.csv"
    if not counts_path.exists():
        return {}, []
    rows = list(csv.DictReader(counts_path.open(encoding="utf-8")))
    cruces = {(r["informe"], r["cruce"]): r for r in csv.DictReader((imiv / f"cruces_{area_id}.csv").open(encoding="utf-8"))}
    accesos = {}
    for r in csv.DictReader((imiv / f"accesos_{area_id}.csv").open(encoding="utf-8")):
        if r["segmento"]:
            accesos[(r["informe"], r["cruce"], r["acceso"])] = r["segmento"]

    # (clave, fecha, hora) -> autos contados y minutos cubiertos
    sums = defaultdict(float)
    covered = defaultdict(set)
    for r in rows:
        if r["dia_tipo"] != "laboral":
            continue
        start = int(r["hora_inicio"][:2]) * 60 + int(r["hora_inicio"][3:])
        minutes = int(r["minutos"])
        if minutes > 60:
            continue
        hour = start // 60
        side = ACCESO_NUMERICO_TO_LETRA.get(r["acceso"], r["acceso"])
        for key in (("seg", accesos.get((r["informe"], r["cruce"], side))), ("cruce", (r["informe"], r["cruce"]))):
            if key[1] is None:
                continue
            sums[(key, r["fecha"], hour)] += float(r["veh"])
            covered[(key, r["fecha"], hour)].update(range(start, start + minutes))

    per_day = defaultdict(lambda: defaultdict(list))
    for (key, fecha, hour), total in sums.items():
        minutes = len(covered[(key, fecha, hour)])
        if minutes >= MIN_MINUTOS_HORA:
            per_day[key][hour].append(total * 60 / minutes)

    by_segment = {}
    points = []
    for key, hours in per_day.items():
        means = {h: sum(v) / len(v) for h, v in hours.items()}
        if key[0] == "seg":
            by_segment[key[1]] = means
            continue
        meta = cruces.get(key[1])
        if not meta or not meta["lon"]:
            continue
        informe = key[1][0]
        fechas = sorted({r["fecha"] for r in rows if (r["informe"], r["cruce"]) == key[1] and r["fecha"]})
        flow = [round(means[h]) if h in means else None for h in range(24)]
        points.append({
            "cruce": key[1][1],
            "estudio": informe[11:].replace("_", " "),
            "fecha": fechas[0] if fechas else informe[:10],
            "lon": float(meta["lon"]),
            "lat": float(meta["lat"]),
            "flow": flow,
        })
    return by_segment, points


def osm_features(seg):
    """Fila del ajuste "osm": intercepto, tipo de calle, log de pistas, velocidad máxima sobre la de su tipo y un sentido."""
    row = [1.0] + [1.0 if seg["cls"] == cls else 0.0 for cls in CLASES_AJUSTE]
    row += [math.log(seg["lanes"]), (seg["vf"] - CLASSES[seg["cls"]]["vf"]) / 10, 1.0 if seg["oneway"] else 0.0]
    return row


def solve(matrix, vector):
    """Resuelve matrix · x = vector por eliminación de Gauss con pivoteo parcial."""
    n = len(vector)
    rows = [list(matrix[i]) + [vector[i]] for i in range(n)]
    for col in range(n):
        pivot = max(range(col, n), key=lambda r: abs(rows[r][col]))
        rows[col], rows[pivot] = rows[pivot], rows[col]
        for r in range(n):
            if r != col and rows[r][col]:
                ratio = rows[r][col] / rows[col][col]
                rows[r] = [a - ratio * b for a, b in zip(rows[r], rows[col])]
    return [rows[i][n] / rows[i][i] for i in range(n)]


def fit_ridge(rows, targets):
    """Ridge (XᵀX + λI) β = Xᵀy sin penalizar el intercepto."""
    k = len(rows[0])
    xtx = [[sum(r[i] * r[j] for r in rows) + (PENALIZACION_RIDGE if i == j and i > 0 else 0.0) for j in range(k)] for i in range(k)]
    xty = [sum(r[i] * y for r, y in zip(rows, targets)) for i in range(k)]
    return solve(xtx, xty)


def scale_by_osm(segments, scales, factor_min):
    """Escala cada tramo sin conteo con exp(Xβ) de un ridge sobre log(escala) de los tramos medidos de la zona.

    Args:
        segments: tramos de la zona; los medidos ya llevan su conteo.
        scales: (tramo medido, escala medida/sintética) de la zona.
        factor_min: piso del factor de un tramo sin conteo.

    Returns:
        Método, límites, coeficientes y factor mediano por tipo de calle, para meta.json.
    """
    beta = fit_ridge([osm_features(seg) for seg, _ in scales], [math.log(scale) for _, scale in scales])
    class_to_factors = defaultdict(list)
    for seg in segments:
        if seg.get("measured"):
            continue
        level = math.exp(sum(b * x for b, x in zip(beta, osm_features(seg))))
        factor = min(max(level, factor_min), FACTOR_CLASE_MAX)
        seg["demand"] = [x * factor for x in seg["demand"]]
        seg["measured"] = False
        class_to_factors[seg["cls"]].append(factor)
    names = ["intercepto"] + [f"clase_{cls}" for cls in CLASES_AJUSTE] + ["log_pistas", "vf_sobre_clase_10kmh", "un_sentido"]
    return {
        "metodo": METODO_OSM,
        "limits": [factor_min, FACTOR_CLASE_MAX],
        "measured_segments": len(scales),
        "coefficients": {name: round(b, 4) for name, b in zip(names, beta)},
        "classes": {
            cls: {"segments": len(factors), "median_factor": round(sorted(factors)[len(factors) // 2], 4)}
            for cls, factors in sorted(class_to_factors.items())
        },
    }


def calibrate(segments, measured, metodo, factor_min):
    """Tramos medidos toman el conteo; el resto escala su demanda según el método de calibración de la zona.

    Con el método "clase", cada tramo sin conteo usa la mediana de la razón medido/sintético de su clase. Una clase
    con menos de MIN_MEASURED_SEGMENTS tramos medidos usa el factor general: volumen medido sobre volumen estimado de
    todos los tramos medidos. Con el método "osm", usa el ajuste de scale_by_osm.

    Args:
        segments: tramos de la zona con su demanda sintética.
        measured: autos por hora contados, por tramo y hora.
        metodo: "clase" u "osm".
        factor_min: piso del factor de un tramo sin conteo; el techo es FACTOR_CLASE_MAX.

    Returns:
        Calibración para meta.json: con "clase", el factor de cada clase y si es propio o general.
    """
    factors = defaultdict(list)
    scales = []
    measured_volume = estimated_volume = 0.0
    by_id = {seg["id"]: seg for seg in segments}
    for seg_id, hours in measured.items():
        seg = by_id.get(seg_id)
        if not seg:
            continue
        cap = CLASSES[seg["cls"]]["cap"] * seg["lanes"]
        target, synthetic = {}, {}
        for hour, flow in hours.items():
            bins = range(hour * 4, hour * 4 + 4)
            target[hour] = min(flow / cap, 1.0)
            synthetic[hour] = sum(seg["demand"][b] for b in bins) / 4
        mean_syn = sum(synthetic.values()) / len(synthetic)
        mean_meas = sum(target.values()) / len(target)
        if mean_syn <= 0 or mean_meas <= 0:
            continue
        scale = mean_meas / mean_syn
        factors[seg["cls"]].append(scale)
        scales.append((seg, scale))
        measured_volume += mean_meas * cap
        estimated_volume += mean_syn * cap
        demand = [x * scale for x in seg["demand"]]
        for hour, x in target.items():
            for b in range(hour * 4, hour * 4 + 4):
                demand[b] = x
        seg["demand"] = demand
        seg["measured"] = True
        seg["measured_hours"] = sorted(target)

    if metodo == METODO_OSM:
        return scale_by_osm(segments, scales, factor_min)
    medians = {cls: sorted(v)[len(v) // 2] for cls, v in factors.items() if len(v) >= MIN_MEASURED_SEGMENTS}
    overall = measured_volume / estimated_volume if estimated_volume else 1.0
    class_to_factor = {cls: min(max(medians.get(cls, overall), factor_min), FACTOR_CLASE_MAX) for cls in {s["cls"] for s in segments}}
    for seg in segments:
        if seg.get("measured"):
            continue
        seg["demand"] = [x * class_to_factor[seg["cls"]] for x in seg["demand"]]
        seg["measured"] = False
    return {
        "min_segments": MIN_MEASURED_SEGMENTS,
        "overall": round(overall, 4),
        "classes": {
            cls: {"measured_segments": len(factors[cls]), "factor": round(factor, 4), "own": cls in medians}
            for cls, factor in sorted(class_to_factor.items())
        },
    }


def polyline_length_m(coords):
    total = 0.0
    for (x0, y0), (x1, y1) in zip(coords, coords[1:]):
        dx = (x1 - x0) * 111320 * math.cos(math.radians((y0 + y1) / 2))
        dy = (y1 - y0) * 110540
        total += math.hypot(dx, dy)
    return total


def network_profile(segments):
    weighted_ratio = [0.0] * BINS
    weighted_speed = [0.0] * BINS
    weight = 0.0
    for seg in segments:
        if seg["cls"] not in ARTERIALS:
            continue
        pts = list(zip(seg["coords"][0::2], seg["coords"][1::2]))
        length = polyline_length_m(pts)
        weight += length
        for b in range(BINS):
            weighted_ratio[b] += length * seg["speed"][b] / seg["vf"]
            weighted_speed[b] += length * seg["speed"][b]
    ratio = [round(v / weight, 3) for v in weighted_ratio]
    speed = [round(v / weight, 1) for v in weighted_speed]
    return ratio, speed


def inside(lon, lat, pad=0.0):
    west, south, east, north = AREA["bbox"]
    return west - pad <= lon <= east + pad and south - pad <= lat <= north + pad


def read_gtfs(zf, name):
    with zf.open(name) as fh:
        return list(csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")))


def seconds(hms):
    h, m, s = (int(v) for v in hms.split(":"))
    return h * 3600 + m * 60 + s


def longest_run_inside(points, pad):
    best, current = [], []
    for lon, lat in points:
        if inside(lon, lat, pad):
            current.append((lon, lat))
        else:
            if len(current) > len(best):
                best = current
            current = []
    if len(current) > len(best):
        best = current
    return best


def bph_from_frequencies(zf, trips):
    shape_bph = {}
    shape_meta = {}
    for row in read_gtfs(zf, "frequencies.txt"):
        trip = trips.get(row["trip_id"])
        if not trip:
            continue
        start, end = seconds(row["start_time"]), seconds(row["end_time"])
        per_hour = 3600 / int(row["headway_secs"])
        bph = shape_bph.setdefault(trip["shape_id"], [0.0] * BINS)
        for b in range(BINS):
            t = (b + 0.5) * BIN_S
            for offset in (0, 86400):
                if start <= t + offset < end:
                    bph[b] += per_hour
        shape_meta[trip["shape_id"]] = trip
    return shape_bph, shape_meta


def bph_from_stop_times(zf, trips, local_stops):
    first_seen = {}
    with zf.open("stop_times.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            if row["stop_id"] not in local_stops or row["trip_id"] not in trips:
                continue
            t = seconds(row["arrival_time"] or row["departure_time"])
            trip_id = row["trip_id"]
            if trip_id not in first_seen or t < first_seen[trip_id]:
                first_seen[trip_id] = t
    shape_bph = {}
    shape_meta = {}
    for trip_id, t in first_seen.items():
        trip = trips[trip_id]
        bph = shape_bph.setdefault(trip["shape_id"], [0.0] * BINS)
        for b in range(BINS):
            center = (b + 0.5) * BIN_S
            delta = (t - center + 43200) % 86400 - 43200
            if -1800 <= delta < 1800:
                bph[b] += 1
        shape_meta[trip["shape_id"]] = trip
    return shape_bph, shape_meta


def build_transit(gtfs_path):
    zf = zipfile.ZipFile(gtfs_path)
    stops = []
    for row in read_gtfs(zf, "stops.txt"):
        if not row["stop_lon"] or not row["stop_lat"]:
            continue
        lon, lat = float(row["stop_lon"]), float(row["stop_lat"])
        if not inside(lon, lat, 0.001):
            continue
        location_type = row.get("location_type") or "0"
        if location_type not in ("0", "1"):
            continue
        is_station = location_type == "1"
        if not is_station and row.get("parent_station"):
            continue
        name = row["stop_name"]
        code = row.get("stop_code") or row["stop_id"]
        prefixed = re.match(r"^(P[A-Z]\d+)-(.+)$", name)
        if prefixed:
            code, name = prefixed.groups()
        stops.append(
            {
                "id": row["stop_id"],
                "code": code,
                "name": re.sub(r"\s+", " ", name).strip(),
                "kind": AREA.get("station_kind", "metro") if is_station else "bus",
                "lon": round(lon, 6),
                "lat": round(lat, 6),
            }
        )

    routes = {r["route_id"]: r for r in read_gtfs(zf, "routes.txt")}
    services = AREA["services"]
    if services == "weekday":
        services = [c["service_id"] for c in read_gtfs(zf, "calendar.txt") if c["wednesday"] == "1"]
    services = set(services)
    trips = {
        t["trip_id"]: t
        for t in read_gtfs(zf, "trips.txt")
        if t["service_id"] in services and routes.get(t["route_id"], {}).get("route_type") == "3"
    }

    shape_points = {}
    with zf.open("shapes.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            shape_points.setdefault(row["shape_id"], []).append(
                (int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"]))
            )

    if AREA["bph_from"] == "frequencies":
        shape_bph, shape_meta = bph_from_frequencies(zf, trips)
    else:
        local_stops = {
            row["stop_id"]
            for row in read_gtfs(zf, "stops.txt")
            if row["stop_lon"] and row["stop_lat"] and inside(float(row["stop_lon"]), float(row["stop_lat"]))
        }
        shape_bph, shape_meta = bph_from_stop_times(zf, trips, local_stops)

    buses = []
    for shape_id, bph in shape_bph.items():
        points = sorted(shape_points.get(shape_id, []))
        run = longest_run_inside([(lon, lat) for _, lon, lat in points], 0.0005)
        if len(run) < 2 or polyline_length_m(run) < 300:
            continue
        trip = shape_meta[shape_id]
        route = routes[trip["route_id"]]
        buses.append(
            {
                "id": shape_id,
                "route": route["route_short_name"],
                "headsign": trip.get("trip_headsign") or route.get("route_long_name", ""),
                "color": "#" + (route["route_color"] or "00929E"),
                "coords": flat(run),
                "bph": [round(v, 1) for v in bph],
            }
        )
    buses.sort(key=lambda b: (b["route"], b["id"]))
    return stops, buses


def build_base(base_path):
    elements = json.loads(Path(base_path).read_text())["elements"]
    buildings, levels, green, water_areas, waterways, paths = [], [], [], [], [], []
    for element in elements:
        geometry = element.get("geometry") or []
        if len(geometry) < 2:
            continue
        coords = [(p["lon"], p["lat"]) for p in geometry]
        tags = element["tags"]
        if "building" in tags:
            buildings.append(flat(coords, 6))
            levels.append(parse_int(tags.get("building:levels")) or 0)
        elif tags.get("natural") == "water":
            water_areas.append(flat(coords, 6))
        elif "waterway" in tags:
            waterways.append(flat(coords, 6))
        elif "leisure" in tags or "landuse" in tags:
            green.append(flat(coords, 6))
        elif "highway" in tags:
            paths.append({"kind": tags["highway"], "coords": flat(coords, 6)})
    return {
        "buildings": buildings,
        "levels": levels,
        "green": green,
        "water": water_areas,
        "waterways": waterways,
        "paths": paths,
    }


def build_boundary(path):
    if not path.exists():
        return []
    boundary = [
        [v for point in line for v in point]
        for feature in json.loads(path.read_text())["features"]
        for line in feature["geometry"]["coordinates"]
    ]
    return boundary


def traffic_source(segments, points):
    if not points:
        return "Sintético: demanda por hora, punta mañana hacia el centro de empleo y punta tarde de vuelta, velocidad BPR"
    studies = len({p["estudio"] for p in points})
    tramos = sum(1 for s in segments if s.get("measured"))
    return (
        f"Conteos de {len(points)} cruces de {studies} estudios de impacto vial aprobados ({tramos} tramos medidos); "
        "el resto, demanda estimada y calibrada con esos conteos por tipo de calle; velocidad BPR"
    )


def write_json(path, payload):
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB")


def build_area(area_id, raw, out, seed):
    AREA.clear()
    AREA.update(AREAS[area_id])
    rng = random.Random(seed)
    out = out / AREA.get("path", f"areas/{area_id}")
    out.mkdir(parents=True, exist_ok=True)

    segments = build_segments(raw / area_id / "osm_roads.json", rng)
    measured, points = hourly_counts(raw.parent / "imiv", area_id)
    calibration = None
    if measured:
        ajuste = {**CALIBRACION_POR_DEFECTO, **AREA.get("calibracion", {})}
        calibration = calibrate(segments, measured, ajuste["metodo"], ajuste["factor_min"])
        print(f"{area_id}: {sum(1 for s in segments if s['measured'])} tramos medidos, calibración {ajuste['metodo']}, piso {ajuste['factor_min']}")
    finish_segments(segments)
    ratio, speed = network_profile(segments)
    stops, buses = build_transit(raw / AREA["gtfs"])
    base = build_base(raw / area_id / "osm_base.json")
    boundary = build_boundary(raw.parent / AREA["boundary"]) if AREA.get("boundary") else []

    write_json(out / "network.json", {"bin_s": BIN_S, "segments": segments})
    write_json(out / "buses.json", {"bin_s": BIN_S, "routes": buses})
    write_json(out / "stops.json", {"stops": stops})
    write_json(out / "base.json", base)
    write_json(
        out / "meta.json",
        {
            "id": area_id,
            "area": AREA["name"],
            "place": AREA["place"],
            "bbox": AREA["bbox"],
            "center": AREA["center"],
            "boundary": boundary,
            "boundary_label": AREA.get("boundary_label", "Límite comunal" if boundary else ""),
            "bins": BINS,
            "bin_s": BIN_S,
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "synthetic_traffic": not measured,
            "sources": {
                "roads": "OpenStreetMap (Overpass)",
                "transit": AREA["gtfs_label"],
                "traffic": traffic_source(segments, points),
            },
            "measured_points": points,
            "calibration": calibration,
            "profile": {"ratio": ratio, "speed": speed},
        },
    )
    print(f"{area_id}: {len(segments)} tramos, {len(buses)} trazados de buses, {len(stops)} paraderos")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--area", nargs="*", choices=list(AREAS), help="Zonas a armar; por defecto, las que tienen datos en --raw")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    areas = args.area or [a for a in AREAS if (args.raw / a / "osm_roads.json").exists()]
    for area_id in areas:
        build_area(area_id, args.raw, args.out, args.seed)

    index = [
        {"id": a, "name": AREAS[a]["name"], "place": AREAS[a]["place"], "path": AREAS[a].get("path", f"areas/{a}")}
        for a in AREAS
        if (args.out / AREAS[a].get("path", f"areas/{a}") / "meta.json").exists()
    ]
    write_json(args.out / "areas.json", {"areas": index})


if __name__ == "__main__":
    main()
