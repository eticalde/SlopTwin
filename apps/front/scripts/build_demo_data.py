import argparse
import csv
import io
import json
import math
import random
import zipfile
from datetime import datetime, timezone
from pathlib import Path

AREA_NAME = "Conchalí"
BBOX = (-70.7033, -33.4060, -70.6538, -33.3629)
CENTER = (-70.6720, -33.3960)
DOWNTOWN = (-70.6506, -33.4378)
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
    am = gauss(hour, 8.1, 1.0) * am_factor
    midday = 0.55 * gauss(hour, 13.6, 1.6)
    pm = gauss(hour, 18.8, 1.3) * pm_factor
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
    cx, cy = (DOWNTOWN[0] - x0) * scale, DOWNTOWN[1] - y0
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
            speeds = []
            flows = []
            for b in range(BINS):
                hour = (b + 0.5) * BIN_S / 3600
                x = params["dem"] * segment_noise * demand_shape(hour, inbound) * (1 + jitter[b])
                speeds.append(round(max(bpr_speed(vf, x), 4.0), 1))
                flows.append(round(lane_flow(params["cap"], x) * lanes))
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
                    "speed": speeds,
                    "flow": flows,
                }
            )
    return segments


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
    return BBOX[0] - pad <= lon <= BBOX[2] + pad and BBOX[1] - pad <= lat <= BBOX[3] + pad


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
        code = row["stop_id"]
        if not is_station and "-" in name:
            code, name = name.split("-", 1)
        stops.append(
            {
                "id": row["stop_id"],
                "code": code,
                "name": name.strip(),
                "kind": "metro" if is_station else "bus",
                "lon": round(lon, 6),
                "lat": round(lat, 6),
            }
        )

    routes = {r["route_id"]: r for r in read_gtfs(zf, "routes.txt")}
    trips = {
        t["trip_id"]: t
        for t in read_gtfs(zf, "trips.txt")
        if t["service_id"] == "L" and routes.get(t["route_id"], {}).get("route_type") == "3"
    }

    shape_points = {}
    with zf.open("shapes.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            shape_points.setdefault(row["shape_id"], []).append(
                (int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"]))
            )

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
                "headsign": trip["trip_headsign"],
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


def write_json(path, payload):
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")))
    print(f"{path.name}: {path.stat().st_size / 1e6:.2f} MB")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--seed", type=int, default=7)
    parser.add_argument("--boundary", type=Path, help="Límite de la comuna, GeoJSON con MultiLineString")
    args = parser.parse_args()

    rng = random.Random(args.seed)
    args.out.mkdir(parents=True, exist_ok=True)

    segments = build_segments(args.raw / "osm_roads.json", rng)
    ratio, speed = network_profile(segments)
    stops, buses = build_transit(args.raw / "GTFS_20261114_v2.zip")
    base = build_base(args.raw / "osm_base.json")

    write_json(args.out / "network.json", {"bin_s": BIN_S, "segments": segments})
    write_json(args.out / "buses.json", {"bin_s": BIN_S, "routes": buses})
    write_json(args.out / "stops.json", {"stops": stops})
    write_json(args.out / "base.json", base)
    write_json(
        args.out / "meta.json",
        {
            "area": AREA_NAME,
            "bbox": BBOX,
            "center": CENTER,
            "boundary": build_boundary(args.boundary or args.raw.parent / "conchali_limite.geojson"),
            "bins": BINS,
            "bin_s": BIN_S,
            "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "synthetic_traffic": True,
            "sources": {
                "roads": "OpenStreetMap (Overpass)",
                "transit": "GTFS DTPM 2026-11-14, servicio laboral",
                "traffic": "Sintético: demanda por hora, punta mañana hacia el centro y punta tarde hacia la periferia, velocidad BPR",
            },
            "profile": {"ratio": ratio, "speed": speed},
        },
    )
    print(f"{len(segments)} tramos, {len(buses)} trazados de buses, {len(stops)} paraderos")


if __name__ == "__main__":
    main()
