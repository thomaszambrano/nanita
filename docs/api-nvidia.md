# NVIDIA build.nvidia.com — endpoints, voces y verificación

Todo lo de aquí se recopiló el 2026-12-07 de las páginas oficiales. NVIDIA mueve
hosts y deprecia modelos con frecuencia: **verificar antes de construir encima.**

## 0. La llave

1. Crear cuenta gratis en https://build.nvidia.com (no pide tarjeta; algunas
   cuentas piden verificar teléfono por SMS).
2. Generar la llave en https://build.nvidia.com/settings/api-keys — tiene
   prefijo `nvapi-`.
3. Guardarla en `.env.local` como `NVIDIA_API_KEY`. Nunca commitearla.

Límite gratuito: ~40 requests por minuto. Ya no hay créditos, son rate limits, y
NVIDIA indicó en sus foros que no hay forma oficial de subirlos.

## 1. Verificación (correr esto ANTES de escribir código)

```bash
export NVIDIA_API_KEY="nvapi-..."
export TTS="https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com"
```

### 1a. Listar voces

```bash
curl -s "$TTS/v1/audio/list_voices" \
  -H "Authorization: Bearer $NVIDIA_API_KEY" | jq .
```

Esto es la prueba de fuego. Si responde con la lista, el endpoint gratuito
funciona y se puede seguir con el plan. Confirmar ahí los nombres exactos de las
voces en español, porque la lista de abajo viene de la documentación y la del
endpoint es la que manda.

### 1b. Sintetizar una frase

```bash
curl -s "$TTS/v1/audio/synthesize" \
  -H "Authorization: Bearer $NVIDIA_API_KEY" \
  -F "text=Hola, esto es una prueba de voz en español." \
  -F "language=es-US" \
  -F "voice=Magpie-Multilingual.ES-US.Isabela" \
  -F "encoding=LINEAR_PCM" \
  -F "sample_rate_hz=44100" \
  -o prueba.wav

afplay prueba.wav   # macOS
```

### 1c. Probar el límite real de texto

La UI de build.nvidia.com limita la entrada a 350 caracteres. **Hay que medir si
la API impone el mismo límite o acepta más**, porque de eso depende el tamaño de
los trozos. Mandar un texto de ~400, ~800 y ~1500 caracteres y ver dónde falla.

## 2. Modelo principal: Magpie TTS Multilingual

- Página: https://build.nvidia.com/nvidia/magpie-tts-multilingual
- Endpoint: `POST {TTS}/v1/audio/synthesize`
- Auth: `Authorization: Bearer $NVIDIA_API_KEY`
- Formato: POST multipart con los campos `text`, `language`, `voice`,
  `encoding`, `sample_rate_hz`
- También soporta gRPC vía el paquete `nvidia-riva-client` (no lo necesitamos)
- Idiomas: inglés, español, francés, alemán, mandarín, vietnamita, italiano,
  hindi, japonés, coreano, árabe, portugués
- Licencia: NVIDIA AI Foundation Models Community License; el uso de la API se
  rige por los NVIDIA API Trial Service Terms of Use

### Voces en español (es-US)

Femeninas (las que nos interesan):

| Voz | Estilos |
|---|---|
| `Magpie-Multilingual.ES-US.Isabela` | Neutral, Calm, Sad, Angry, Happy |
| `Magpie-Multilingual.ES-US.Aria` | Neutral, Calm, Sad, Angry, Happy, Fearful |
| `Magpie-Multilingual.ES-US.Mia` | — |
| `Magpie-Multilingual.ES-US.Sofia` | — |
| `Magpie-Multilingual.ES-US.Louise` | — |

Masculinas: `Diego` (con estilos), `Ray`, `Jason`, `Leo`, `Pascal`.

Los estilos se piden como sufijo: `Magpie-Multilingual.ES-US.Isabela.Happy`.

**Default del proyecto:** `Magpie-Multilingual.ES-US.Isabela` — femenina, con la
gama de emociones más completa.

> Ojo: la documentación de NVIDIA no etiqueta el género de cada voz. La
> clasificación de arriba es por los nombres. Escuchar las candidatas en el paso
> 1b y decidir por oído antes de fijar el default.

## 3. Plan B: Magpie TTS Zeroshot

- Página: https://build.nvidia.com/nvidia/magpie-tts-zeroshot
- Este sí lleva la etiqueta **"Free Endpoint"** (el Multilingual aparece como
  "Downloadable"), así que es el respaldo si el 1a falla.
- Trae voces predefinidas femenina y masculina:
  `Magpie-ZeroShot-Multilingual.Female`
- Además clona voz desde una muestra de audio. Requisitos de la muestra: clara y
  limpia, sin ruido de fondo, máximo 5 segundos, sin pausas largas, y debe decir
  "I consent to use my voice to create a synthetic voice".
- **Si se clona una voz, que sea la propia o con permiso explícito.**

## 4. Otra alternativa: Chatterbox Multilingual (Resemble AI)

- Página: https://build.nvidia.com/resembleai/chatterbox-multilingual-tts
- 23 idiomas, incluye `es-ES` (español de España, no latino)
- Ejemplo de nombre de voz: `Chatterbox-Multilingual.en-US.Male`
- Capacidad distintiva: exageración de emoción
- Tercera opción. El `es-ES` suena peninsular, menos natural para Colombia.

## 5. Imagen: FLUX

build.nvidia.com hospeda generadores de imagen: FLUX-3-Image-Klein, FLUX.1 y
otros, con la misma llave. Confirmar en el catálogo cuál tiene endpoint hospedado
activo antes de elegir.

**Atención a la licencia:** FLUX.1 dev es para uso no comercial. Para este
proyecto da igual, pero hay que tenerlo presente si algo de esto se reutiliza.

## 6. Lo que NO sirve (ya verificado, no perder tiempo)

| Modelo | Estado |
|---|---|
| `audio2face-3d` | Deprecado. Y produce blendshapes para personajes 3D, no anima fotos |
| `audio2face-3d-james` | API deprecada el 2026-04-15 |
| `magpie-tts-flow` | Endpoint deprecado |
| `wan2.2-animate-2-14b` | Animación de personajes, pero descargable; sin endpoint gratuito aparente. Único pendiente que vale una revisada |

No hay, en el catálogo gratuito de NVIDIA, ningún modelo hospedado que convierta
imagen + audio en un video con lip-sync.
