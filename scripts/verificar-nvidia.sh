#!/usr/bin/env bash
# Paso 1 del plan: confirmar que el endpoint gratuito responde ANTES de confiar
# en el resto. Uso: bash scripts/verificar-nvidia.sh
set -uo pipefail
cd "$(dirname "$0")/.."

[ -f .env.local ] && set -a && . ./.env.local && set +a

: "${NVIDIA_API_KEY:?Falta NVIDIA_API_KEY (ponela en .env.local)}"
TTS="${NVIDIA_TTS_URL:?Falta NVIDIA_TTS_URL (ponela en .env.local)}"
TTS="${TTS%/}"
SALIDA="${TMPDIR:-/tmp}/nanita-verificacion"
mkdir -p "$SALIDA"

echo "== 1a. list_voices =="
codigo=$(curl -s -o "$SALIDA/voces.json" -w '%{http_code}' "$TTS/v1/audio/list_voices" \
  -H "Authorization: Bearer $NVIDIA_API_KEY")
echo "HTTP $codigo"
if [ "$codigo" = "200" ]; then
  if command -v jq >/dev/null; then
    echo "-- voces es-US encontradas:"
    jq -r '.. | strings | select(test("ES-US|es-US"))' "$SALIDA/voces.json" | sort -u
  else
    head -c 600 "$SALIDA/voces.json"; echo
  fi
else
  echo "FALLO. Cuerpo:"; head -c 600 "$SALIDA/voces.json"; echo
  echo ">> Si es 401/403: la llave. Si es 404: el host cambió."
  echo ">> Plan B: magpie-tts-zeroshot (ver docs/api-nvidia.md seccion 3)."
fi

VOZ="${1:-Magpie-Multilingual.ES-US.Isabela}"

echo
echo "== 1b. synthesize con $VOZ =="
codigo=$(curl -s -o "$SALIDA/prueba.wav" -w '%{http_code}' "$TTS/v1/audio/synthesize" \
  -H "Authorization: Bearer $NVIDIA_API_KEY" \
  --form-string "text=Hola, esto es una prueba de voz en espanol." \
  --form-string "language=es-US" \
  --form-string "voice=$VOZ" \
  --form-string "encoding=LINEAR_PCM" \
  --form-string "sample_rate_hz=44100")
echo "HTTP $codigo  bytes=$(wc -c < "$SALIDA/prueba.wav" | tr -d ' ')"
if [ "$codigo" = "200" ]; then
  echo "cabecera: $(head -c 4 "$SALIDA/prueba.wav")  (RIFF = WAV con header; otro = PCM crudo)"
  echo "archivo: $SALIDA/prueba.wav"
  command -v afplay >/dev/null && afplay "$SALIDA/prueba.wav"
else
  head -c 600 "$SALIDA/prueba.wav"; echo
fi

echo
echo "== 1c. limite real de caracteres =="
for n in 340 400 800 1500; do
  texto=$(node -e "process.stdout.write('La casa de mi abuela huele a cafe y a pan recien hecho. '.repeat(40).slice(0,$n))")
  codigo=$(curl -s -o "$SALIDA/limite-$n.bin" -w '%{http_code}' "$TTS/v1/audio/synthesize" \
    -H "Authorization: Bearer $NVIDIA_API_KEY" \
    --form-string "text=$texto" \
    --form-string "language=es-US" \
    --form-string "voice=$VOZ" \
    --form-string "encoding=LINEAR_PCM" \
    --form-string "sample_rate_hz=44100")
  printf '%5d caracteres -> HTTP %s  bytes=%s\n' "$n" "$codigo" "$(wc -c < "$SALIDA/limite-$n.bin" | tr -d ' ')"
  [ "$codigo" != "200" ] && head -c 300 "$SALIDA/limite-$n.bin" && echo
  sleep 1
done

echo
echo ">> Si 400+ caracteres pasan, subir LIMITE_TROZO en lib/texto.ts."
