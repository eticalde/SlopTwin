#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
RAW="$ROOT/data/raw"
BBOX="-33.4060,-70.7033,-33.3629,-70.6538"
OVERPASS="https://overpass-api.de/api/interpreter"
UA="gemelo-transito-hackathon/0.1 (overpass client)"

mkdir -p "$RAW"

overpass() {
  local query="$1" out="$2"
  for wait in 5 10 20 40; do
    curl -s --max-time 180 -A "$UA" -H "Accept: application/json" -X POST "$OVERPASS" \
      --data-urlencode "data=$query" -o "$out"
    if head -c 1 "$out" | grep -q '{'; then return 0; fi
    echo "Overpass ocupado, reintento en ${wait}s" >&2
    sleep "$wait"
  done
  echo "Overpass no respondió: $out" >&2
  return 1
}

curl -s -o "$RAW/GTFS_20261114_v2.zip" https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip

overpass "[out:json][timeout:90];way[\"highway\"~\"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified)$\"]($BBOX);out geom tags;" \
  "$RAW/osm_roads.json"

overpass "[out:json][timeout:150];(way[\"building\"]($BBOX);way[\"leisure\"~\"^(park|garden|pitch|playground)$\"]($BBOX);way[\"landuse\"~\"^(grass|recreation_ground)$\"]($BBOX);way[\"natural\"=\"water\"]($BBOX);way[\"waterway\"~\"^(river|canal)$\"]($BBOX);way[\"highway\"~\"^(service|living_street|pedestrian|footway|cycleway)$\"]($BBOX););out geom tags;" \
  "$RAW/osm_base.json"

ls -la "$RAW"
