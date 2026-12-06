import argparse
import concurrent.futures as cf
import csv
import html
import json
import math
import re
import sys
import time
import unicodedata
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAP_URL = "https://www.consultoresitm.cl/mapa_imiv.html"
UA = {"User-Agent": "Mozilla/5.0"}
SKIP_EXT = {".rar", ".zip", ".7z"}
FIELDS = {
    "n": "nombre",
    "t": "tipo",
    "g": "grupo",
    "rg": "region",
    "cm": "comuna",
    "di": "direccion",
    "ti": "titular",
    "co": "consultora",
    "f": "fecha",
    "u": "carpeta",
    "lat": "lat",
    "lon": "lon",
}

ZONES = {
    "conchali": {"bbox": (-70.7033, -33.4060, -70.6538, -33.3629)},
    "santa-lucia": {"center": (-70.6440, -33.4405), "radius_m": 1000},
    "el-cortijo": {"center": (-70.6952, -33.3670), "radius_m": 3000},
}


def get(url, timeout=60):
    request = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def load_catalog():
    page = get(MAP_URL).decode("utf-8")
    start = page.index('[{"n":')
    records, _ = json.JSONDecoder().raw_decode(page[start:])
    return records


def in_zone(record, zone):
    lat, lon = record.get("lat"), record.get("lon")
    if lat is None or lon is None:
        return False
    if "bbox" in zone:
        west, south, east, north = zone["bbox"]
        return west <= lon <= east and south <= lat <= north
    clon, clat = zone["center"]
    dx = (lon - clon) * 111320 * math.cos(math.radians(clat))
    dy = (lat - clat) * 110540
    return math.hypot(dx, dy) <= zone["radius_m"]


def zone_of(record):
    """Zona a la que pertenece un informe: la primera de `ZONES` que lo contiene.

    Un informe que cae en dos zonas se baja y se lee una sola vez, en la que aparece antes.

    Args:
        record: informe del catálogo, con `lat` y `lon`.

    Returns:
        Nombre de la zona, o None si no cae en ninguna.
    """
    return next((name for name, zone in ZONES.items() if in_zone(record, zone)), None)


def slug(text, limit=70):
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^\w.-]+", "_", text).strip("_")
    return text[:limit] or "sin_nombre"


def folder_id(url):
    match = re.search(r"folders/([\w-]+)", url or "")
    return match.group(1) if match else None


def list_folder(fid):
    page = get(f"https://drive.google.com/embeddedfolderview?id={fid}").decode("utf-8", "replace")
    pattern = r'<a href="([^"]+)"[^>]*>.*?<div class="flip-entry-title">([^<]+)</div>'
    entries = []
    for match in re.finditer(pattern, page, re.S):
        href, title = match.group(1), html.unescape(match.group(2)).strip()
        sub = re.search(r"folders/([\w-]+)", href)
        file = re.search(r"/d/([\w-]+)", href)
        if sub:
            entries.append({"kind": "folder", "id": sub.group(1), "name": title})
        elif file:
            entries.append({"kind": "file", "id": file.group(1), "name": title})
    return entries


def walk(fid, prefix="", depth=0):
    files = []
    for entry in list_folder(fid):
        if entry["kind"] == "folder" and depth < 3:
            files += walk(entry["id"], f"{prefix}{slug(entry['name'], 40)}/", depth + 1)
        elif entry["kind"] == "file":
            files.append({"id": entry["id"], "path": prefix + slug(entry["name"], 120)})
    return files


def download(file_id, dest):
    url = f"https://drive.usercontent.google.com/download?id={file_id}&export=download&confirm=t"
    for attempt in range(3):
        try:
            data = get(url, timeout=300)
            if data[:15].lower().startswith(b"<!doctype html"):
                return "html"
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(data)
            return "ok"
        except Exception:
            time.sleep(2 + attempt * 3)
    return "error"


def main():
    parser = argparse.ArgumentParser(description="Catálogo de IMIV aprobados y descarga de sus documentos.")
    parser.add_argument("--zones", nargs="*", default=list(ZONES), choices=list(ZONES))
    parser.add_argument("--no-download", action="store_true", help="Solo catálogo y lista de archivos")
    parser.add_argument("--out", type=Path, default=ROOT / "data" / "imiv")
    parser.add_argument("--docs", type=Path, default=ROOT / "data" / "raw" / "imiv")
    args = parser.parse_args()

    records = load_catalog()
    args.out.mkdir(parents=True, exist_ok=True)
    with open(args.out / "catalogo.csv", "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(FIELDS.values()))
        writer.writeheader()
        for record in records:
            writer.writerow({name: record.get(key, "") for key, name in FIELDS.items()})
    print(f"catálogo: {len(records)} informes")

    for zone_name in args.zones:
        selected = [r for r in records if zone_of(r) == zone_name]
        print(f"{zone_name}: {len(selected)} informes")
        rows = []
        with cf.ThreadPoolExecutor(8) as pool:
            listings = pool.map(lambda r: walk(folder_id(r["u"])) if folder_id(r["u"]) else [], selected)
            for record, files in zip(selected, listings):
                base = f"{record.get('f', '')}_{slug(record['n'])}"
                for file in files:
                    rows.append(
                        {
                            "informe": record["n"].strip(),
                            "tipo": record["t"],
                            "comuna": record["cm"],
                            "fecha": record.get("f", ""),
                            "archivo": f"{zone_name}/{base}/{file['path']}",
                            "drive_id": file["id"],
                            "estado": "",
                            "bytes": "",
                        }
                    )

        if not args.no_download:
            def fetch_row(row):
                dest = args.docs / row["archivo"]
                if Path(row["archivo"]).suffix.lower() in SKIP_EXT:
                    return "omitido"
                if dest.exists() and dest.stat().st_size > 0:
                    return "ok"
                return download(row["drive_id"], dest)

            with cf.ThreadPoolExecutor(6) as pool:
                for row, state in zip(rows, pool.map(fetch_row, rows)):
                    row["estado"] = state
                    dest = args.docs / row["archivo"]
                    row["bytes"] = dest.stat().st_size if dest.exists() else ""
            done = sum(1 for r in rows if r["estado"] == "ok")
            print(f"{zone_name}: {done}/{len(rows)} archivos descargados")

        with open(args.out / f"archivos_{zone_name}.csv", "w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(rows[0]) if rows else ["informe"])
            writer.writeheader()
            writer.writerows(rows)


if __name__ == "__main__":
    sys.exit(main())
