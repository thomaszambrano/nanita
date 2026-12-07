export type FormatoPcm = { sampleRate: number; canales: number; bits: number };
export type AudioPcm = FormatoPcm & { pcm: Uint8Array };

const texto4 = (v: DataView, off: number) =>
  String.fromCharCode(v.getUint8(off), v.getUint8(off + 1), v.getUint8(off + 2), v.getUint8(off + 3));

/** Acepta WAV (RIFF) o PCM crudo. Riva/Magpie devuelve WAV con LINEAR_PCM, pero
 *  el header no esta garantizado por contrato: si no hay RIFF asumimos crudo. */
export function parsearAudio(bytes: Uint8Array, porDefecto: FormatoPcm): AudioPcm {
  const esRiff =
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.subarray(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.subarray(8, 12)) === "WAVE";

  if (!esRiff) return { ...porDefecto, pcm: bytes };

  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 12;
  let fmt: FormatoPcm | null = null;
  let pcm: Uint8Array | null = null;

  while (off + 8 <= bytes.length) {
    const id = texto4(v, off);
    const tam = v.getUint32(off + 4, true);
    const cuerpo = off + 8;

    if (id === "fmt ") {
      const formato = v.getUint16(cuerpo, true);
      if (formato !== 1 && formato !== 0xfffe)
        throw new Error(`WAV comprimido (formato ${formato}); se esperaba LINEAR_PCM`);
      fmt = {
        canales: v.getUint16(cuerpo + 2, true),
        sampleRate: v.getUint32(cuerpo + 4, true),
        bits: v.getUint16(cuerpo + 14, true),
      };
    } else if (id === "data") {
      const fin = tam === 0 || tam === 0xffffffff ? bytes.length : Math.min(cuerpo + tam, bytes.length);
      pcm = bytes.subarray(cuerpo, fin);
    }

    off = cuerpo + tam + (tam % 2);
  }

  if (!pcm) throw new Error("WAV sin chunk 'data'");
  return { ...(fmt ?? porDefecto), pcm };
}

/** Concatenar PCM lineal es pegar buffers: no se reencodifica nada. */
export function construirWav(partes: AudioPcm[]): Uint8Array {
  if (!partes.length) throw new Error("No hay audio para unir");

  const { sampleRate, canales, bits } = partes[0];
  for (const p of partes)
    if (p.sampleRate !== sampleRate || p.canales !== canales || p.bits !== bits)
      throw new Error("Los trozos de audio no comparten formato; no se pueden concatenar");

  const bytesPorMuestra = (bits / 8) * canales;
  const total = partes.reduce((n, p) => n + p.pcm.length - (p.pcm.length % bytesPorMuestra), 0);
  const out = new Uint8Array(44 + total);
  const v = new DataView(out.buffer);

  const escribir = (off: number, s: string) => [...s].forEach((c, i) => v.setUint8(off + i, c.charCodeAt(0)));
  escribir(0, "RIFF");
  v.setUint32(4, 36 + total, true);
  escribir(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, canales, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * bytesPorMuestra, true);
  v.setUint16(32, bytesPorMuestra, true);
  v.setUint16(34, bits, true);
  escribir(36, "data");
  v.setUint32(40, total, true);

  let off = 44;
  for (const p of partes) {
    const usable = p.pcm.length - (p.pcm.length % bytesPorMuestra);
    out.set(p.pcm.subarray(0, usable), off);
    off += usable;
  }
  return out;
}

export const duracionSegundos = ({ sampleRate, canales, bits, pcm }: AudioPcm) =>
  pcm.length / (sampleRate * canales * (bits / 8));

/** Remuestrea PCM de 16 bits con interpolación lineal.
 *
 *  Existe por el tope de 4.5 MB de payload de Vercel: un WAV de 44.1 kHz pesa
 *  88 KB/s, así que medio minuto de narración ya roza el límite. El modelo de
 *  lip-sync trabaja a 16 kHz igual, o sea 32 KB/s.
 *
 *  No lleva filtro anti-aliasing, y está bien: este audio solo se usa para
 *  calcular el movimiento de la boca. El audio que escucha el usuario es el
 *  original de 44.1 kHz, que se remezcla en el video devuelto (ver
 *  `remuxar` en lib/video.ts). Nadie oye este remuestreo. */
export function remuestrear(audio: AudioPcm, destino: number): AudioPcm {
  const { sampleRate, canales, bits, pcm } = audio;
  if (bits !== 16) throw new Error(`El remuestreo solo maneja 16 bits (vino ${bits})`);
  if (sampleRate === destino) return audio;

  // Int16Array exige byteOffset par; un subarray del WAV no lo garantiza.
  const alineado = pcm.byteOffset % 2 === 0 ? pcm : new Uint8Array(pcm);
  const entrada = new Int16Array(alineado.buffer, alineado.byteOffset, alineado.byteLength >> 1);
  const cuadros = Math.floor(entrada.length / canales);
  if (cuadros < 2) return { sampleRate: destino, canales, bits, pcm: new Uint8Array(0) };

  const salidaCuadros = Math.max(2, Math.round((cuadros * destino) / sampleRate));
  const salida = new Int16Array(salidaCuadros * canales);
  const paso = (cuadros - 1) / (salidaCuadros - 1);

  for (let i = 0; i < salidaCuadros; i++) {
    const pos = i * paso;
    const a = Math.floor(pos);
    const b = Math.min(cuadros - 1, a + 1);
    const t = pos - a;
    for (let c = 0; c < canales; c++)
      salida[i * canales + c] = Math.round(entrada[a * canales + c] * (1 - t) + entrada[b * canales + c] * t);
  }

  return { sampleRate: destino, canales, bits, pcm: new Uint8Array(salida.buffer) };
}
