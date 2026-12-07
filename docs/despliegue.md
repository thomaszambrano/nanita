# Despliegue en Vercel

Estado: **todavía no se desplegó.** Este documento es el procedimiento, no un
registro de algo ya hecho.

## Antes de empezar

1. `pnpm verificar` tiene que pasar en local. Si el endpoint de NVIDIA no
   responde, desplegar no arregla nada.
2. Decidir la contraseña compartida. Si `APP_PASSWORD` queda vacía, el
   middleware no protege nada y **el sitio queda abierto a quien tenga el
   link** — con tu llave de NVIDIA detrás.

## Variables de entorno

Las tres van en Vercel → Project → Settings → Environment Variables, en los tres
entornos (Production, Preview, Development). Ninguna lleva `NEXT_PUBLIC_`.

| Variable | Valor | Si falta |
|---|---|---|
| `NVIDIA_API_KEY` | La llave `nvapi-...` | `/api/tts` responde 500 con un mensaje en español |
| `NVIDIA_TTS_URL` | El host de invocación de Magpie (ver `.env.example`) | Igual que arriba |
| `APP_PASSWORD` | La contraseña que le pasás a la familia | **El sitio queda abierto** |

Cuidado con **Preview**: cada rama genera una URL pública. Si `APP_PASSWORD` no
está puesta ahí también, cada preview es un sitio abierto más.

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

En este orden. Los tres primeros se hacen desde la computadora; el cuarto es el
que de verdad importa y hay que hacerlo **desde un celular**.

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

   > Hoy `/prueba` devuelve 404 en producción. Ver "Pendientes" abajo.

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
| Payload de Vercel | 4.5 MB | No aplica: la foto nunca sale del teléfono |

El tope por IP vive en la memoria de la instancia serverless, así que con varias
instancias activas el límite real es más alto que 8. Es un freno, no una
garantía.

## Pendientes conocidos

- `/prueba` devuelve 404 en producción (`app/prueba/page.tsx`), justo cuando más
  sirve: diagnosticar el celular de la familia. Conviene cambiar esa condición
  por la contraseña.
- No hay favicon ni manifest, así que guardar el sitio en la pantalla de inicio
  del teléfono queda feo y el middleware ya reserva esas rutas.
- No hay generación de imagen con FLUX (`/api/image`): fase 1.5.
- No hay lip-sync: fase 2, y hoy no existe endpoint gratuito. Ver
  [`propuesta.md`](propuesta.md).
