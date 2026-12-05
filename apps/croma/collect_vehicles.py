import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from collect import CREDITS_PER_CALL, DAILY_CALL_LIMIT, ROOT, api_key, remaining_credits

API = "https://api.croma.run/co/transmilenio/vehicles/v1"
OUT = ROOT / "data" / "croma" / "bogota"
USAGE = OUT / "usage.json"


def load_usage():
    return json.loads(USAGE.read_text()) if USAGE.exists() else {"calls": []}


def recent(usage):
    cutoff = time.time() - 86400
    return [c for c in usage["calls"] if c["ts"] >= cutoff]


def fetch(key, point):
    body = {"latitude": point["lat"], "longitude": point["lon"], "radius_m": point["radius_m"], "per_page": 500}
    request = urllib.request.Request(
        API,
        data=json.dumps(body).encode(),
        method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    fetched_at = datetime.now(timezone.utc)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, json.loads(response.read()), dict(response.headers), fetched_at
    except urllib.error.HTTPError as error:
        return error.code, json.loads(error.read() or b"{}"), dict(error.headers), fetched_at


def main():
    parser = argparse.ArgumentParser(description="Posición en vivo de los buses de TransMilenio en la Av. Caracas, desde Croma.")
    parser.add_argument("--points", type=Path, default=Path(__file__).with_name("bogota_points.json"))
    parser.add_argument("--reads", type=int, default=2, help="Lecturas por punto")
    parser.add_argument("--gap", type=int, default=40, help="Segundos entre lecturas del mismo punto")
    parser.add_argument("--reserve", type=int, default=100, help="Créditos que no se tocan")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    points = json.loads(args.points.read_text())["points"]
    planned = len(points) * args.reads
    OUT.mkdir(parents=True, exist_ok=True)
    usage = load_usage()
    used = len(recent(usage))
    print(f"{len(points)} puntos x {args.reads} lecturas = {planned} consultas. Usadas en 24 h: {used}/{DAILY_CALL_LIMIT}.")
    if used + planned > DAILY_CALL_LIMIT:
        sys.exit("Se pasaría del límite de 100 consultas en 24 h.")
    if args.dry_run:
        return

    key = api_key()
    for read in range(args.reads):
        if read > 0:
            time.sleep(args.gap)
        for point in points:
            status, payload, headers, fetched_at = fetch(key, point)
            usage["calls"].append({"ts": fetched_at.timestamp(), "point": point["id"], "status": status})
            usage["calls"] = recent(usage)
            USAGE.write_text(json.dumps(usage, indent=1))
            day_dir = OUT / fetched_at.astimezone().strftime("%Y-%m-%d")
            day_dir.mkdir(exist_ok=True)
            record = {
                "fetched_at": fetched_at.isoformat(timespec="milliseconds"),
                "point": point,
                "status": status,
                "credits_remaining": remaining_credits(headers),
                "response": payload,
            }
            name = f"{fetched_at.astimezone().strftime('%H%M%S')}_{point['id']}.json"
            (day_dir / name).write_text(json.dumps(record, ensure_ascii=False, indent=1))
            count = payload.get("data", {}).get("count")
            print(f"{fetched_at.astimezone():%H:%M:%S} {point['id']} {status} buses={count}")
            if status in (401, 402, 429):
                sys.exit(payload.get("error", {}).get("message", f"Croma respondió {status}"))
            credits = record["credits_remaining"]
            if credits is not None and credits - CREDITS_PER_CALL < args.reserve:
                sys.exit(f"Quedan {credits} créditos; paro para no bajar de la reserva.")


if __name__ == "__main__":
    main()
