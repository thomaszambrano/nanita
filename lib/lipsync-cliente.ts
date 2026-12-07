import { construirWav, duracionSegundos, parsearAudio, remuestrear } from "@/lib/wav";
import { reducir } from "@/lib/imagen";
import { SAMPLE_RATE } from "@/lib/voces";

/** El modelo trabaja a 16 kHz. Mandar 44.1 kHz es pagar 2.75x de payload por
 *  un audio que el usuario nunca escucha: el original se remezcla después. */
const SR_LIPSYNC = 16_000;

/** Tope de narración para intentar el lip-sync.
 *
 *  No es un límite técnico del modelo sino de la cuota: el cómputo escala con
 *  el audio (~2.4x su duración) y la cuenta gratuita da 5 minutos de GPU por
 *  día. Un minuto de narración ya se come la mitad. Más largo que esto sale
 *  con foto quieta, que no cuesta cuota y no falla. */
export const MAX_SEGUNDOS_LIPSYNC = 60;

export class SinLipSync extends Error {}

/** Devuelve el MP4 con la boca sincronizada, con el audio a 16 kHz adentro.
 *  Quien llama tiene que remezclar el WAV original (ver `remuxar`). */
export async function pedirLipSync(foto: Blob, wav: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await wav.arrayBuffer());
  const audio = parsearAudio(bytes, { sampleRate: SAMPLE_RATE, canales: 1, bits: 16 });

  const segundos = duracionSegundos(audio);
  if (segundos > MAX_SEGUNDOS_LIPSYNC)
    throw new SinLipSync(
      `La narración dura ${Math.round(segundos)} s. Para mover la boca tiene que ser de menos de ${MAX_SEGUNDOS_LIPSYNC}.`,
    );

  const [fotoChica, audioChico] = await Promise.all([
    reducir(foto),
    Promise.resolve(construirWav([remuestrear(audio, SR_LIPSYNC)])),
  ]);

  const cuerpo = new FormData();
  cuerpo.append("foto", fotoChica, "foto.jpg");
  cuerpo.append("audio", new Blob([audioChico as BlobPart], { type: "audio/wav" }), "audio.wav");

  const res = await fetch("/api/lipsync", { method: "POST", body: cuerpo });
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({ error: null }));
    throw new SinLipSync(error ?? "No se pudo mover la boca.");
  }
  return res.blob();
}
