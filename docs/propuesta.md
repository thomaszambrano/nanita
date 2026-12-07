# Propuesta: dar voz a una imagen

Fecha: 2026-12-07

## El problema

Dada una imagen (generada por IA o una foto) y un texto, producir algo que un
familiar pueda ver y compartir: la imagen con una narración en español, voz
femenina.

## El hallazgo que define el plan

Revisando el catálogo de build.nvidia.com hay una buena y una mala noticia.

**La voz sale gratis y en español.** Magpie TTS Multilingual tiene voces en
español (es-US): Isabela (con estilos Neutral, Calm, Sad, Angry y Happy), Diego,
Ray, Jason, Leo, Pascal, Mia, Sofia, Aria y Louise. Isabela, Mia, Sofia y Aria
son femeninas, e Isabela además trae control de emoción. Se llama por HTTP con
un POST multipart y encaja sin problema en una función serverless.

**NVIDIA ya no tiene endpoint gratuito de "foto que habla".** Audio2Face-3D está
deprecado y, de todos modos, convierte audio en blendshapes faciales para
personajes 3D: no anima una fotografía. El lip-sync real sobre una imagen
necesita GPU, y Vercel no sirve para eso (250 MB de bundle, 4.5 MB de payload,
sin GPU, y la postura oficial de Vercel es que ffmpeg en funciones serverless
"no es recomendado").

De ahí las dos fases: la fase 1 es un servicio completo que corre gratis en
Vercel (imagen + narración, con MP4 descargable); la fase 2 agrega lip-sync con
GPU externa. **Lo de "NVIDIA no tiene endpoint gratuito" sigue siendo cierto;
lo que cambió es que el lip-sync gratis existe fuera de NVIDIA** — ver la fase 2,
que está verificada, no proyectada.

## Fase 1 — lo que sí corre en Vercel gratis

```
Navegador (Next.js)
   |  texto + imagen (o prompt)
   v
/api/tts   --> NVIDIA Magpie TTS --> WAV
/api/image --> NVIDIA FLUX       --> PNG   (opcional)
   |
   v
Canvas + ffmpeg.wasm en el navegador --> MP4 para descargar/compartir
```

La clave del diseño: **Vercel solo hace de proxy liviano** (segundos, texto y
audio pequeño) y el armado del video pasa en el navegador. Así no se toca ningún
límite de la capa gratuita y el MP4 se genera sin costo, con la CPU de quien lo
usa.

| Pieza | Cómo | Por qué |
|---|---|---|
| Voz | Magpie TTS Multilingual, `es-US`, `Magpie-Multilingual.ES-US.Isabela` | Femenina, en español, gratis, HTTP simple |
| Imagen (opcional) | FLUX en build.nvidia.com | Misma llave, mismo flujo |
| Video | `ffmpeg.wasm` en el cliente: imagen fija + audio + zoom suave | MP4 real para WhatsApp, sin servidor |
| Hosting | Next.js en Vercel Hobby | 1M invocaciones, 100 GB de transferencia, 300 s por función |
| Almacenamiento | Ninguno al inicio | Menos piezas, nada que limpiar ni pagar |

### El detalle técnico que importa

La entrada de texto está limitada a 350 caracteres por llamada, así que el
cliente de la API debe **partir el texto por frases** (sin cortar palabras),
pedir un audio por trozo y concatenarlos. Como el audio es PCM lineal,
concatenar es pegar buffers: no hay que reencodificar nada.

## Fase 2 — lip-sync: **resuelto y gratis** (verificado 2026-12-07)

> Esta sección decía que no existía endpoint gratuito de lip-sync. **Era falso.**
> Lo de abajo está medido contra servicios reales, no leído en READMEs.
> La evidencia vive en [`pruebas/lipsync/`](../pruebas/lipsync/LEEME.md).

El camino es **Hugging Face ZeroGPU** con el Space
[`multimodalart/MoDA-fast-talking-head`](https://huggingface.co/spaces/multimodalart/MoDA-fast-talking-head)
(hardware `zero-a10g`). Se rastrearon 315 Spaces de lip-sync: 54 corriendo,
6 con GPU, y solo 2 aceptan foto + audio.

### Las dos corridas

| | Retrato ilustrado 441×441 | **Foto real 3511×3511** |
|---|---|---|
| Generación | 12.1 s | 21.0 s |
| Total con subida y descarga | 13.6 s | 23.6 s |
| Salida | 440×440, 247 KB | **1920×1920**, 4.0 MB |

Las dos dieron MP4 de 5.00 s con pista de video y de audio.

**Lo verificado a ojo:** el movimiento de la boca calza con el español, y sobre
una cara fotográfica con canas y arrugas marcadas **no se deforma la textura de
la piel** — los pliegues nasolabiales y las arrugas de la frente quedan nítidas.
Que el modelo no declare soporte de español no importa: trabaja sobre la señal
de audio, no sobre fonemas de un idioma concreto.

**La resolución de salida sigue a la de entrada, con techo en 1920.** Mandar
3511 px no mejora nada y casi duplica el tiempo de GPU, que es lo que se
descuenta de la cuota. `lib/imagen.ts` tiene que reducir la foto antes de
mandarla.

### La cuota

Lo que se descuenta es la duración **declarada** por el Space, no el cómputo
real. Y el cómputo escala con el audio: 5 s de narración costaron 12.1 s de GPU
sobre una imagen chica, o sea ~2.4×.

| Cuenta | GPU/día | Mensajes de 30 s (~70 s de GPU) |
|---|---|---|
| Anónima | 2 min | 1 |
| Gratis | 5 min | ~4 |
| PRO USD 9/mes | 40 min | ~34 |

Agotada la cuota anónima, Gradio devuelve `event: error` con `data: null` y
ninguna explicación. Con token en `Authorization: Bearer` la cuota se carga a la
cuenta propia; alcanza un token **de solo lectura**.

### Por qué no las otras opciones

| Opción | Veredicto |
|---|---|
| **Azure** (GPU del Student Pack) | **No.** Las suscripciones gratuitas y de estudiante no son elegibles para aumento de cuota de GPU: las familias N-series arrancan en 0 vCPU y la solicitud se rechaza por tipo de suscripción. Comprobable en *Usage + quotas → filtrar por región → NC/NV* |
| **Cloudflare Workers AI** | **No.** Sus modelos de lip-sync (`veed/fabric-1.0`, `pruna/p-video-avatar`, `bytedance/seedance-1.5-pro`) son de terceros y se facturan por Unified Billing con créditos prepagos. Quedan fuera de los 10 000 Neurons/día gratuitos |
| **Modal** | Posible respaldo pago: USD 30/mes de crédito recurrente, T4 a USD 0.000150/s (~55 h/mes). **Exige tarjeta registrada** |
| Pay-per-use (Replicate / fal) | ~USD 0.05-0.20 por minuto. Innecesario mientras ZeroGPU alcance |
| CPU en servidor | Inviable: 6.9 s de video tomaron 14.7 min en 4 núcleos |

**MuseTalk** parecía el mejor candidato por sus números (MIT, 30 fps, 4 GB de
VRAM, acepta imagen fija). **No tiene ningún Space vivo en ZeroGPU**: el oficial
está en `RUNTIME_ERROR` y el resto corre en `cpu-basic`. Es el ejemplo de por
qué estas cosas se verifican y no se leen.

### ¿Y el modelo de lip-sync de NVIDIA? (revisado 2026-12-07)

**Sí existe. No se puede usar.** Hay tres cosas con nombres parecidos y conviene
no confundirlas:

| Modelo | Qué es | Por qué no sirve |
|---|---|---|
| [`audio2face-3d`](https://build.nvidia.com/nvidia/audio2face-3d) | Audio `.wav` → blendshapes faciales para personajes **3D** | No anima una fotografía. Salida en protobuf, no video |
| **Maxine LipSync NIM** ([docs](https://docs.nvidia.com/nim/maxine/lipsync/latest/index.html)) | Contenedor NIM, video + audio → video | Se despliega en **tu propia GPU** (`NIM_TAGS_SELECTOR`, CUDA, TensorRT, Triton). No hay endpoint hosteado |
| [**`lipsync`**](https://build.nvidia.com/nvidia/lipsync) (AR SDK, 17/10/2025) | Imagen + audio → imagen con labios sincronizados | *"To try out this model, you must join the **Private Access Program**"*. Se baja con el instalador del **NVIDIA AR SDK** y corre en GPU Turing o superior |

Lo irónico es que el tercero encajaría **mejor** que MoDA: acepta imagen + audio
directo y devuelve la misma resolución de entrada, hasta 4K (MoDA tiene techo en
1920). Está fuera de alcance igual.

**Verificado contra la API, no solo leído:** `GET api.nvcf.nvidia.com/v2/nvcf/functions`
con nuestra llave devuelve **137 funciones, 104 activas, ninguna de lip-sync**.
Las únicas de imagen o video son variantes de FLUX y un detector de video
sintético. No es falta de permiso: la función no existe para la cuenta.

De paso, el mismo listado confirma que hay FLUX nuevos disponibles para la fase
1.5: `ai-flux-3-image-klein`, `ai-flux_2-klein-4b`, además de
`ai-flux_1-dev/-schnell/-kontext-dev`.

### Cómo integrarlo

`/api/lipsync` como paso **adicional**, nunca como reemplazo. El MP4 que arma
ffmpeg.wasm hoy sigue siendo la salida garantizada: si la cuota se agotó, si el
Space está dormido o si tarda demasiado, el usuario igual recibe su video con
foto quieta. El lip-sync es una mejora que a veces llega, no una dependencia que
puede tumbar el servicio.

`pruebas/lipsync/probar.py` ya habla el protocolo completo de Gradio (subida
multipart → `POST /gradio_api/call/<endpoint>` → SSE), así que portarlo a una
ruta de Next es traducción, no diseño.

Conviene **duplicar el Space a la cuenta propia** y declararle un `duration`
ajustado: la cuota se calcula sobre lo declarado, y así no se depende de que un
tercero mantenga el suyo vivo.

### El costo que no es dinero

Toda foto que pase por acá **se sube a infraestructura de Hugging Face**, junto
con el audio. Duplicar el Space mejora el control pero no cambia eso. No es un
problema que se resuelva con código: es un intercambio que hay que aceptar a
ojos abiertos antes de que esto llegue al celular de la familia.

## Plan de trabajo

1. **Verificar la llave (30 min, primero que todo).** Crear la cuenta en
   build.nvidia.com y llamar `list_voices` con curl. Es el paso crítico: la
   página del modelo muestra la etiqueta "Downloadable" y no "Free Endpoint",
   aunque sí ofrece botón "Get API Key", pestaña "Try API" y menciona "Free APIs
   for development" con aviso de rate limiting. Si el endpoint gratuito no
   responde, el plan B es `magpie-tts-zeroshot`, que sí lleva la etiqueta de
   endpoint gratuito e incluye voces femenina y masculina predefinidas.
2. **Ruta `/api/tts` + troceo de texto.** Devuelve WAV. Probar con un párrafo
   largo en español.
3. **UI mínima en español.** Subir foto, escribir texto, elegir voz y emoción,
   escuchar. Mobile-first: se va a abrir desde el celular.
4. **Exportar MP4** con ffmpeg.wasm y botón de compartir.
5. **Blindaje** (ver abajo) y deploy.
6. **Decidir sobre lip-sync** ya con algo funcionando en la mano.

Del 2 al 5 es un fin de semana con Next.js ya conocido.

## Riesgos y blindaje

- **La llave se puede agotar si el link se filtra.** El límite gratuito es de
  unos 40 requests por minuto, y NVIDIA confirmó en sus foros que ya no usa
  créditos sino rate limits, sin forma oficial de subirlos. Contraseña
  compartida o rate limit por IP desde el día uno. La llave nunca va al cliente.
- **Términos de uso.** Es un servicio de prueba (NVIDIA API Trial Service Terms)
  y el plan Hobby de Vercel es solo uso personal no comercial. Para uso familiar
  está bien; si esto llega a ser parte de un negocio, ambas cosas hay que migrar
  a plan pago.
- **Latencia variable.** La capa gratuita comparte GPUs: la UI necesita estados
  de carga honestos, no un spinner que parezca colgado.
- **Consentimiento de voz.** Si se usa `magpie-tts-zeroshot` para clonar una
  voz, solo con la voz propia: el modelo exige que la muestra diga "I consent to
  use my voice to create a synthetic voice".

## Dato suelto por revisar

`wan2.2-animate-2-14b` (Wan-ai) es un framework de animación de personajes en el
catálogo de NVIDIA, aunque aparece como descargable y no con endpoint gratuito.
Ya no es urgente: la fase 2 se resolvió por otro lado.

**FLUX responde.** Las pruebas contra `flux.1-dev` y `flux.1-schnell` dieron 422
por parámetros (`steps` tiene que ser ≥5; `seed` no se acepta), no por
autenticación: los endpoints y la llave funcionan. Es insumo para la fase 1.5.

## Fuentes

- Catálogo y modelos: https://build.nvidia.com/models
- Magpie TTS Multilingual: https://build.nvidia.com/nvidia/magpie-tts-multilingual
- Magpie TTS Zeroshot: https://build.nvidia.com/nvidia/magpie-tts-zeroshot
- Voces por idioma: https://docs.nvidia.com/nim/speech/latest/reference/support-matrix/tts.html
- Audio2Face-3D (deprecado): https://build.nvidia.com/nvidia/audio2face-3d
- Límites de funciones en Vercel: https://vercel.com/docs/functions/limitations
- Plan Hobby de Vercel: https://vercel.com/docs/plans/hobby
- Spaces como endpoints de API: https://huggingface.co/docs/hub/spaces-api-endpoints
- ZeroGPU desde los clientes: https://gradio.app/docs/python-client/using-zero-gpu-spaces
- MoDA fast talking head: https://huggingface.co/spaces/multimodalart/MoDA-fast-talking-head
