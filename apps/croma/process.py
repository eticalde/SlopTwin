import argparse
import csv
import io
import json
import math
import unicodedata
import zipfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LIVE = ROOT / "data" / "croma" / "live"
MAX_KMH = 80
MAX_GAP_S = 600


def meters(a, b):
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((b[0] - a[0]) * 111320 * math.cos(lat), (b[1] - a[1]) * 110540)


def norm(text):
    plain = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return " ".join(plain.lower().split())


def read_csv(zf, name):
    with zf.open(name) as fh:
        return list(csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")))


class Gtfs:
    def __init__(self, path):
        zf = zipfile.ZipFile(path)
        self.stops = {
            s["stop_id"]: (float(s["stop_lon"]), float(s["stop_lat"]))
            for s in read_csv(zf, "stops.txt")
            if s["stop_lon"] and s["stop_lat"]
        }
        routes = {r["route_id"]: r["route_short_name"] for r in read_csv(zf, "routes.txt")}
        self.shape_for = {}
        self.route_shapes = {}
        for trip in read_csv(zf, "trips.txt"):
            code = norm(routes.get(trip["route_id"], trip["route_id"]))
            self.shape_for.setdefault((code, norm(trip["trip_headsign"])), trip["shape_id"])
            self.route_shapes.setdefault(code, set()).add(trip["shape_id"])
        wanted = {s for shapes in self.route_shapes.values() for s in shapes}
        points = {}
        with zf.open("shapes.txt") as fh:
            for row in csv.DictReader(io.TextIOWrapper(fh, encoding="utf-8-sig")):
                if row["shape_id"] in wanted:
                    points.setdefault(row["shape_id"], []).append(
                        (int(row["shape_pt_sequence"]), float(row["shape_pt_lon"]), float(row["shape_pt_lat"]))
                    )
        self.shapes = {}
        for shape_id, pts in points.items():
            line = [(lon, lat) for _, lon, lat in sorted(pts)]
            cum = [0.0]
            for a, b in zip(line, line[1:]):
                cum.append(cum[-1] + meters(a, b))
            self.shapes[shape_id] = (line, cum)

    def locate(self, route_code, headsign, point):
        shape_id = self.shape_for.get((norm(route_code), norm(headsign)))
        candidates = [shape_id] if shape_id else sorted(self.route_shapes.get(norm(route_code), ()))
        best = None
        for candidate in candidates:
            if candidate not in self.shapes:
                continue
            line, cum = self.shapes[candidate]
            offset, along = project(line, cum, point)
            if offset <= 60 and (best is None or offset < best[0]):
                best = (offset, line, cum, along)
        return best


def project(line, cum, point):
    best = (math.inf, 0.0)
    for i, (a, b) in enumerate(zip(line, line[1:])):
        seg = cum[i + 1] - cum[i]
        if seg == 0:
            continue
        lat = math.radians(point[1])
        ax, ay = a[0] * math.cos(lat), a[1]
        bx, by = b[0] * math.cos(lat), b[1]
        px, py = point[0] * math.cos(lat), point[1]
        dx, dy = bx - ax, by - ay
        t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
        d = meters(point, (a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
        if d < best[0]:
            best = (d, cum[i] + t * seg)
    return best


def substring(line, cum, s0, s1):
    s0, s1 = max(0.0, s0), min(cum[-1], s1)

    def at(s):
        for i in range(len(cum) - 1):
            if cum[i] <= s <= cum[i + 1]:
                f = (s - cum[i]) / ((cum[i + 1] - cum[i]) or 1)
                a, b = line[i], line[i + 1]
                return (a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]))
        return line[-1]

    inner = [line[i] for i in range(len(cum)) if s0 < cum[i] < s1]
    coords = [at(s0), *inner, at(s1)]
    return [[round(lon, 6), round(lat, 6)] for lon, lat in coords]


def load_reads(live):
    reads = []
    for path in sorted(live.glob("*/*.json")):
        record = json.loads(path.read_text())
        data = record.get("response", {}).get("data")
        if record.get("status") != 200 or not data or not data.get("found"):
            continue
        reads.append(
            {
                "stop_id": record["stop_id"],
                "t": datetime.fromisoformat(record["fetched_at"]),
                "arrivals": data.get("arrivals", []),
                            }
        )
    return reads


def main():
    parser = argparse.ArgumentParser(description="Velocidades de buses a partir de lecturas de Croma.")
    parser.add_argument("--gtfs", type=Path, default=ROOT / "data" / "raw" / "GTFS_20261114_v2.zip")
    parser.add_argument("--live", type=Path, default=LIVE)
    parser.add_argument("--out", type=Path, default=ROOT / "data" / "croma")
    args = parser.parse_args()

    gtfs = Gtfs(args.gtfs)
    reads = load_reads(args.live)
    by_stop = {}
    for read in reads:
        by_stop.setdefault(read["stop_id"], []).append(read)

    rows, features, unmatched = [], [], set()
    for stop_id, stop_reads in by_stop.items():
        stop_reads.sort(key=lambda r: r["t"])
        stop_point = gtfs.stops.get(stop_id)
        for before, after in zip(stop_reads, stop_reads[1:]):
            dt = (after["t"] - before["t"]).total_seconds()
            if not 20 <= dt <= MAX_GAP_S:
                continue
            later = {a["license_plate"]: a for a in after["arrivals"] if a.get("license_plate")}
            for a0 in before["arrivals"]:
                a1 = later.get(a0.get("license_plate"))
                if not a1 or a0.get("distance_m") is None or a1.get("distance_m") is None:
                    continue
                moved = a0["distance_m"] - a1["distance_m"]
                kmh = moved / dt * 3.6
                if kmh < 0 or kmh > MAX_KMH:
                    continue
                row = {
                    "stop_id": stop_id,
                    "route": a0["route_code"],
                    "headsign": a0.get("headsign") or "",
                    "plate": a0["license_plate"],
                    "t0": before["t"].isoformat(timespec="seconds"),
                    "t1": after["t"].isoformat(timespec="seconds"),
                    "dt_s": round(dt, 1),
                    "dist0_m": a0["distance_m"],
                    "dist1_m": a1["distance_m"],
                    "speed_kmh": round(kmh, 1),
                    "stopped": moved == 0,
                }
                rows.append(row)
                located = gtfs.locate(a0["route_code"], a0.get("headsign"), stop_point) if stop_point else None
                if not located:
                    unmatched.add((a0["route_code"], a0.get("headsign")))
                    continue
                _, line, cum, s_stop = located
                coords = substring(line, cum, s_stop - a0["distance_m"], s_stop - a1["distance_m"])
                if moved == 0:
                    coords = [coords[0], coords[0]]
                features.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": coords}, "properties": row})

    rows.sort(key=lambda r: (r["t0"], r["stop_id"], r["route"]))
    with open(args.out / "bus_speeds.csv", "w", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()) if rows else ["stop_id"])
        writer.writeheader()
        writer.writerows(rows)
    (args.out / "bus_speeds.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, ensure_ascii=False)
    )
    moving = sorted(r["speed_kmh"] for r in rows if not r["stopped"])
    median = moving[len(moving) // 2] if moving else None
    print(f"{len(reads)} lecturas, {len(rows)} velocidades ({len(moving)} en movimiento, mediana {median} km/h), {len(features)} ubicadas en el mapa")
    if unmatched:
        print("Sin trazado GTFS:", sorted(unmatched))


if __name__ == "__main__":
    main()
