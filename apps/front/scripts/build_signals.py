import argparse
import json
import math
from pathlib import Path

AREAS = json.loads(Path(__file__).with_name("areas.json").read_text())
# OSM marca un semáforo por acceso; los que quedan a menos de esto son el mismo cruce.
JOIN_M = 35


def crossings(nodes):
    lat0 = sum(n["lat"] for n in nodes) / len(nodes)
    kx = 111_320 * math.cos(math.radians(lat0))
    ky = 111_320
    groups = []
    for n in nodes:
        for g in groups:
            if math.hypot((n["lon"] - g["lon"]) * kx, (n["lat"] - g["lat"]) * ky) < JOIN_M:
                g["nodes"].append(n)
                g["lon"] = sum(m["lon"] for m in g["nodes"]) / len(g["nodes"])
                g["lat"] = sum(m["lat"] for m in g["nodes"]) / len(g["nodes"])
                break
        else:
            groups.append({"lon": n["lon"], "lat": n["lat"], "nodes": [n]})
    result = [
        {
            "id": f"s{g['nodes'][0]['id']}",
            "lon": round(g["lon"], 6),
            "lat": round(g["lat"], 6),
            "heads": len(g["nodes"]),
            "sound": any(m.get("tags", {}).get("traffic_signals:sound") == "yes" for m in g["nodes"]),
        }
        for g in groups
    ]
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--area", nargs="*", choices=list(AREAS))
    args = parser.parse_args()

    for area_id in args.area or list(AREAS):
        src = args.raw / area_id / "osm_signals.json"
        if not src.exists():
            continue
        nodes = [e for e in json.loads(src.read_text())["elements"] if e.get("type") == "node"]
        signals = crossings(nodes) if nodes else []
        path = args.out / AREAS[area_id].get("path", f"areas/{area_id}") / "signals.json"
        path.write_text(json.dumps({"source": "OpenStreetMap (highway=traffic_signals)", "signals": signals}, separators=(",", ":")))
        print(f"{area_id}: {len(nodes)} semáforos en OSM, {len(signals)} cruces -> {path}")


if __name__ == "__main__":
    main()
