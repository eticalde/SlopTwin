import argparse
import json
import math
from pathlib import Path

AREAS = json.loads(Path(__file__).with_name("areas.json").read_text())
# Calles por donde no entra ni sale un auto de un recinto.
NO_GATE = {"motorway", "motorway_link", "trunk_link"}
GATE_M = 120
JOIN_M = 70
MIN_CARS = 40
MAX_CARS = 1500
CELL_M = 120
# Autos por hora en la punta cada 100 m², por tipo de recinto. Supuestos de trabajo.
RATE = {
    "mall": 2.5,
    "department_store": 2.5,
    "supermarket": 4,
    "doityourself": 2,
    "wholesale": 1.5,
    "marketplace": 2,
    "retail": 1,
    "commercial": 0.8,
    "industrial": 0.25,
    "school": 0.6,
    "college": 0.6,
    "university": 0.6,
    "kindergarten": 1,
    "hospital": 1.2,
    "clinic": 1.2,
    "stadium": 0.2,
    "sports_centre": 0.2,
    "housing": 0.6,
    "building": 0.8,
}
# Autos por hora de un recinto mapeado solo como punto.
POINT_CARS = {"parking": 60, "fuel": 60, "supermarket": 120, "mall": 300, "department_store": 150, "hospital": 200, "clinic": 50, "school": 80, "college": 80, "university": 120}
KIND = {
    "mall": "retail",
    "department_store": "retail",
    "supermarket": "retail",
    "doityourself": "retail",
    "wholesale": "retail",
    "marketplace": "retail",
    "retail": "retail",
    "commercial": "retail",
    "industrial": "industry",
    "school": "school",
    "college": "school",
    "university": "school",
    "kindergarten": "school",
    "hospital": "health",
    "clinic": "health",
    "stadium": "sport",
    "sports_centre": "sport",
    "fuel": "fuel",
}


class Plane:
    """Coordenadas en metros alrededor del centro de la zona."""

    def __init__(self, lon0, lat0):
        self.lon0 = lon0
        self.lat0 = lat0
        self.kx = 111_320 * math.cos(math.radians(lat0))
        self.ky = 110_540

    def xy(self, lon, lat):
        return ((lon - self.lon0) * self.kx, (lat - self.lat0) * self.ky)

    def lonlat(self, x, y):
        return (self.lon0 + x / self.kx, self.lat0 + y / self.ky)


def area_and_centroid(points):
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
        cross = x0 * y1 - x1 * y0
        a += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    a /= 2
    if abs(a) < 1:
        n = len(points)
        return 0.0, (sum(p[0] for p in points) / n, sum(p[1] for p in points) / n)
    return abs(a), (cx / (6 * a), cy / (6 * a))


def outline(points, step=12):
    """Puntos del contorno cada pocos metros, para buscar por dónde toca la calle."""
    samples = []
    for (x0, y0), (x1, y1) in zip(points, points[1:] + points[:1]):
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) // step))
        for k in range(n):
            samples.append((x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n))
    return samples


class Roads:
    def __init__(self, network, plane):
        self.cells = {}
        for seg in network["segments"]:
            if seg["cls"] in NO_GATE:
                continue
            flat = seg["coords"]
            pts = [plane.xy(flat[i], flat[i + 1]) for i in range(0, len(flat), 2)]
            for a, b in zip(pts, pts[1:]):
                n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) // CELL_M) + 1)
                for k in range(n + 1):
                    x = a[0] + (b[0] - a[0]) * k / n
                    y = a[1] + (b[1] - a[1]) * k / n
                    self.cells.setdefault((int(x // CELL_M), int(y // CELL_M)), set()).add((a, b))

    def nearest(self, p):
        cx, cy = int(p[0] // CELL_M), int(p[1] // CELL_M)
        best = (math.inf, None)
        for i in range(cx - 1, cx + 2):
            for j in range(cy - 1, cy + 2):
                for a, b in self.cells.get((i, j), ()):
                    dx, dy = b[0] - a[0], b[1] - a[1]
                    length2 = dx * dx + dy * dy
                    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length2 if length2 else 0
                    t = min(1, max(0, t))
                    q = (a[0] + t * dx, a[1] + t * dy)
                    d = math.hypot(p[0] - q[0], p[1] - q[1])
                    if d < best[0]:
                        best = (d, q)
        return best


def levels_of(tags, default=1):
    try:
        return max(1, float(tags.get("building:levels", default)))
    except ValueError:
        return default


def classify(tags):
    """Tipo de recinto según sus etiquetas de OSM, o None si no genera viajes en auto que interesen."""
    if tags.get("amenity") == "parking":
        if tags.get("parking") in {"street_side", "lane", "on_street"}:
            return None
        return "parking"
    for key in ("shop", "amenity", "landuse", "leisure"):
        if tags.get(key) in KIND:
            return tags[key]
    building = tags.get("building")
    if building in {"apartments", "residential"}:
        return "housing"
    if building in {"industrial", "warehouse"}:
        return "industrial"
    if building in {"retail", "commercial", "supermarket"}:
        return "retail"
    if building:
        return "building"
    return None


def candidates(elements, plane, from_buildings):
    found = []
    for e in elements:
        tags = e.get("tags", {})
        if from_buildings and "building" not in tags:
            continue
        what = classify(tags)
        if what is None:
            continue
        if e["type"] == "node":
            if what not in POINT_CARS:
                continue
            p = plane.xy(e["lon"], e["lat"])
            found.append({"id": f"n{e['id']}", "what": what, "name": tags.get("name"), "center": p, "ring": [p], "cars": POINT_CARS[what]})
            continue
        geometry = e.get("geometry")
        if e["type"] != "way" or not geometry or len(geometry) < 4:
            continue
        ring = [plane.xy(g["lon"], g["lat"]) for g in geometry[:-1]]
        m2, center = area_and_centroid(ring)
        if what == "parking":
            stalls = float(tags["capacity"]) if tags.get("capacity", "").isdigit() else m2 / 27
            if tags.get("parking") == "multi-storey":
                stalls *= levels_of(tags, 3)
            cars = stalls * 0.6
        elif what == "fuel":
            cars = POINT_CARS["fuel"]
        else:
            floor = m2 * levels_of(tags, 5 if what == "housing" and tags.get("building") == "apartments" else 1) if from_buildings else m2
            cars = RATE[what] * floor / 100
        found.append({"id": f"w{e['id']}", "what": what, "name": tags.get("name"), "center": center, "ring": ring, "cars": cars})
    return found


def build(area_id, raw, out):
    area = AREAS[area_id]
    path = out / area.get("path", f"areas/{area_id}")
    network = json.loads((path / "network.json").read_text())
    plane = Plane(*area["center"])
    roads = Roads(network, plane)
    west, south, east, north = area["bbox"]
    found = candidates(json.loads((raw / area_id / "osm_sources.json").read_text())["elements"], plane, False)
    found += candidates(json.loads((raw / area_id / "osm_base.json").read_text())["elements"], plane, True)

    for c in found:
        best = (math.inf, None, None)
        for p in [c["center"]] if len(c["ring"]) == 1 else outline(c["ring"]):
            d, q = roads.nearest(p)
            if d < best[0]:
                best = (d, q, p)
        c["gate_m"], c["gate"], c["edge"] = best

    # Primero los estacionamientos, que son por donde salen los autos de un recinto; después, de mayor a menor.
    found.sort(key=lambda c: (c["what"] != "parking", -c["cars"]))
    kept = []
    for c in found:
        lon, lat = plane.lonlat(*c["center"])
        if c["gate"] is None or c["gate_m"] > GATE_M or not (west <= lon <= east and south <= lat <= north):
            continue
        near = None
        for k in kept:
            if math.hypot(k["gate"][0] - c["gate"][0], k["gate"][1] - c["gate"][1]) < JOIN_M:
                near = k
                break
        if near is None:
            kept.append(c)
            continue
        # Mismo portón: es el mismo recinto, o su estacionamiento. Se queda con el nombre y con el mayor flujo.
        near["cars"] = max(near["cars"], c["cars"])
        if not near["name"] and c["name"]:
            near["name"] = c["name"]
        if near["what"] == "parking" and c["what"] != "parking" and "of" not in near:
            near["of"] = c["what"]

    sources = []
    for c in kept:
        if c["cars"] < MIN_CARS:
            continue
        lon, lat = plane.lonlat(*c["edge"])
        gate = plane.lonlat(*c["gate"])
        what = c.get("of", c["what"])
        source = {
            "id": c["id"],
            "kind": "parking" if c["what"] == "parking" else KIND.get(what, what),
            "lon": round(lon, 6),
            "lat": round(lat, 6),
            "gate": [round(gate[0], 6), round(gate[1], 6)],
            "cars": round(min(c["cars"], MAX_CARS)),
        }
        if c["name"]:
            source["name"] = c["name"]
        sources.append(source)
    (path / "sources.json").write_text(json.dumps({"source": "OpenStreetMap", "sources": sources}, ensure_ascii=False, separators=(",", ":")))
    kinds = {}
    for s in sources:
        kinds[s["kind"]] = kinds.get(s["kind"], 0) + 1
    total = sum(s["cars"] for s in sources)
    print(f"{area_id}: {len(found)} recintos en OSM, {len(sources)} fuentes ({total} autos/h en la punta) {kinds} -> {path / 'sources.json'}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--area", nargs="*", choices=list(AREAS))
    args = parser.parse_args()
    for area_id in args.area or list(AREAS):
        if (args.raw / area_id / "osm_sources.json").exists():
            build(area_id, args.raw, args.out)


if __name__ == "__main__":
    main()
