# Prueba de lip-sync en ZeroGPU — 2026-12-07

Evidencia de que el lip-sync de la fase 2 se puede hacer **gratis**, verificada
contra servicios reales, no contra READMEs.

## Qué hay acá

| Archivo | Qué es |
|---|---|
| `moda-isabela-5s.mp4` | **El resultado.** Retrato + voz de Isabela, con la boca moviéndose |
| `retrato-entrada.jpg` | La foto que entró (ejemplo del propio Space, no de la familia) |
| `isabela-5s.wav` | El audio que entró: los primeros 5 s |
| `isabela-12s.wav` | El audio completo, 11.89 s, por si se reintenta |
| `texto.txt` | El texto narrado |
| `probar.py` | El cliente que llama a cualquier Space de Gradio y mide cada etapa |

El texto se eligió denso en bilabiales (p, b, m) y con ñ: el cierre de labios es
lo que delata un lip-sync malo, así que es lo que hay que mirar.

## Lo medido

Space: [`multimodalart/MoDA-fast-talking-head`](https://huggingface.co/spaces/multimodalart/MoDA-fast-talking-head), hardware `zero-a10g`.

| | |
|---|---|
| Generación | **12.1 s** para 5 s de audio |
| Total con subida y descarga | 13.6 s |
| Salida | MP4 de 5.00 s, video + audio, 440×440, 247 KB |

Se rastrearon 315 Spaces de lip-sync: 54 corriendo, **6 con GPU**, y solo 2
aceptan foto + audio (MoDA y EchoMimic).

## El tope que importa

Sin cuenta, ZeroGPU da **2 minutos de GPU al día**: alcanza para **una sola
generación**. El segundo intento y todos los siguientes fallan con `error: null`.

EchoMimic ni arranca sin cuenta — pide 200 s de duración y el tope anónimo es
120 s:

> "The requested GPU duration (200s) is larger than the maximum allowed"

Lo que se descuenta es la duración **declarada** por el Space, no el cómputo
real. Por eso conviene hostear el nuestro: declarando 30 s (el trabajo real
fueron 12) rinde mucho más con la misma cuota.

Escalones: anónimo 2 min/día → cuenta gratis 5 min/día → PRO $9/mes 40 min/día.

## Lo verificado a ojo

**El lip-sync calza con el español.** Confirmado el 2026-12-07 viendo el MP4 con
audio. No hacía falta que el modelo declare soporte de español: trabaja sobre la
señal de audio, no sobre fonemas de un idioma concreto.

**Anda con caras fotográficas con edad.** Segunda corrida, 2026-12-07, ya con
token de la cuenta `thomasZo`: retrato fotográfico de un hombre canoso con
arrugas marcadas. La boca abre y cierra, se ven los dientes, y —lo que importa—
**no se deforma la textura de la piel**: los pliegues nasolabiales, las arrugas
de la frente y las canas quedan nítidas. Nada de aspecto plástico.

Ese video no se versiona: es una cara reconocible de una persona real, y este
repo es público. Quedó en el scratchpad de la sesión.

| | Anime 441×441 | Foto 3511×3511 |
|---|---|---|
| Generación | 12.1 s | 21.0 s |
| Salida | 440×440, 247 KB | **1920×1920**, 4.0 MB |

La resolución de salida sigue a la de entrada, con techo en 1920. Conviene
reducir la foto antes de mandarla: de 3511 px no se gana nada y se paga en
tiempo de GPU.

## En qué terminó esto

Ya no es una prueba: el lip-sync está integrado y corriendo en producción. Lo
que se midió acá es lo que fijó los parámetros del código — reducir la foto a
768 px, mandar el audio a 16 kHz y topar la narración en 60 segundos.

Con 5 minutos de GPU por día y ~2.4× la duración del audio por video, salen
unos 10 videos cortos diarios **para toda la app**, no por persona. Agotada la
cuota, el video sale igual con la foto quieta.

Cómo quedó armado: [`../../docs/arquitectura.md`](../../docs/arquitectura.md).

## Cómo repetirlo

```bash
python3 -I probar.py multimodalart-moda-fast-talking-head generate_motion \
  retrato-entrada.jpg isabela-5s.wav '["None", 1.2]'
```

## Ojo

MuseTalk, que figuraba como candidato por sus números (MIT, 30 fps, 4 GB), **no
tiene ningún Space vivo en ZeroGPU**: el oficial está en `RUNTIME_ERROR` y el
resto corre en CPU. MoDA es el que funciona hoy.
