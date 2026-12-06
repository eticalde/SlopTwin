import argparse
import csv
import io
import json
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


def load_gtfs(path):
    zf = zipfile.ZipFile(path)
    lines = {r["route_id"]: r for r in read(zf, "routes.txt") if r["route_type"] == "1"}
    if not lines:
        return None
    trips = {t["trip_id"]: t["route_id"] for t in read(zf, "trips.txt") if t["route_id"] in lines}

    shapes = {}
    with zf.open("shapes.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            route = row["shape_id"].rsplit("-", 1)[0]
            if route in lines and row["shape_id"].endswith("-I"):
                shapes.setdefault(route, []).append(
                    (int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"]))
                )

    stops = read(zf, "stops.txt")
    parent = {s["stop_id"]: s["parent_station"] or s["stop_id"] for s in stops}
    served = {}
    with zf.open("stop_times.txt") as fh:
        for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
            route = trips.get(row["trip_id"])
            if route:
                served.setdefault(parent.get(row["stop_id"], row["stop_id"]), set()).add(route)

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
    return lines, shapes, stations


def build(area_id, gtfs, out):
    lines, shapes, stations = gtfs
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
