# Proyecto-Mama — contexto para Claude Code

## Qué estamos construyendo

Un mini servicio web que le da voz a una imagen: el usuario pone una foto (o la
genera con IA), escribe un texto, y recibe un video MP4 con esa imagen y una
narración en español con voz femenina.

**Para quién:** un familiar. No es un producto comercial. Esto manda en todas las
decisiones: la UI va en español, mobile-first, sin jerga, sin pedir llaves de API
ni configuración al usuario. Un solo botón grande.

## Estado

Fase 1 funcionando de punta a punta en local, verificada contra la API real el
2026-12-07: foto + texto → MP4 con narración, en el navegador. 14 pruebas en
verde, build limpia, sin errores en consola.

Desplegado en <https://nanita-mu.vercel.app> el 2026-12-07 y verificado ahí
mismo: la puerta cierra, ffmpeg.wasm arma el MP4 y `/api/tts` habla con NVIDIA.

El lip-sync **ya está integrado y verificado en local** el 2026-12-07: cada
video intenta mover la boca y, si no se puede, cae solo a la foto quieta. Falta
cargar `HF_TOKEN` en Vercel para que también funcione en el sitio desplegado.

Siguiente paso: abrir `/prueba` desde el celular de la familia. Es lo único que
no se puede simular y lo único que todavía puede cambiar el plan.

Repo: https://github.com/thomaszambrano/nanita

## Decisiones ya tomadas (no re-litigar sin motivo)

- **Stack:** Next.js (App Router) + TypeScript, desplegado en Vercel (plan Hobby).
- **Voz:** NVIDIA Magpie TTS Multilingual vía la API gratuita de build.nvidia.com.
  Voz por defecto: `Magpie-Multilingual.ES-US.Isabela`, idioma `es-US`. Es la
  única voz femenina en español **con estilos**: las demás se piden sin sufijo.
- **Imagen (opcional):** FLUX en build.nvidia.com, con la misma llave.
- **El video se arma en el navegador** con `ffmpeg.wasm`, no en el servidor.
  Esto es deliberado: ver "Restricciones duras".
- **Sin base de datos y sin almacenamiento** en la fase 1. Todo vive en memoria
  del navegador hasta que el usuario descarga el MP4.
- **Lip-sync: siempre se intenta, nunca se exige.** Hugging Face ZeroGPU + el
  Space `multimodalart/MoDA-fast-talking-head`. Si falla, falta cuota o falta
  `HF_TOKEN`, el usuario recibe igual el MP4 con la foto quieta y un aviso en
  español. Evidencia en `pruebas/lipsync/`, análisis en `docs/propuesta.md`.

## Restricciones duras (verificadas, no son suposiciones)

Vercel Hobby:
- 300 s máximo por función (default y tope), 2 GB RAM, 1 vCPU.
- Payload máximo 4.5 MB. **Por esto la imagen no se sube al servidor.**
- Bundle 250 MB, scratch 500 MB, sin GPU. ffmpeg en funciones serverless no es
  recomendado por Vercel. **Por esto el video se arma en el cliente.**
- El plan está restringido a uso personal no comercial.

API gratuita de NVIDIA:
- ~40 requests por minuto. Ya no hay sistema de créditos, son rate limits.
- El texto de entrada **no** está limitado a 350 caracteres: eso es la UI del
  sitio. El tope real es el tamaño de la respuesta (gRPC corta en 4 MiB), o sea
  ~800 caracteres a 44.1 kHz. `LIMITE_TROZO` está en 500 por margen.
  **Igual hay que trocear por frases y concatenar los audios.**
- Es un servicio de prueba (NVIDIA API Trial Service Terms).

## Reglas de implementación

- `NVIDIA_API_KEY` vive **solo** en variables de entorno del servidor. Nunca
  llega al cliente, nunca se commitea, nunca se pide en la UI.
- Toda llamada a NVIDIA pasa por una ruta en `app/api/`. El navegador no habla
  con NVIDIA directamente.
- Protección contra fuga del link: contraseña compartida simple o rate limit por
  IP, desde el primer deploy. El rate limit gratuito se agota rápido.
- Trocear texto **por frases, nunca a media palabra**. El audio es PCM lineal,
  así que concatenar es pegar buffers; no hay que reencodificar.
- La latencia de la capa gratuita es variable. Estados de carga honestos y
  mensajes de error en español que un no-técnico entienda.
- Mobile-first de verdad: se va a usar desde el celular y el resultado se
  comparte por WhatsApp (de ahí que el formato sea MP4 y no WebM).

## Estructura real

```
app/
  page.tsx              # UI: foto, texto, voz/emoción, botón generar
  entrar/page.tsx       # contraseña compartida
  prueba/               # solo dev: prueba ffmpeg.wasm sin gastar cupo
  api/lipsync/route.ts  # POST multipart {foto,audio} -> MP4 con la boca movida
  api/tts/route.ts      # POST {texto,voz,emocion} -> WAV
  api/voces/route.ts    # diagnóstico: list_voices del endpoint
  api/login/route.ts    # cookie firmada a partir de APP_PASSWORD
lib/
  texto.ts              # troceo por frases, nunca a media palabra
  nvidia.ts             # cliente Magpie + reintentos + errores en español
  lipsync.ts            # cliente del Space de ZeroGPU (HF_TOKEN vive solo acá)
  lipsync-cliente.ts    # lado navegador: achica foto, baja el audio a 16 kHz
  wav.ts                # parseo y concatenación de PCM
  video.ts              # ffmpeg.wasm: foto + audio -> MP4, y remux del audio bueno
  imagen.ts             # normaliza la foto en canvas
  voces.ts, auth.ts, ratelimit.ts
middleware.ts           # puerta de contraseña
scripts/
  verificar-nvidia.sh   # paso 1 del plan, un solo comando
  copiar-ffmpeg.mjs     # core de ffmpeg -> public/ (corre en el build)
test/                   # node:test sobre texto.ts y wav.ts
pruebas/lipsync/        # evidencia de la fase 2: ver su LEEME.md
  probar.py             # cliente de Gradio/ZeroGPU, mide cada etapa
  probar.sh             # lo corre leyendo HF_TOKEN de .env.local
```

### Dos cosas que no son obvias y rompen si se tocan

- **`next.config.ts` manda COOP/COEP.** ffmpeg.wasm necesita SharedArrayBuffer.
  Si se quitan esos headers, el video deja de armarse. Como efecto secundario,
  nada se puede cargar desde un CDN: todo tiene que ser same-origin.
- **El worker de ffmpeg se sirve crudo desde `public/ffmpeg/`.** Si se importa
  desde el bundle, webpack reescribe el `await import(coreURL)` del worker y
  falla con "Cannot find module". Por eso existe `scripts/copiar-ffmpeg.mjs`
  y por eso se copian las versiones **ESM** del core y del worker.

## Orden de trabajo

1. **Verificar la llave antes de escribir código.** `docs/api-nvidia.md` tiene
   los curl exactos. Si el endpoint de Magpie Multilingual no responde, el plan
   B es `magpie-tts-zeroshot` (ver ese mismo archivo).
2. ~~`/api/tts` + troceo de texto~~ — hecho. Falta probarlo contra la API real.
3. ~~UI mínima en español, mobile-first~~ — hecha.
4. ~~Export a MP4 con ffmpeg.wasm + botón de compartir~~ — hecho y verificado.
5. ~~Contraseña / rate limit~~ — hechos.
6. ~~Deploy en Vercel~~ — hecho. Ver `docs/despliegue.md`.
7. ~~Integrar el lip-sync como `/api/lipsync`~~ — hecho y verificado en local.
8. Cargar `HF_TOKEN` en Vercel (los tres entornos) y probarlo desplegado.
9. Probar `/prueba` en el celular de la familia. ← lo único que no se simula

## Decisiones de la fase 1 (ya resueltas en código)

- **Contraseña compartida**, no token en el link: más fácil de explicar por
  teléfono. `APP_PASSWORD` vacía = sitio abierto; el middleware no protege nada.
- **Solo subir foto** en el primer deploy. FLUX queda para la fase 1.5.
- **Las dos opciones de video**: "foto quieta" por defecto y "zoom suave" como
  alternativa, porque el zoom es más caro de renderizar en un celular.

## Pendientes de decisión

- ¿`LIMITE_TROZO` sube de 350? Depende de lo que mida `pnpm verificar` (paso 1c).
- ~~¿Vale la pena el lip-sync de la fase 2?~~ Es viable y gratis. Lo que queda
  por decidir es si se acepta el costo que no es dinero: **toda foto pasa por
  infraestructura de Hugging Face**, junto con el audio.
- ¿Se duplica el Space de MoDA a la cuenta propia? Conviene: la cuota se calcula
  sobre la duración *declarada* por el Space, y así no se depende de un tercero.

## Fase 2: lo que hay que saber antes de tocarla

- `HF_TOKEN` en `.env.local` y en Vercel. Alcanza un token **de solo lectura**:
  solo sirve para que la cuota de GPU se cargue a la cuenta propia (5 min/día)
  en vez del pozo anónimo (2 min/día).
- **La resolución de salida sigue a la de entrada, con techo en 1920.** Reducir
  la foto en `lib/imagen.ts` antes de mandarla: de 3511 px no se gana nada y
  casi duplica el tiempo de GPU, que es lo que se descuenta de la cuota.
- El lip-sync es **aditivo**. Si la cuota se agotó o el Space está dormido, el
  usuario recibe igual el MP4 con foto quieta. Nunca una dependencia dura.
