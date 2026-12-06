"""Schools, kindergartens and health facilities of each area, from OpenStreetMap, as sensitive.json.

    python3 scripts/build_sensitive.py --out public/data

They are the sensitive places the noise, environmental and alcohol-licence rules ask about.
"""
import argparse
import json
import urllib.parse
import urllib.request
from pathlib import Path

AREAS = json.loads(Path(__file__).with_name("areas.json").read_text())
OVERPASS_URLS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"]
KINDS = {
    "school": "educacion",
    "kindergarten": "educacion",
    "college": "educacion",
    "university": "educacion",
    "hospital": "salud",
    "clinic": "salud",
}
LABELS = {
    "school": "Colegio",
    "kindergarten": "Jardín infantil",
    "college": "Instituto",
    "university": "Universidad",
    "hospital": "Hospital",
    "clinic": "Centro de salud",
}


def fetch(bbox):
    west, south, east, north = bbox
    amenities = "|".join(KINDS)
    query = f'[out:json][timeout:60];nwr["amenity"~"^({amenities})$"]({south},{west},{north},{east});out center tags;'
    data = urllib.parse.urlencode({"data": query}).encode()
    for url in OVERPASS_URLS:
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "sensitive-places-layer"})
            with urllib.request.urlopen(req, timeout=90) as res:
                return json.load(res)["elements"]
        except (OSError, ValueError) as err:
            print(f"{url}: {err}")
    raise SystemExit("No Overpass server answered")


def places(elements):
    result = []
    for e in elements:
        center = e.get("center", e)
        tags = e.get("tags", {})
        if "lon" not in center:
            continue
        amenity = tags["amenity"]
        result.append({
            "id": f"p{e['type'][0]}{e['id']}",
            "kind": KINDS[amenity],
            "type": LABELS[amenity],
            "name": tags.get("name", ""),
            "lon": round(center["lon"], 6),
            "lat": round(center["lat"], 6),
        })
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--area", nargs="*", choices=list(AREAS))
    args = parser.parse_args()

    for area_id in args.area or list(AREAS):
        found = places(fetch(AREAS[area_id]["bbox"]))
        path = args.out / AREAS[area_id].get("path", f"areas/{area_id}") / "sensitive.json"
        path.write_text(json.dumps({"source": "OpenStreetMap (amenity)", "places": found}, ensure_ascii=False, separators=(",", ":")))
        print(f"{area_id}: {sum(p['kind'] == 'educacion' for p in found)} de educación, {sum(p['kind'] == 'salud' for p in found)} de salud -> {path}")


if __name__ == "__main__":
    main()
