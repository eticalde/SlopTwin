"""Land-use zones of each area as zones.json: polygons from the MINVU map service, rules from data/normativa/prc.

    python3 scripts/build_zones.py --out public/data

The MINVU layer is used only for the geometry and the zone id; its own use summaries have errors. What each zone
allows comes from the municipal ordinance transcribed in data/normativa/prc/<commune>.json.
"""
import argparse
import json
import unicodedata
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
AREAS = json.loads(Path(__file__).with_name("areas.json").read_text())
SERVICE = "https://geoide.minvu.cl/server/rest/services/IPT/PRC_RM_Norte/MapServer"
# area id -> (MINVU layer, ordinance file, output folder relative to --out)
SOURCES = {
    "conchali": (5, "conchali", ""),
    "santa-lucia": (31, "santiago", "areas/santa-lucia"),
}
PAGE = 1000
# Project use -> words that name it in the ordinance's list of permitted uses.
USES = {
    "comercio": ["comercio"],
    "salud": ["salud"],
    "educacion": ["educacion"],
    "residencial": ["residencial", "vivienda"],
    "area_verde": ["area verde", "areas verdes"],
}


def plain(text):
    return unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()


def fetch(layer, bbox):
    features = []
    while True:
        params = {
            "geometry": ",".join(str(v) for v in bbox),
            "geometryType": "esriGeometryEnvelope",
            "inSR": 4326,
            "spatialRel": "esriSpatialRelIntersects",
            "outFields": "ZONA",
            "outSR": 4326,
            "geometryPrecision": 5,
            "orderByFields": "OBJECTID",
            "resultOffset": len(features),
            "resultRecordCount": PAGE,
            "f": "geojson",
        }
        url = f"{SERVICE}/{layer}/query?{urllib.parse.urlencode(params)}"
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "zones-layer"}), timeout=120) as res:
            page = json.load(res)["features"]
        features += page
        if len(page) < PAGE:
            return features


def rings(geometry):
    """Outer rings only, as flat [lon, lat, lon, lat, ...] lists."""
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    return [[round(c, 5) for point in polygon[0] for c in point] for polygon in polygons]


def rules(zone):
    permitted = plain(" | ".join(zone["permitted_uses"]))
    return {
        "name": zone["name"],
        "allows": {use: any(word in permitted for word in words) for use, words in USES.items()},
        "noise_zone": zone["noise_zone_derived"],
        "max_height_m": zone["max_height_m"],
        "constructibility": zone["constructibility"],
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    for area, (layer, commune, folder) in SOURCES.items():
        prc = json.loads((ROOT / "data" / "normativa" / "prc" / f"{commune}.json").read_text())
        by_id = {z["id"]: rules(z) for z in prc["zones"]}
        features = fetch(layer, AREAS[area]["bbox"])
        # Sub-zones such as F-PqI or A-EI share the rules of their parent zone when the ordinance has no own entry.
        zone_of = lambda z: z if z in by_id else z.split("-")[0]
        polygons = [{"zone": zone_of(f["properties"]["ZONA"]), "ring": ring} for f in features for ring in rings(f["geometry"])]
        out = {
            "source": f"Polígonos: IDE MINVU. Normas: {prc['instrument']['name']}",
            "ordinance_url": prc["instrument"]["ordinance_url"],
            "zones": {zone: by_id[zone] for zone in sorted({p["zone"] for p in polygons}) if zone in by_id},
            "polygons": polygons,
        }
        path = args.out / folder / "zones.json"
        path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
        missing = sorted({p["zone"] for p in polygons} - set(by_id))
        print(f"{area}: {len(polygons)} polygons, {len(out['zones'])} zones with rules, without rules: {missing}, {path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
