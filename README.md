# Nanita

Una foto + un texto → un video MP4 con narración en español, voz femenina y la
boca moviéndose. Pensado para hacerse desde el celular y mandarse por WhatsApp.

**En producción:** <https://nanita-mu.vercel.app> (pide contraseña)

▶ **Ejemplo de salida:** [`pruebas/lipsync/moda-isabela-5s.mp4`](pruebas/lipsync/moda-isabela-5s.mp4)
(retrato + voz de Isabela, con la boca sincronizada)

No es un producto comercial: es un regalo para un familiar. Esa decisión manda
en todo lo demás — la interfaz va en español, sin jerga, sin pedir llaves de
API, con un botón grande; y el presupuesto de operación es **cero pesos**, sobre
capas gratuitas.

| | |
|---|---|
| **Cómo está armado y por qué** | [`docs/arquitectura.md`](docs/arquitectura.md) |
| **Desplegar en Vercel, paso a paso** | [`docs/despliegue.md`](docs/despliegue.md) |
| **API de NVIDIA: endpoints y verificación** | [`docs/api-nvidia.md`](docs/api-nvidia.md) |
| **La propuesta original y las alternativas descartadas** | [`docs/propuesta.md`](docs/propuesta.md) |
| **Evidencia medida del lip-sync** | [`pruebas/lipsync/LEEME.md`](pruebas/lipsync/LEEME.md) |

## Empezar

```bash
pnpm install
cp .env.example .env.local      # y poner la llave de build.nvidia.com
pnpm verificar                  # ¿responde el endpoint gratuito?
pnpm dev
```

`pnpm verificar` corre los curl de [`docs/api-nvidia.md`](docs/api-nvidia.md):
lista las voces, sintetiza una frase y mide dónde empieza a fallar el texto
largo. Si eso no pasa, no tiene sentido seguir; el plan B está en la sección 3
de ese documento.

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo |
| `pnpm test` | 20 pruebas: troceo de texto y manejo de PCM |
| `pnpm typecheck` | TypeScript |
| `pnpm build` | Copia el core de ffmpeg a `public/` y compila |
| `pnpm verificar` | Verifica la llave y los endpoints de NVIDIA |

En desarrollo, `/prueba` arma un MP4 de ejemplo **sin tocar ninguna API**:
sirve para saber si ffmpeg.wasm funciona en un navegador concreto, que es lo
único que no se puede simular. En producción esa ruta devuelve 404.

## Cómo funciona, en corto

```
NAVEGADOR                     VERCEL                    AFUERA

 texto ─────────────────────► /api/tts ───────────────► NVIDIA Magpie TTS
        WAV 44.1 kHz ◄─────────                          (es-US, voz femenina)

 foto + audio a 16 kHz ─────► /api/lipsync ───────────► Hugging Face ZeroGPU
        MP4 con la boca ◄─────                           (Space de MoDA)

 ffmpeg.wasm: le repone el audio bueno ──► MP4 final
 (si algo falló: foto quieta + audio, desde cero)
```

Tres ideas sostienen todo esto:

1. **El video se arma en el navegador**, no en el servidor. Vercel Hobby no
   tiene GPU, topa el payload en 4.5 MB y desaconseja ffmpeg en funciones. El
   servidor existe nada más que para guardar secretos.
2. **El lip-sync es aditivo, nunca una dependencia.** Si falta el token, se
   agotó la cuota del día o el Space está dormido, el usuario recibe igual su
   video con la foto quieta y un aviso en español. Nunca se queda sin nada.
3. **El audio nunca se recodifica.** Magpie devuelve PCM lineal, así que
   concatenar es pegar buffers y el remux final copia los cuadros con
   `-c:v copy`.

El porqué de cada una, con los números medidos, está en
[`docs/arquitectura.md`](docs/arquitectura.md).

## El mapa del código

| Archivo | Responsabilidad |
|---|---|
| `lib/texto.ts` | Trocea por frases, nunca a media palabra |
| `lib/nvidia.ts` | Cliente de Magpie TTS, reintentos y errores en español |
| `lib/wav.ts` | Parsea PCM, concatena y remuestrea sin recodificar |
| `lib/lipsync.ts` | Cliente del Space de ZeroGPU. `HF_TOKEN` vive **solo** acá |
| `lib/lipsync-cliente.ts` | Lado navegador: achica la foto, baja el audio a 16 kHz |
| `lib/video.ts` | ffmpeg.wasm: arma el MP4, y el remux del audio bueno |
| `lib/imagen.ts` | Normaliza la foto en canvas (lados pares, ≤1280 px) |
| `lib/auth.ts` + `middleware.ts` | La puerta: contraseña compartida |
| `lib/ratelimit.ts` | Tope por IP para no quemar el cupo gratuito |

```
app/
  page.tsx              UI: foto, texto, voz, botón
  entrar/page.tsx       contraseña compartida
  prueba/               solo dev: ffmpeg.wasm sin gastar cupo
  api/tts/              POST {texto,voz,emocion} -> WAV
  api/lipsync/          POST multipart {foto,audio} -> MP4 con la boca movida
  api/voces/            diagnóstico: list_voices del endpoint
  api/login/            emite la cookie a partir de APP_PASSWORD
```

## Variables de entorno

Van en `.env.local` (desarrollo) y en Vercel (producción). **Ninguna lleva
`NEXT_PUBLIC_`:** las llaves nunca llegan al navegador. Cómo cargarlas y qué
revisar después: [`docs/despliegue.md`](docs/despliegue.md).

| Variable | Para qué | Si falta |
|---|---|---|
| `NVIDIA_API_KEY` | Llave de build.nvidia.com (prefijo `nvapi-`) | No hay voz |
| `NVIDIA_TTS_URL` | Host del modelo de voz | No hay voz |
| `APP_PASSWORD` | Contraseña compartida | **El sitio queda abierto** |
| `HF_TOKEN` | Token de Hugging Face, de solo lectura | Sale la foto quieta |

`HF_TOKEN` es la única que puede faltar sin romper nada: alcanza con un token
`read`, y su único efecto es que la cuota de GPU se cargue a tu cuenta (5
minutos por día) en vez del pozo anónimo (2 minutos).

## Estado

Funcionando de punta a punta en producción, verificado el 2026-12-07 desde el
navegador de escritorio y contra la API desplegada: foto + texto → MP4 con
narración y la boca en movimiento.

Lo que falta:

- **Probarlo en un celular de verdad, sobre todo iPhone.** Es el único riesgo
  abierto y todavía no se hizo: ffmpeg.wasm y `SharedArrayBuffer` dependen del
  navegador, y eso no se simula desde el escritorio.
- `HF_TOKEN` en el entorno Preview — está en Production y Development. Preview
  queda tapado por el login de Vercel, así que no afecta a nadie.
- Generación de imagen con FLUX (`/api/image`): fase 1.5.
- Hostear el Space de MoDA en cuenta propia, para no depender de un tercero y
  estirar la cuota. El porqué está en [`docs/arquitectura.md`](docs/arquitectura.md).

## Licencia y alcance

Proyecto personal, sin fines comerciales — el plan Hobby de Vercel y la capa
gratuita de NVIDIA están restringidos a ese uso. La API de NVIDIA es un servicio
de prueba, bajo sus *API Trial Service Terms*.
