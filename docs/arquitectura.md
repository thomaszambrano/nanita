# Arquitectura

Cómo está armado Nanita y, sobre todo, **por qué está armado así**. Casi todas
las decisiones salieron de una restricción concreta, no de una preferencia.

## El problema

Una persona mayor recibe un video: una foto de la familia que le habla en
español, con la boca moviéndose. Lo abre en WhatsApp.

Lo que eso impone:

| Requisito | Consecuencia técnica |
|---|---|
| Lo usa un familiar, no un técnico | Cero configuración, cero llaves de API en la UI, un botón |
| Llega por WhatsApp | MP4 con H.264 y AAC, no WebM |
| Se usa desde el celular | Mobile-first de verdad, y el render tiene que andar en un teléfono |
| No es un producto | Presupuesto: **cero pesos**. Todo sobre capas gratuitas |

Ese último punto es el que manda. No hay servidor con GPU, no hay base de datos,
no hay almacenamiento. Todo lo demás se deduce de ahí.

## Las restricciones, medidas

No son suposiciones: están verificadas contra los servicios reales.

**Vercel, plan Hobby**

| Límite | Valor | Qué rompe |
|---|---|---|
| Duración de función | 300 s | Nada hoy: la llamada más lenta son ~25 s |
| Payload de petición | **4.5 MB** | Mandar la foto al servidor sin más |
| RAM / CPU | 2 GB / 1 vCPU, sin GPU | Renderizar video en el servidor |
| Bundle | 250 MB | Empaquetar ffmpeg nativo |

**API gratuita de NVIDIA (Magpie TTS)**

| Límite | Valor |
|---|---|
| Ritmo | ~40 peticiones por minuto |
| Respuesta | gRPC corta en 4 MiB ≈ 800 caracteres a 44.1 kHz |
| Formato | PCM lineal, 44 100 Hz, mono, 16 bits |

El tope de 350 caracteres que muestra el sitio de NVIDIA es de su propia interfaz,
no de la API. El límite real es el tamaño de la respuesta. `LIMITE_TROZO` está en
**500** por margen, no en 800.

**Hugging Face ZeroGPU (lip-sync)**

| Límite | Valor |
|---|---|
| Cuota | 5 min de GPU por día con cuenta gratuita (2 min sin cuenta) |
| Costo por video | ≈ 2.4× la duración del audio |
| Resolución de salida | **sigue a la de entrada**, con techo en 1920 px |

La cuota se descuenta de la duración **declarada** por el Space, no del cómputo
real, y es por cuenta, no por usuario de la app.

## La decisión central: el video se arma en el navegador

De las restricciones de arriba salen dos hechos incómodos:

1. La foto no puede subirse al servidor sin pelear con los 4.5 MB.
2. Renderizar video en una función serverless sin GPU, que además Vercel
   desaconseja, es malgastar el único recurso caro que hay.

Así que el video se arma en el cliente con **ffmpeg.wasm**. El servidor queda
como un proxy liviano cuya única razón de existir es **guardar secretos**: la
llave de NVIDIA y el token de Hugging Face nunca llegan al navegador.

Esto invierte el reparto habitual de trabajo, y hay que decir qué se paga:
el render depende del teléfono del usuario, y un celular viejo tarda más. A
cambio, el costo de operación es literalmente cero y no hay nada que escalar.

## El recorrido completo

```
NAVEGADOR                        VERCEL                      AFUERA

 foto ──┬─ prepararImagen        
        │  (≤1280 px, lados pares)
        │
 texto ─┼──────────────────────► /api/tts ─────────────────► NVIDIA Magpie
        │                        trocea ≤500 chars            (es-US, Isabela)
        │                        concatena el PCM
        │   WAV 44.1 kHz ◄───────────────
        │
        ├─ reducir(768 px)
        ├─ remuestrear(16 kHz)
        │
        └──────────────────────► /api/lipsync ─────────────► ZeroGPU + MoDA
                                 multipart ~2 MB              (Space de Gradio)
            MP4 (boca movida,
            audio de 16 kHz) ◄───────────────
                      │
                      ├── ¿salió bien? ── sí ──► remuxar(): le repone el
                      │                           audio de 44.1 kHz
                      │                           (-c:v copy, sin recodificar)
                      │
                      └── no ──────────────────► armarVideo(): foto quieta
                                                  + audio, desde cero

                             MP4 final ──► descargar / compartir
```

## Las tres cadenas

### Texto

`lib/texto.ts` trocea **por frases, nunca a media palabra**. Suena obvio, pero
cortar a los 500 caracteres exactos produce "…el cumplea" + "ños de la nena",
y el sintetizador pronuncia cada trozo por separado: se escucha el corte.

### Audio

Magpie devuelve PCM lineal. Eso permite dos cosas que con MP3 u Opus no se
podrían hacer sin recodificar:

- **Concatenar es pegar buffers.** `lib/wav.ts` une los trozos sin pasar por
  ningún códec, así que no hay pérdida acumulada ni costuras audibles.
- **Remuestrear es aritmética.** `remuestrear()` baja de 44 100 a 16 000 Hz por
  interpolación lineal, sin filtro antialias. La omisión es deliberada y está
  acotada: ese audio de 16 kHz **nadie lo escucha**, solo lo mira el modelo de
  lip-sync para deducir el movimiento de la boca. El audio que termina en el
  video es siempre el original.

El beneficio medido de bajar a 16 kHz: **2.75× menos bytes** (441 KB → 160 KB).
Es lo que hace que un minuto de narración entre en los 4.5 MB de Vercel.

### Video

Dos caminos, ambos en `lib/video.ts`:

- `armarVideo()` — foto quieta (o zoom suave) + audio → MP4. Es el camino que
  siempre funciona y no depende de nadie.
- `remuxar()` — toma el MP4 que vino del lip-sync y le cambia la pista de audio
  por la buena, con `-c:v copy`. El video **no se recodifica**: se copian los
  cuadros tal cual. Es rápido y no pierde calidad.

## El lip-sync es aditivo, nunca una dependencia

Esta es la regla que gobierna toda la fase 2: **el usuario siempre recibe un
video.** El lip-sync es una mejora que se intenta, no un requisito que puede
fallar.

Modos de falla previstos, todos terminan en un MP4 en la mano del usuario:

| Qué pasa | Cómo se detecta | Qué recibe el usuario |
|---|---|---|
| Falta `HF_TOKEN` | Se corta antes de salir a internet | Foto quieta + "no se pudo esta vez" |
| Se agotó la cuota del día | 429, o `event: error` vacío del Space | Foto quieta + "por hoy no se puede" |
| El Space está dormido o caído | Timeout a los 150 s | Foto quieta + "no se pudo esta vez" |
| La narración pasa de 60 s | Se mide antes de salir | Foto quieta + el motivo, con el número |
| Foto o audio pasan de 2 MB | 413 en la ruta | Foto quieta |

Los dos mensajes están separados a propósito. Decirle "por hoy no se puede" a
alguien cuyo problema es de configuración lo manda a esperar al día siguiente
una falla que no se arregla sola. El detalle técnico va al log del servidor; al
usuario le llega una frase en español que se entiende.

El tope de 60 segundos no es un límite del modelo: es de la cuota. Un minuto de
narración se come la mitad del día de GPU.

## Seguridad

| Qué | Cómo | Qué **no** hace |
|---|---|---|
| Llaves de API | Solo en variables de entorno del servidor, nunca `NEXT_PUBLIC_` | — |
| Puerta | Contraseña compartida; la cookie lleva SHA-256 de `sal:contraseña` | No identifica personas ni expira |
| Comparación | Tiempo constante (`igualConstante`) | — |
| Abuso | 8 generaciones por minuto y por IP | Es un freno, no una garantía |

Dos honestidades que vale la pena dejar escritas:

- La cookie es **un token derivado, no una firma**: es determinística y no
  caduca. Alcanza para que un link filtrado no se use solo, que es el riesgo
  real acá. No alcanzaría para nada más.
- El tope por IP vive en la memoria de la instancia serverless. Con varias
  instancias activas el límite efectivo es más alto que 8. Frena el goteo, no a
  alguien decidido.

Se eligió contraseña compartida y no un token en el link por una razón que no es
técnica: **se puede explicar por teléfono**.

## Dos trampas que rompen si se tocan

Las dos costaron tiempo. Están acá para que nadie las vuelva a pagar.

**1. `next.config.ts` manda COOP/COEP y eso no es decorativo.**
ffmpeg.wasm necesita `SharedArrayBuffer`, que el navegador solo habilita con
`Cross-Origin-Opener-Policy: same-origin` y `Cross-Origin-Embedder-Policy:
require-corp`. Si se quitan, el video deja de armarse. El efecto secundario es
que **nada se puede cargar desde un CDN**: con COEP activo, un script externo
sin CORP queda bloqueado. Por eso todo es same-origin.

**2. El worker de ffmpeg se sirve crudo desde `public/ffmpeg/`.**
Si se importa desde el bundle, webpack reescribe el `await import(coreURL)` que
el worker hace por dentro y falla con "Cannot find module". Por eso existe
`scripts/copiar-ffmpeg.mjs`, que corre en el build, y por eso se copian las
versiones **ESM** del core y del worker.

## Lo medido

Todo verificado contra los servicios reales el 2026-12-07, no contra READMEs.

| Medición | Resultado |
|---|---|
| Lip-sync, 5 s de audio | 9.8–12.3 s de GPU |
| Entrada 441 px | Salida 440×440, 247 668 bytes |
| Entrada 3511 px | Salida 1920×1920, 4.0 MB, 21.0 s de GPU |
| Bajar el audio a 16 kHz | 441 KB → 160 KB (2.75×) |
| `/api/lipsync` en producción | 200, `video/mp4`, 247 668 bytes, 13.2 s |
| MP4 final | pista `avc1` + audio a 44 100 Hz, voz audible |

La tercera fila es la que justifica reducir la foto a 768 px antes de mandarla:
de 3511 px no se gana nada visible y casi se duplica el tiempo de GPU, que es
exactamente lo que se descuenta de la cuota.

## Pruebas

20 pruebas con `node:test`, sobre lo que tiene reglas que se pueden romper en
silencio: el troceo de texto y el manejo de PCM. Incluyen los casos que
importan de `remuestrear()` — que preserve la duración, que interpole en vez de
repetir muestras, que sobreviva a un PCM con desalineación de bytes.

Lo que no se prueba con pruebas unitarias —ffmpeg.wasm, las llamadas a los dos
servicios externos, el MP4 que sale— se verificó a mano contra lo real, y los
números están arriba.

## Lo que no está, y por qué

- **Generación de imagen con FLUX.** Es fase 1.5. La llave de NVIDIA ya sirve.
- **Base de datos y almacenamiento.** No hacen falta: todo vive en memoria del
  navegador hasta que el usuario descarga el MP4. Es la razón de que no haya
  nada que borrar después.
- **Hostear el Space de MoDA en cuenta propia.** Conviene, porque la cuota se
  calcula sobre la duración *declarada* por el Space: declarando 30 s cuando el
  trabajo real son 12 se rinde mucho más. Hoy se depende de un tercero.

El costo que sí se paga y conviene decirlo: **para que la boca se mueva, la foto
y la voz pasan por infraestructura de Hugging Face.** El pie de página de la app
lo dice, en español y sin vueltas.
