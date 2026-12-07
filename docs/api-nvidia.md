# NVIDIA build.nvidia.com — endpoints, voces y verificación

Todo lo de aquí se recopiló el 2026-12-07 de las páginas oficiales. NVIDIA mueve
hosts y deprecia modelos con frecuencia: **verificar antes de construir encima.**

> **Verificado contra la API el 2026-12-07** con `pnpm verificar`. Los
> resultados están abajo, en la sección 1bis. El endpoint de la sección 1
> responde: el plan A sigue en pie.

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

## 1bis. Resultados de la verificación (2026-12-07)

**El endpoint responde.** El host de `.env.example` era correcto; `list_voices`
devuelve HTTP 200 y `synthesize` entrega un WAV con header RIFF (no PCM crudo),
mono, 44100 Hz, 16 bits.

### El límite real no son 350 caracteres

La UI del sitio limita a 350, pero la API no. Lo que corta es **el tamaño de la
respuesta**: gRPC rechaza mensajes de más de 4 MiB.

| Caracteres | Resultado | Bytes de audio |
|---|---|---|
| 340 | 200 | 1 728 556 |
| 400 | 200 | 2 179 116 |
| 800 | 200 | 4 120 620 |
| 1500 | **400** | `Received message larger than max (7987246 vs. 4194304)` |

A 44.1 kHz / 16 bits mono son 88 200 bytes por segundo, o sea ~5 250 bytes por
carácter de español: el techo duro está cerca de los **800 caracteres**.

`LIMITE_TROZO` quedó en **500**, no en 800: deja margen para textos que el
modelo lea más lento y da ~30 s de audio por llamada, que es lo que la ficha del
modelo declara como máximo (*"up to thirty (30) seconds of multilingual speech
at a time"*). Si alguna vez hace falta más texto por llamada, bajar
`sample_rate_hz` sube el techo de caracteres en la misma proporción.

### La lista de voces corrige la documentación

De las femeninas, **solo Isabela tiene estilos**. Aria, Mía, Sofía y Louise se
piden sin sufijo; pedirles `.Happy` sería un nombre que no existe.

| Voz | Estilos reales |
|---|---|
| `...ES-US.Isabela` | Neutral, Calm, Sad, Angry, Happy |
| `...ES-US.Aria` | ninguno |
| `...ES-US.Mia` | ninguno |
| `...ES-US.Sofia` | ninguno |
| `...ES-US.Louise` | ninguno |
| `...ES-US.Diego` (masculina) | Neutral, Calm, Angry, Happy, PleasantSurprised |

`Fearful` no existe para ninguna voz en español. La tabla de la sección 2 venía
de la documentación y estaba equivocada en eso.

### El plan B ya no sirve para español

La ficha de `magpie-tts-zeroshot` declara su entrada como *"Strings (Graphemes
in US English)"* y un máximo de 20 s de audio. Si eso es literal, **no narra en
español**. El respaldo real pasa a ser Chatterbox Multilingual (sección 4), con
la salvedad de que su español es peninsular.

### Prueba de punta a punta

534 caracteres → 2 trozos → un WAV de 34 s en 4 segundos. El archivo concatenado
tiene un solo header RIFF y un solo chunk `data`, y `afinfo` lo lee como
`1 ch, 44100 Hz, Int16`.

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

> Esta tabla venía de la documentación de NVIDIA y **tiene errores**. La lista
> verificada está en la sección 1bis.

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
- **Descartado para este proyecto (2026-12-07):** la ficha declara la entrada
  como "Graphemes in US English". No narra en español.
- Este sí lleva la etiqueta **"Free Endpoint"** (el Multilingual aparece como
  "Downloadable"), así que era el respaldo si el 1a fallaba. El 1a no falló.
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
