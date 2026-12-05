#!/usr/bin/env bash
# Rondas periódicas del recolector; sube cada ronda a main.
# Uso: bash apps/croma/run_rounds.sh [horas entre rondas, por defecto 8]
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
GAP_H="${1:-8}"

has_key() {
  [ -n "${CROMA_API_KEY:-}" ] || grep -q '^CROMA_API_KEY=.' "$ROOT/.env" 2>/dev/null
}

while ! has_key; do
  echo "$(date '+%H:%M') esperando CROMA_API_KEY en .env"
  sleep 60
done

while true; do
  echo "$(date '+%Y-%m-%d %H:%M') ronda"
  python3 -I "$ROOT/apps/croma/collect.py"
  python3 "$ROOT/apps/croma/collect_vehicles.py" --reads 3
  if [ -n "$(git -C "$ROOT" status --porcelain -- data/croma/live data/croma/bogota)" ]; then
    git -C "$ROOT" add -- data/croma/live data/croma/bogota
    git -C "$ROOT" commit -q -m "Add Croma bus readings $(date '+%Y-%m-%d %H:%M')" -- data/croma/live data/croma/bogota \
      && git -C "$ROOT" push -q origin main \
      || echo "no se pudo subir la ronda; queda en local"
  fi
  sleep $((GAP_H * 3600))
done
