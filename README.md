# Nanita

Mini servicio web: una foto + un texto → un video MP4 con narración en español,
voz femenina. Pensado para usarse desde el celular y compartir por WhatsApp.

- **La propuesta completa:** [`docs/propuesta.md`](docs/propuesta.md)
- **API de NVIDIA, endpoints y verificación:** [`docs/api-nvidia.md`](docs/api-nvidia.md)
- **Desplegar en Vercel, paso a paso:** [`docs/despliegue.md`](docs/despliegue.md)
- **Contexto para Claude Code:** [`CLAUDE.md`](CLAUDE.md)

## Empezar

```bash
pnpm install
cp .env.example .env.local      # y poner la llave de build.nvidia.com
pnpm verificar                  # paso 1: ¿responde el endpoint gratuito?
pnpm dev
```

`pnpm verificar` corre los curl de `docs/api-nvidia.md`: lista las voces,
sintetiza una frase y mide dónde empieza a fallar el texto largo. Si eso no
pasa, no tiene sentido seguir: el plan B está en la sección 3 de ese documento.

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo |
| `pnpm test` | Pruebas del troceo de texto y del armado de WAV |
| `pnpm typecheck` | TypeScript |
| `pnpm build` | Copia el core de ffmpeg a `public/` y compila |
| `pnpm verificar` | Verifica la llave y los endpoints de NVIDIA |

En desarrollo, `/prueba` arma un MP4 de ejemplo sin tocar la API de NVIDIA:
sirve para saber si ffmpeg.wasm funciona en un navegador concreto (útil para
probar el celular de verdad). En producción esa ruta devuelve 404.

## Cómo está armado

```
Navegador                         Vercel                    NVIDIA
  foto (nunca sale del teléfono)
  texto ───────────────────────► /api/tts ───────────────► Magpie TTS
                                 (trocea en ≤350 chars,
  WAV ◄──────────────────────────  concatena el PCM)
  ffmpeg.wasm: foto + WAV → MP4
```

El servidor solo hace de proxy liviano. El video se arma en el navegador, así
que no se tocan los límites del plan Hobby de Vercel (4.5 MB de payload, sin GPU,
ffmpeg no recomendado en funciones).

| Archivo | Responsabilidad |
|---|---|
| `lib/texto.ts` | Trocea por frases sin cortar palabras |
| `lib/nvidia.ts` | Cliente de Magpie TTS, reintentos y errores en español |
| `lib/wav.ts` | Parsea WAV/PCM y concatena sin reencodificar |
| `lib/video.ts` | ffmpeg.wasm: foto + audio → MP4 |
| `lib/imagen.ts` | Normaliza la foto (lados pares, máximo 1280 px) |
| `middleware.ts` | Contraseña compartida |
| `lib/ratelimit.ts` | Tope por IP para no quemar el cupo gratuito |

## Variables de entorno

Las tres van en `.env.local` (desarrollo) y en Vercel (producción). Ninguna
lleva `NEXT_PUBLIC_`: la llave nunca llega al navegador. Cómo cargarlas en
Vercel y qué revisar después: [`docs/despliegue.md`](docs/despliegue.md).

| Variable | Para qué |
|---|---|
| `NVIDIA_API_KEY` | Llave de build.nvidia.com (prefijo `nvapi-`) |
| `NVIDIA_TTS_URL` | Host del modelo de voz |
| `APP_PASSWORD` | Contraseña compartida. Si está vacía, **el sitio queda abierto** |

## Lo que todavía no está

- **El deploy.** Funciona de punta a punta en local; nunca se publicó.
  Procedimiento y pendientes en [`docs/despliegue.md`](docs/despliegue.md).
- `/prueba` devuelve 404 en producción, justo donde serviría: diagnosticar el
  celular de la familia.
- Favicon y manifest, para que el ícono en la pantalla de inicio no quede feo.
- Generación de imagen con FLUX (`/api/image`), fase 1.5.
- Lip-sync: no hay endpoint gratuito. Ver `docs/propuesta.md`, fase 2.
