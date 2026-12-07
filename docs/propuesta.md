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
GPU externa solo si vale el costo.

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

## Fase 2 — lip-sync, si lo quieren

| Opción | Costo | Realidad |
|---|---|---|
| Pay-per-use (Replicate / fal) con SadTalker o LatentSync | ~USD 0.05-0.20 por minuto de video | Lo más práctico; la llave vive en Vercel, el job va asíncrono |
| GPU propia / Colab | Gratis | SadTalker necesita una foto y un audio y corre en GPU modesta o Colab gratis, pero no es un servicio siempre disponible |
| Hugging Face Spaces gratis | Gratis | No sirve como servicio: ZeroGPU da a cuentas gratuitas ~3.5 min de GPU y ~3 ejecuciones por día |
| CPU en servidor | "Gratis" | Inviable: en CPU, 6.9 s de video tomaron 14.7 min en 4 núcleos |

Si se va por pay-per-use hace falta el patrón asíncrono (crear job, devolver id,
hacer polling), porque un video puede tardar más que los 300 s de Vercel.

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
Vale una revisada antes de descartar del todo la animación.

## Fuentes

- Catálogo y modelos: https://build.nvidia.com/models
- Magpie TTS Multilingual: https://build.nvidia.com/nvidia/magpie-tts-multilingual
- Magpie TTS Zeroshot: https://build.nvidia.com/nvidia/magpie-tts-zeroshot
- Voces por idioma: https://docs.nvidia.com/nim/speech/latest/reference/support-matrix/tts.html
- Audio2Face-3D (deprecado): https://build.nvidia.com/nvidia/audio2face-3d
- Límites de funciones en Vercel: https://vercel.com/docs/functions/limitations
- Plan Hobby de Vercel: https://vercel.com/docs/plans/hobby
