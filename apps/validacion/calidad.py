"""Quality of the dashboard's base traffic at its validation points, written as quality.json next to each network.json.

    python3 apps/validacion/calidad.py

The dashboard gives counted streets their counted flow, so comparing them with themselves says nothing. The honest
question is how good the estimate is where there is no count. For every counted street and hour this compares the
count with what the model assumes for an uncounted street of the same class at that hour (median flow per lane of
the uncounted streets, times the lanes). The class factor was fitted with all counts, so this is slightly optimistic.
"""
import json
import statistics
from collections import defaultdict
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "front" / "public" / "data"
CLOSE_PCT = 30


def hour_flow(seg, hour):
    return sum(seg["flow"][hour * 4:hour * 4 + 4]) / 4


def quality(area_dir):
    segments = json.loads((area_dir / "network.json").read_text())["segments"]
    meta = json.loads((area_dir / "meta.json").read_text())
    measured = [s for s in segments if s.get("measured")]
    if not measured:
        return None
    uncounted = defaultdict(list)
    for seg in segments:
        if not seg.get("measured"):
            uncounted[seg["cls"]].append(seg)

    pairs = []
    for seg in measured:
        peers = uncounted[seg["cls"]]
        for hour in seg.get("measured_hours", []):
            count = hour_flow(seg, hour)
            if not peers or count <= 0:
                continue
            estimate = statistics.median(hour_flow(p, hour) / p["lanes"] for p in peers) * seg["lanes"]
            pairs.append((estimate, count))
    if not pairs:
        return None
    errors = [abs(m - c) / c for m, c in pairs]
    years = sorted({p["fecha"][:4] for p in meta.get("measured_points", [])})
    return {
        "measured_segments": len(measured),
        "junctions": len(meta.get("measured_points", [])),
        "years": years,
        "hours_compared": len(pairs),
        "total_ratio": round(sum(m for m, _ in pairs) / sum(c for _, c in pairs), 2),
        "typical_error_pct": round(100 * statistics.median(errors)),
        "close_pct": round(100 * sum(e <= CLOSE_PCT / 100 for e in errors) / len(errors)),
        "close_threshold_pct": CLOSE_PCT,
    }


def main():
    for network in sorted(DATA.rglob("network.json")):
        if not (network.parent / "meta.json").exists():
            continue
        result = quality(network.parent)
        target = network.parent / "quality.json"
        if result is None:
            target.unlink(missing_ok=True)
            continue
        target.write_text(json.dumps(result))
        print(network.parent.relative_to(DATA) or ".", result)


if __name__ == "__main__":
    main()
