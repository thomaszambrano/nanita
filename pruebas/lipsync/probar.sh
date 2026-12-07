#!/usr/bin/env bash
# Corre la prueba de lip-sync con TU cuota de Hugging Face.
# Lee HF_TOKEN de .env.local del proyecto: nunca de argv, nunca del historial.
set -euo pipefail
cd "$(dirname "$0")"
RAIZ=../..

if [[ -f "$RAIZ/.env.local" ]]; then
  linea=$(grep -m1 '^HF_TOKEN=' "$RAIZ/.env.local" || true)
  [[ -n "$linea" ]] && export HF_TOKEN="${linea#HF_TOKEN=}"
fi

if [[ -z "${HF_TOKEN:-}" ]]; then
  echo "No hay HF_TOKEN en $RAIZ/.env.local." >&2
  echo "Agregalo sin que quede en el historial:" >&2
  echo '  read -rs "t?Token de HF: " && printf "HF_TOKEN=%s\n" "$t" >> .env.local && unset t' >&2
  exit 1
fi

FOTO=${1:-retrato-entrada.jpg}
AUDIO=${2:-isabela-5s.wav}
[[ -f $AUDIO ]] || { echo "Falta $AUDIO. Regeneralo con /api/tts desde texto.txt." >&2; exit 1; }

exec python3 -I probar.py multimodalart-moda-fast-talking-head generate_motion \
  "$FOTO" "$AUDIO" '["None", 1.2]'
