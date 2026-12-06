import argparse
import csv
import io
import json
import math
import zipfile
from pathlib import Path

AREAS = json.loads(Path(__file__).with_name("areas.json").read_text())
# Las líneas siguen más allá de la zona, sobre la ciudad de contexto.
PAD = 0.06


def read(zf, name):
    with zf.open(name) as fh:
        rows = list(csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")))
    return rows


def inside(bbox, lon, lat):
    west, south, east, north = bbox
    return west - PAD <= lon <= east + PAD and south - PAD <= lat <= north + PAD


def runs_inside(bbox, points):
    """Tramos consecutivos dentro de la caja, con un punto de holgura a cada lado."""
    runs, current = [], []
    for i, (lon, lat) in enumerate(points):
        if inside(bbox, lon, lat):
            if not current and i > 0:
                current.append(points[i - 1])
            current.append((lon, lat))
        elif current:
            current.append((lon, lat))
            runs.append(current)
            current = []
    if current:
        runs.append(current)
    kept = [run for run in runs if len(run) >= 2]
    return kept


def flat(points):
    coords = [round(v, 6) for p in points for v in p]
    return coords


def seconds(hms):
    h, m, s = (int(x) for x in hms.split(":"))
    return h * 3600 + m * 60 + s


def load_gtfs(path):
    zf = zipfile.ZipFile(path)
    lines = {r["route_id"]: r for r in read(zf, "routes.txt") if r["route_type"] == "1"}
    if not lines:
        return None
    all_trips = [t for t in read(zf, "trips.txt") if t["route_id"] in lines]
    trips = {t["trip_id"]: t["route_id"] for t in all_trips}
    # Los trenes del mapa siguen el horario de un martes, como el perfil de día laboral del modelo.
    weekday = {c["service_id"] for c in read(zf, "calendar.txt") if c["tuesday"] == "1"}
    runs = {t["trip_id"]: t for t in all_trips if t["service_id"] in weekday}

    shapes, all_shapes = {}, {}
    with zf.open("shapes.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            route = row["shape_id"].rsplit("-", 1)[0]
            if route in lines:
                point = (int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"]))
                all_shapes.setdefault(row["shape_id"], []).append(point)
                if row["shape_id"].endswith("-I"):
                    shapes.setdefault(route, []).append(point)

    stops = read(zf, "stops.txt")
    parent = {s["stop_id"]: s["parent_station"] or s["stop_id"] for s in stops}
    served = {}
    times = {}
    with zf.open("stop_times.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            route = trips.get(row["trip_id"])
            if route:
                served.setdefault(parent.get(row["stop_id"], row["stop_id"]), set()).add(route)
            if row["trip_id"] in runs:
                times.setdefault(row["trip_id"], []).append(
                    (int(row["stop_sequence"]), row["stop_id"], seconds(row["arrival_time"]), seconds(row["departure_time"]))
                )
    platforms = {s["stop_id"]: (float(s["stop_lon"]), float(s["stop_lat"])) for s in stops if s["stop_lon"]}
    timetable = {"runs": runs, "times": times, "shapes": {k: [(lon, lat) for _, lon, lat in sorted(v)] for k, v in all_shapes.items()}, "platforms": platforms}

    stations = [
        {
            "id": s["stop_id"],
            "name": s["stop_name"],
            "lon": float(s["stop_lon"]),
            "lat": float(s["stop_lat"]),
            "lines": sorted(served[s["stop_id"]]),
        }
        for s in stops
        if s["location_type"] == "1" and s["stop_id"] in served and s["stop_lon"]
    ]
    return lines, shapes, stations, timetable


def meters(a, b):
    k = math.cos(math.radians(a[1]))
    return math.hypot((b[0] - a[0]) * 111_320 * k, (b[1] - a[1]) * 110_540)


def project(points, cum, p):
    """Distancia a lo largo de la polilínea del punto más cercano a p."""
    best, best_d = 0.0, math.inf
    k = math.cos(math.radians(p[1]))
    for i in range(len(points) - 1):
        (x0, y0), (x1, y1) = points[i], points[i + 1]
        ax, ay = (x1 - x0) * 111_320 * k, (y1 - y0) * 110_540
        px, py = (p[0] - x0) * 111_320 * k, (p[1] - y0) * 110_540
        f = min(max((px * ax + py * ay) / (ax * ax + ay * ay or 1), 0), 1)
        d = math.hypot(px - ax * f, py - ay * f)
        if d < best_d:
            best, best_d = cum[i] + f * (cum[i + 1] - cum[i]), d
    return best


def slice_line(points, cum, a, b):
    """Trozo de la polilínea entre las distancias a y b."""
    def at(s):
        i = max(j for j in range(len(cum) - 1) if cum[j] <= s) if s > 0 else 0
        f = (s - cum[i]) / ((cum[i + 1] - cum[i]) or 1)
        f = min(max(f, 0), 1)
        return (points[i][0] + (points[i + 1][0] - points[i][0]) * f, points[i][1] + (points[i + 1][1] - points[i][1]) * f)

    inner = [points[i] for i in range(len(points)) if a < cum[i] < b]
    return [at(a), *inner, at(b)]


def trains(bbox, route_id, timetable):
    """Horario de un día laboral por sentido, recortado a las estaciones de la zona y una más a cada lado.

    Cada viaje es [hora de llegada a su primera estación, patrón]; el patrón da, por estación, la
    llegada y la salida relativas a esa hora (null si el viaje no para ahí).
    """
    result = []
    for shape_id in (f"{route_id}-I", f"{route_id}-R"):
        points = timetable["shapes"].get(shape_id)
        trips = [t for t in timetable["runs"].values() if t["shape_id"] == shape_id]
        if not points or not trips:
            continue
        cum = [0.0]
        for a, b in zip(points, points[1:]):
            cum.append(cum[-1] + meters(a, b))
        # Estaciones del sentido, en orden, con su distancia sobre el trazado.
        order = {}
        for t in trips:
            for _, stop_id, _, _ in timetable["times"].get(t["trip_id"], []):
                if stop_id not in order and stop_id in timetable["platforms"]:
                    order[stop_id] = project(points, cum, timetable["platforms"][stop_id])
        stations = sorted(order, key=order.get)
        inside_idx = [i for i, s in enumerate(stations) if inside(bbox, *timetable["platforms"][s])]
        if not inside_idx:
            continue
        lo, hi = max(inside_idx[0] - 1, 0), min(inside_idx[-1] + 1, len(stations) - 1)
        window = stations[lo : hi + 1]
        a, b = order[window[0]], order[window[-1]]
        index = {s: i for i, s in enumerate(window)}
        patterns, runs = {}, []
        for t in trips:
            stops = [(index[s], arr, dep) for _, s, arr, dep in sorted(timetable["times"].get(t["trip_id"], [])) if s in index]
            if len(stops) < 2:
                continue
            start = stops[0][1]
            pattern = [None] * (2 * len(window))
            for i, arr, dep in stops:
                pattern[2 * i], pattern[2 * i + 1] = arr - start, dep - start
            key = tuple(pattern)
            if key not in patterns:
                patterns[key] = len(patterns)
            runs.append([start, patterns[key]])
        result.append(
            {
                "dir": shape_id[-1],
                "path": flat(slice_line(points, cum, a, b)),
                "stops": [round((order[s] - a) / ((b - a) or 1), 5) for s in window],
                "patterns": [list(k) for k in patterns],
                "trips": sorted(runs),
            }
        )
    return result


def build(area_id, gtfs, out):
    lines, shapes, stations, timetable = gtfs
    bbox = AREAS[area_id]["bbox"]
    result = []
    for route_id, route in sorted(lines.items()):
        points = [(lon, lat) for _, lon, lat in sorted(shapes.get(route_id, []))]
        runs = runs_inside(bbox, points)
        if not runs:
            continue
        result.append(
            {
                "id": route_id,
                "number": route_id.removeprefix("L"),
                "name": route["route_long_name"],
                "color": "#" + route["route_color"],
                "text": "#" + route["route_text_color"],
                "parts": [flat(run) for run in runs],
                "trains": trains(bbox, route_id, timetable),
            }
        )
    near = [
        {**s, "lon": round(s["lon"], 6), "lat": round(s["lat"], 6)}
        for s in stations
        if inside(bbox, s["lon"], s["lat"])
    ]
    path = out / AREAS[area_id].get("path", f"areas/{area_id}") / "metro.json"
    path.write_text(json.dumps({"lines": result, "stations": near}, ensure_ascii=False, separators=(",", ":")))
    print(f"{area_id}: {len(result)} líneas, {len(near)} estaciones -> {path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--area", nargs="*", choices=list(AREAS))
    args = parser.parse_args()

    cache = {}
    for area_id in args.area or list(AREAS):
        name = AREAS[area_id]["gtfs"]
        if name not in cache:
            cache[name] = load_gtfs(args.raw / name)
        if cache[name]:
            build(area_id, cache[name], args.out)


if __name__ == "__main__":
    main()
