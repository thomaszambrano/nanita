# Despliegue en Vercel

Estado: **desplegado y verificado el 2026-12-07.**
Producción: <https://nanita-mu.vercel.app> (proyecto `thomas-oz-24/nanita`).

Las cuatro verificaciones de abajo pasaron, salvo la del celular, que sigue
pendiente porque necesita el teléfono en la mano.

## Antes de empezar

1. `pnpm verificar` tiene que pasar en local. Si el endpoint de NVIDIA no
   responde, desplegar no arregla nada.
2. La contraseña compartida está en `.env.local` y cargada en Vercel. Si
   `APP_PASSWORD` queda vacía allá, el middleware no protege nada y **el sitio
   queda abierto a quien tenga el link** — con tu llave de NVIDIA detrás.

## Variables de entorno

Las cuatro van en Vercel → Project → Settings → Environment Variables, en los
tres entornos (Production, Preview, Development). Ninguna lleva `NEXT_PUBLIC_`.

| Variable | Valor | Si falta |
|---|---|---|
| `NVIDIA_API_KEY` | La llave `nvapi-...` | `/api/tts` responde 500 con un mensaje en español |
| `NVIDIA_TTS_URL` | El host de invocación de Magpie (ver `.env.example`) | Igual que arriba |
| `APP_PASSWORD` | La contraseña que le pasás a la familia | **El sitio queda abierto** |
| `HF_TOKEN` | Token de Hugging Face, alcanza de solo lectura | La boca no se mueve: el video sale con la foto quieta |

`HF_TOKEN` es la única que puede faltar sin romper nada. `/api/lipsync` responde
503 con un mensaje en español y la app arma el MP4 de siempre.

Hoy las tres están cargadas **solo en Production**. Eso no abre ningún agujero,
porque las URLs de Preview están tapadas por el login de Vercel (Deployment
Protection), verificado: la URL del deployment redirige a `vercel.com/sso-api`.
Lo que sí pasa es que un preview no va a funcionar — `/api/tts` responde 500 y
el sitio no pide contraseña — hasta que se carguen también ahí.

## El despliegue

```bash
pnpm dlx vercel@latest login
pnpm dlx vercel@latest link      # crear el proyecto
pnpm dlx vercel@latest --prod
```

O conectando el repo desde el panel de Vercel, que además da deploy automático
en cada push a `main`.

No hace falta `vercel.json`: Vercel detecta Next.js y ejecuta el script `build`
del `package.json`, que es el que copia el core de ffmpeg a `public/ffmpeg/`.

## Qué revisar después del primer deploy

En este orden. Los tres primeros se hacen desde la computadora y ya pasaron el
2026-12-07; el cuarto es el que de verdad importa y hay que hacerlo **desde un
celular**.

1. **La puerta cierra.** Abrir la URL en una ventana privada. Tiene que pedir
   contraseña. Si entra directo, `APP_PASSWORD` no quedó puesta.
2. **Las cabeceras llegan.** El video no se arma sin aislamiento de origen:
   ```bash
   curl -sI https://TU-URL/ | grep -i cross-origin
   ```
   Tienen que aparecer `Cross-Origin-Opener-Policy: same-origin` y
   `Cross-Origin-Embedder-Policy: require-corp`.
3. **El core de ffmpeg se publicó.**
   ```bash
   curl -sI https://TU-URL/ffmpeg/ffmpeg-core.wasm | head -1
   ```
   Tiene que dar `200`, no `404`. Un 404 acá significa que el script de build no
   corrió y el video va a fallar en el navegador sin explicación clara.
4. **Funciona en el celular de verdad.** Abrir `/prueba` desde el teléfono que
   se va a usar. Esa página arma un MP4 de ejemplo sin gastar cupo de NVIDIA, y
   dice si el navegador tiene `SharedArrayBuffer` y `crossOriginIsolated`.

   `/prueba` existe en producción, pero detrás de la contraseña: primero hay
   que entrar.

   Es el punto más incierto del proyecto: ffmpeg.wasm descarga 32 MB y arma el
   video con la CPU y la memoria del teléfono. En Chrome de escritorio tarda
   ~1 s por cada 3 s de video; en un teléfono viejo puede ser mucho más, o
   quedarse sin memoria.

## Límites con los que se vive

| Límite | Valor | Qué pasa si se toca |
|---|---|---|
| Rate limit de NVIDIA | ~40 req/min por cuenta | `/api/tts` devuelve 429 con mensaje en español |
| Tope por IP de la app | 8 generaciones/minuto | Mensaje "Estás generando muy seguido" |
| Duración de función | 300 s | Un texto de 2000 caracteres usa ~4 llamadas, unos 15 s |
| Payload de Vercel | 4.5 MB | `/api/lipsync` manda foto reducida + audio a 16 kHz: ~2 MB para un minuto |

El tope por IP vive en la memoria de la instancia serverless, así que con varias
instancias activas el límite real es más alto que 8. Es un freno, no una
garantía.

## Pendientes conocidos

- No hay generación de imagen con FLUX (`/api/image`): fase 1.5.
- `HF_TOKEN` está cargada en Production y Development, **no en Preview**: el
  CLI de Vercel 51.7.0 la rechaza en ese entorno. No molesta a nadie, porque
  las URLs de Preview están tapadas por el login de Vercel.
- La cuota de ZeroGPU son 5 minutos de GPU por día para toda la app, no por
  persona. Son unos 10 videos de 15 segundos. Agotada, el video sale igual con
  la foto quieta.

## Resultado del primer deploy (2026-12-07)

| Verificación | Resultado |
|---|---|
| `/` y `/prueba` sin cookie | 307 → `/entrar` |
| `/api/tts` sin cookie | 401 |
| COOP / COEP | `same-origin` / `require-corp` |
| `/api/lipsync` sin cookie | 401 |
| `/api/lipsync` con cookie | 200, `video/mp4`, 247 668 bytes, 13.2 s |
| `/ffmpeg/ffmpeg-core.wasm` | 200, 32 232 419 bytes |
| `/prueba` en Chrome de escritorio | MP4 de 62 470 bytes en 6114 ms |
| `/api/tts` con cookie, llamada real a NVIDIA | 200, 1 trozo, 6.13 s, WAV PCM 16 bits mono 44.1 kHz, 2.3 s de ida y vuelta |

Los 6114 ms de `/prueba` contra los 945 ms en local son la descarga de los
32 MB de wasm, no el armado del video.
