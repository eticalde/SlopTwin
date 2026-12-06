#!/usr/bin/env bash
# Uso: bash scripts/fetch_raw.sh [zona ...]   (por defecto, todas las de areas.json)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
RAW="$ROOT/data/raw"
OVERPASS="${OVERPASS:-https://overpass-api.de/api/interpreter}"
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

# URL de cada GTFS que nombra el campo "gtfs" de areas.json.
gtfs_url() {
  case "$1" in
    GTFS_20261114_v2.zip) echo https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip ;;
    GTFS_TM_20261027.zip) echo https://storage.googleapis.com/gtfs-estaticos/GTFS_20261027.zip ;;
    *) echo "GTFS sin URL conocida: $1" >&2; return 1 ;;
  esac
}

areas=("$@")
if [ ${#areas[@]} -eq 0 ]; then
  read -r -a areas <<< "$(python3 -I -c 'import json,sys; print(" ".join(json.load(open(sys.argv[1]))))' "$HERE/areas.json")"
fi

for area in "${areas[@]}"; do
  info="$(python3 -I -c 'import json,sys; a=json.load(open(sys.argv[1]))[sys.argv[2]]; w,s,e,n=a["bbox"]; g=a["gtfs"]; print(f"{s},{w},{n},{e} {g}")' "$HERE/areas.json" "$area")"
  read -r bbox gtfs <<< "$info"
  mkdir -p "$RAW/$area"
  echo "$area: $bbox, $gtfs"

  if [ ! -f "$RAW/$gtfs" ]; then
    url="$(gtfs_url "$gtfs")"
    curl -s -o "$RAW/$gtfs" "$url"
  fi

  overpass "[out:json][timeout:90];way[\"highway\"~\"^(motorway|motorway_link|trunk|trunk_link|primary|primary_link|secondary|secondary_link|tertiary|tertiary_link|residential|unclassified)$\"]($bbox);out geom tags;" \
    "$RAW/$area/osm_roads.json"

  overpass "[out:json][timeout:150];(way[\"building\"]($bbox);way[\"leisure\"~\"^(park|garden|pitch|playground)$\"]($bbox);way[\"landuse\"~\"^(grass|recreation_ground)$\"]($bbox);way[\"natural\"=\"water\"]($bbox);way[\"waterway\"~\"^(river|canal)$\"]($bbox);way[\"highway\"~\"^(service|living_street|pedestrian|footway|cycleway)$\"]($bbox););out geom tags;" \
    "$RAW/$area/osm_base.json"

  overpass "[out:json][timeout:60];node[\"highway\"=\"traffic_signals\"]($bbox);out;" \
    "$RAW/$area/osm_signals.json"

  overpass "[out:json][timeout:120];(nwr[\"amenity\"=\"parking\"]($bbox);nwr[\"amenity\"~\"^(school|college|university|hospital|clinic|kindergarten|marketplace|fuel)$\"]($bbox);nwr[\"shop\"~\"^(mall|supermarket|department_store|doityourself|wholesale)$\"]($bbox);way[\"landuse\"~\"^(retail|commercial|industrial)$\"]($bbox);way[\"leisure\"~\"^(stadium|sports_centre)$\"]($bbox););out geom tags;" \
    "$RAW/$area/osm_sources.json"
done

ls -la "$RAW"
