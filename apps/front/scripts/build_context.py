import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
RAW = ROOT / "data" / "raw"
PUBLIC = HERE.parent / "public" / "data"
MIRRORS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]
UA = "gemelo-transito-hackathon/0.1 (overpass client)"

# Margen alrededor del área simulada, en grados.
PAD_MAJOR = 0.08
PAD_MINOR = 0.025

RANK = {
    "motorway": 0, "trunk": 0, "motorway_link": 1, "trunk_link": 1,
    "primary": 1, "primary_link": 2, "secondary": 2, "secondary_link": 3,
    "tertiary": 3, "tertiary_link": 4, "residential": 4, "unclassified": 4, "living_street": 4,
}


def overpass(query: str, out: Path) -> dict:
    if out.exists():
        return json.loads(out.read_text())
    body = urllib.parse.urlencode({"data": query}).encode()
    for wait, url in zip((5, 15, 30, 60, 60, 60), MIRRORS * 2):
        req = urllib.request.Request(url, data=body, headers={"User-Agent": UA, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=240) as res:
                text = res.read().decode()
            if text.startswith("{"):
                out.write_text(text)
                return json.loads(text)
        except Exception as exc:
            print(f"  {url} falló ({exc}), reintento en {wait} s", file=sys.stderr)
        time.sleep(wait)
    raise SystemExit(f"Overpass no respondió para {out}")


def box(bbox, pad):
    w, s, e, n = bbox
    return f"{s - pad},{w - pad},{n + pad},{e + pad}"


def simplify(pts, tol):
    """Douglas-Peucker en grados, suficiente para un mapa de contexto."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        norm = math.hypot(dx, dy) or 1e-12
        best, idx = 0.0, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            d = abs(dy * (x - x1) - dx * (y - y1)) / norm
            if d > best:
                best, idx = d, i
        if best > tol and idx > 0:
            keep[idx] = True
            stack += [(a, idx), (idx, b)]
    kept = [p for p, k in zip(pts, keep) if k]
    return kept


def flat(pts):
    out = []
    for x, y in pts:
        out += [round(x, 5), round(y, 5)]
    return out


def inside(pts, bbox):
    w, s, e, n = bbox
    return all(w <= x <= e and s <= y <= n for x, y in pts)


def build(area_id: str, area: dict):
    bbox = area["bbox"]
    raw = RAW / area_id
    raw.mkdir(parents=True, exist_ok=True)
    major = overpass(
        f"""[out:json][timeout:180];
(
  way["highway"~"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary)$"]({box(bbox, PAD_MAJOR)});
  way["railway"~"^(rail|light_rail)$"]["tunnel"!="yes"]({box(bbox, PAD_MAJOR)});
  way["leisure"~"^(park|garden)$"]({box(bbox, PAD_MAJOR)});
  way["landuse"~"^(forest|recreation_ground|cemetery)$"]({box(bbox, PAD_MAJOR)});
  way["natural"="water"]({box(bbox, PAD_MAJOR)});
  way["waterway"~"^(river|canal)$"]({box(bbox, PAD_MAJOR)});
);
out geom tags;""",
        raw / "osm_context_major.json",
    )
    minor = overpass(
        f"""[out:json][timeout:180];
way["highway"~"^(tertiary_link|residential|unclassified|living_street)$"]({box(bbox, PAD_MINOR)});
out geom tags;""",
        raw / "osm_context_minor.json",
    )

    roads, green, water, waterways, rail = [], [], [], [], []
    for el in major["elements"] + minor["elements"]:
        geom = el.get("geometry")
        if el.get("type") != "way" or not geom:
            continue
        pts = [(p["lon"], p["lat"]) for p in geom]
        tags = el.get("tags", {})
        hw = tags.get("highway")
        closed = len(pts) > 3 and pts[0] == pts[-1]
        if hw in RANK:
            if inside(pts, bbox):
                continue
            item = {"r": RANK[hw], "c": flat(simplify(pts, 0.00003))}
            if tags.get("name") and RANK[hw] <= 2:
                item["n"] = tags["name"]
            roads.append(item)
        elif tags.get("railway"):
            rail.append(flat(simplify(pts, 0.00004)))
        elif tags.get("waterway"):
            waterways.append(flat(simplify(pts, 0.00004)))
        elif closed and tags.get("natural") == "water":
            water.append(flat(simplify(pts, 0.00003)))
        elif closed:
            green.append(flat(simplify(pts, 0.00003)))

    out_dir = PUBLIC / area["path"] if area.get("path") else PUBLIC
    out = out_dir / "context.json"
    doc = {"roads": roads, "green": green, "water": water, "waterways": waterways, "rail": rail}
    out.write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    size = out.stat().st_size / 1e6
    print(f"{area_id}: {len(roads)} vías, {len(green)} áreas verdes, {len(water)} cuerpos de agua, {len(rail)} líneas de tren, {size:.1f} MB")


def main(ids):
    areas = json.loads((HERE / "areas.json").read_text())
    index = {a["id"]: a for a in json.loads((PUBLIC / "areas.json").read_text())["areas"]}
    for area_id in ids or list(areas):
        area = dict(areas[area_id], path=index.get(area_id, {}).get("path", ""))
        build(area_id, area)


if __name__ == "__main__":
    main(sys.argv[1:])
