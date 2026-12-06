#!/usr/bin/env bash
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FRONT="${INERCIA_FRONT:-http://localhost:5180}"
MODELO="${INERCIA_MODELO:-http://localhost:8765}"
MAX_SEGUNDOS=60
MAX_BYTES=$((30 * 1024 * 1024))
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

falla() {
  echo "ERROR: $*" >&2
  exit 1
}

for programa in node ffmpeg ffprobe curl; do
  command -v "$programa" >/dev/null || falla "falta $programa en el PATH."
done
[[ -d "$AQUI/../../apps/front/node_modules/playwright" ]] || falla "falta Playwright: corre 'npm install' en apps/front."

responde() { curl -s -o /dev/null --max-time 5 "$1"; }
responde "$FRONT" || falla "el front no responde en $FRONT. Levántalo (npm run dev en apps/front) y vuelve a correr."
responde "$MODELO" || falla "el modelo no responde en $MODELO. Levántalo y vuelve a correr."

cd "$AQUI"
echo "== Limpiando salidas anteriores"
rm -rf build frames inercia-demo-16x9.mp4 inercia-demo-4x5.mp4

echo "== Grabando las tomas de guion.json"
node grabar.mjs

echo "== Montando con ffmpeg"
bash build/montaje.sh

echo "== Revisando las exportaciones y sacando un cuadro por segundo"
for variante in 16x9 4x5; do
  video="inercia-demo-$variante.mp4"
  [[ -s "$video" ]] || falla "no se generó $video."
  case "$variante" in
    16x9) esperado="1920x1080" ;;
    4x5) esperado="1080x1350" ;;
  esac
  medida="$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 "$video")"
  codec="$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,pix_fmt -of csv=p=0 "$video")"
  audio="$(ffprobe -v error -select_streams a -show_entries stream=index -of csv=p=0 "$video")"
  segundos="$(ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 "$video")"
  bytes="$(stat -f %z "$video" 2>/dev/null || stat -c %s "$video")"
  [[ "$medida" == "$esperado" ]] || falla "$video mide $medida y debería medir $esperado."
  [[ "$codec" == "h264,yuv420p" ]] || falla "$video quedó en $codec, no h264,yuv420p."
  [[ -z "$audio" ]] || falla "$video trae pista de audio."
  awk -v s="$segundos" -v m="$MAX_SEGUNDOS" 'BEGIN { exit !(s < m) }' || falla "$video dura $segundos s (máximo $MAX_SEGUNDOS)."
  ((bytes < MAX_BYTES)) || falla "$video pesa $bytes bytes (máximo 30 MB)."

  mkdir -p "frames/$variante"
  ffmpeg -hide_banner -loglevel error -y -i "$video" -vf fps=1 -q:v 2 "frames/$variante/%02d.jpg"
  printf '  %s  %s  %.2f s  %.1f MB  %s cuadros en frames/%s/\n' \
    "$video" "$medida" "$segundos" "$(echo "$bytes / 1048576" | bc -l)" "$(ls "frames/$variante" | wc -l | tr -d ' ')" "$variante"
done

echo "== Listo"
