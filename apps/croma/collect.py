import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
API = "https://api.croma.run/cl/red-movilidad/stop-arrivals/v1"
OUT = ROOT / "data" / "croma" / "live"
USAGE = OUT / "usage.json"
DAILY_CALL_LIMIT = 100
CREDITS_PER_CALL = 10


def api_key():
    key = os.environ.get("CROMA_API_KEY")
    env_file = ROOT / ".env"
    if not key and env_file.exists():
        for line in env_file.read_text().splitlines():
            name, _, value = line.partition("=")
            if name.strip() == "CROMA_API_KEY":
                key = value.strip().strip('"').strip("'")
    if not key:
        sys.exit("Falta CROMA_API_KEY: ponla en el entorno o en .env en la raíz del repo.")
    return key


def load_usage():
    if USAGE.exists():
        return json.loads(USAGE.read_text())
    return {"calls": []}


def calls_last_24h(usage):
    cutoff = time.time() - 86400
    return [c for c in usage["calls"] if c["ts"] >= cutoff]


def save_usage(usage):
    usage["calls"] = calls_last_24h(usage)
    USAGE.write_text(json.dumps(usage, indent=1))


def fetch(key, stop_id):
    body = json.dumps({"stop_id": stop_id, "limit": 200}).encode()
    request = urllib.request.Request(
        API,
        data=body,
        method="POST",
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    fetched_at = datetime.now(timezone.utc)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.loads(response.read())
            headers = dict(response.headers)
            status = response.status
    except urllib.error.HTTPError as error:
        payload = json.loads(error.read() or b"{}")
        headers = dict(error.headers)
        status = error.code
    return status, payload, headers, fetched_at


def remaining_credits(headers):
    value = headers.get("X-RateLimit-Remaining")
    return int(value) if value and value.isdigit() else None


def main():
    parser = argparse.ArgumentParser(description="Lecturas en vivo de buses Red desde Croma.")
    parser.add_argument("--stops", type=Path, default=Path(__file__).with_name("stops.json"))
    parser.add_argument("--only", nargs="*", help="Solo estos stop_id")
    parser.add_argument("--reads", type=int, default=2, help="Lecturas por paradero")
    parser.add_argument("--gap", type=int, default=90, help="Segundos entre lecturas del mismo paradero")
    parser.add_argument("--reserve", type=int, default=100, help="Créditos que no se tocan")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    stops = json.loads(args.stops.read_text())["stops"]
    if args.only:
        stops = [s for s in stops if s["stop_id"] in args.only]
    planned = len(stops) * args.reads
    OUT.mkdir(parents=True, exist_ok=True)
    usage = load_usage()
    used = len(calls_last_24h(usage))
    print(
        f"{len(stops)} paraderos x {args.reads} lecturas = {planned} consultas, "
        f"{planned * CREDITS_PER_CALL} créditos. Usadas en 24 h: {used}/{DAILY_CALL_LIMIT}."
    )
    if used + planned > DAILY_CALL_LIMIT:
        sys.exit("Se pasaría del límite de 100 consultas en 24 h; reduce paraderos o lecturas.")
    if args.dry_run:
        return

    key = api_key()
    first_read = {}
    for read in range(args.reads):
        for stop in stops:
            stop_id = stop["stop_id"]
            if read > 0:
                wait = first_read[stop_id] + read * args.gap - time.time()
                if wait > 0:
                    time.sleep(wait)
            status, payload, headers, fetched_at = fetch(key, stop_id)
            usage["calls"].append({"ts": fetched_at.timestamp(), "stop_id": stop_id, "status": status})
            save_usage(usage)
            first_read.setdefault(stop_id, fetched_at.timestamp())
            day_dir = OUT / fetched_at.astimezone().strftime("%Y-%m-%d")
            day_dir.mkdir(exist_ok=True)
            record = {
                "fetched_at": fetched_at.isoformat(timespec="milliseconds"),
                "stop_id": stop_id,
                "status": status,
                "cache": headers.get("X-Cache"),
                "credits_remaining": remaining_credits(headers),
                "response": payload,
            }
            name = f"{fetched_at.astimezone().strftime('%H%M%S')}_{stop_id}.json"
            (day_dir / name).write_text(json.dumps(record, ensure_ascii=False, indent=1))
            count = payload.get("data", {}).get("count")
            print(f"{fetched_at.astimezone():%H:%M:%S} {stop_id} {status} buses={count} créditos={record['credits_remaining']}")
            if status in (401, 402, 429):
                sys.exit(payload.get("error", {}).get("message", f"Croma respondió {status}"))
            credits = record["credits_remaining"]
            if credits is not None and credits - CREDITS_PER_CALL < args.reserve:
                sys.exit(f"Quedan {credits} créditos; paro para no bajar de la reserva ({args.reserve}).")


if __name__ == "__main__":
    main()
