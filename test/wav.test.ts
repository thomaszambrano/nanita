import { test } from "node:test";
import assert from "node:assert/strict";
import { construirWav, parsearAudio, duracionSegundos, remuestrear } from "../lib/wav.ts";

const FORMATO = { sampleRate: 44100, canales: 1, bits: 16 };

const wavDePrueba = (muestras: number, valor = 1000) => {
  const pcm = new Uint8Array(muestras * 2);
  const v = new DataView(pcm.buffer);
  for (let i = 0; i < muestras; i++) v.setInt16(i * 2, valor, true);
  return construirWav([{ ...FORMATO, pcm }]);
};

test("lo que construimos se vuelve a parsear igual", () => {
  const wav = wavDePrueba(100);
  const leido = parsearAudio(wav, FORMATO);
  assert.equal(leido.sampleRate, 44100);
  assert.equal(leido.canales, 1);
  assert.equal(leido.bits, 16);
  assert.equal(leido.pcm.length, 200);
});

test("concatenar dos WAV suma las muestras y deja un solo header", () => {
  const a = parsearAudio(wavDePrueba(100), FORMATO);
  const b = parsearAudio(wavDePrueba(50), FORMATO);
  const unido = construirWav([a, b]);
  assert.equal(unido.length, 44 + 300);
  assert.equal(parsearAudio(unido, FORMATO).pcm.length, 300);
  // Un solo "RIFF" en todo el archivo.
  assert.equal(Buffer.from(unido).toString("latin1").split("RIFF").length - 1, 1);
});

test("PCM crudo sin header se acepta con el formato por defecto", () => {
  const crudo = new Uint8Array(400);
  const leido = parsearAudio(crudo, FORMATO);
  assert.equal(leido.pcm.length, 400);
  assert.equal(leido.sampleRate, 44100);
});

test("rechaza formatos comprimidos", () => {
  const wav = wavDePrueba(10);
  new DataView(wav.buffer).setUint16(20, 3, true); // float en vez de PCM
  assert.throws(() => parsearAudio(wav, FORMATO), /comprimido/);
});

test("se niega a unir trozos con formatos distintos", () => {
  const a = parsearAudio(wavDePrueba(10), FORMATO);
  assert.throws(() => construirWav([a, { ...a, sampleRate: 22050 }]), /formato/);
});

test("tolera un chunk extra antes de data", () => {
  const base = wavDePrueba(20);
  const extra = Buffer.alloc(8 + 6);
  extra.write("LIST", 0, "latin1");
  extra.writeUInt32LE(6, 4);
  const conExtra = Buffer.concat([
    Buffer.from(base.subarray(0, 36)),
    extra,
    Buffer.from(base.subarray(36)),
  ]);
  conExtra.writeUInt32LE(conExtra.length - 8, 4);
  assert.equal(parsearAudio(new Uint8Array(conExtra), FORMATO).pcm.length, 40);
});

test("la duración sale del tamaño del PCM", () => {
  const leido = parsearAudio(wavDePrueba(44100), FORMATO);
  assert.equal(duracionSegundos(leido), 1);
});

// --- remuestreo: lo que hace viable mandar el audio al lip-sync ---

const pcmDe = (valores: number[]) => {
  const pcm = new Uint8Array(valores.length * 2);
  const v = new DataView(pcm.buffer);
  valores.forEach((x, i) => v.setInt16(i * 2, x, true));
  return { ...FORMATO, pcm };
};

const leer = ({ pcm }: { pcm: Uint8Array }) => {
  const v = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  return Array.from({ length: pcm.byteLength / 2 }, (_, i) => v.getInt16(i * 2, true));
};

test("remuestrear deja la duración igual", () => {
  const original = parsearAudio(wavDePrueba(44100), FORMATO);
  const chico = remuestrear(original, 16000);
  assert.equal(chico.sampleRate, 16000);
  // Un cuadro de más o de menos por el redondeo, no más que eso.
  assert.ok(Math.abs(duracionSegundos(chico) - 1) < 0.001);
});

test("remuestrear a 16 kHz achica el payload 2.75x", () => {
  const original = parsearAudio(wavDePrueba(44100 * 30), FORMATO);
  const chico = remuestrear(original, 16000);
  assert.ok(original.pcm.length > 2_600_000, "30 s a 44.1 kHz pasan de 2.6 MB");
  assert.ok(chico.pcm.length < 1_000_000, "a 16 kHz bajan de 1 MB");
});

test("remuestrear interpola, no repite ni corta a lo bruto", () => {
  // Rampa 0..10 a 10 Hz, bajada a 5 Hz: los valores intermedios tienen que
  // caer entre sus vecinos, no copiar el anterior.
  const rampa = pcmDe([0, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
  const chico = leer(remuestrear({ ...rampa, sampleRate: 10 }, 5));
  assert.equal(chico[0], 0, "arranca donde arrancaba");
  assert.equal(chico.at(-1), 1000, "termina donde terminaba");
  for (let i = 1; i < chico.length; i++) assert.ok(chico[i] > chico[i - 1], "la rampa sigue subiendo");
});

test("remuestrear a la misma frecuencia no toca nada", () => {
  const original = parsearAudio(wavDePrueba(1000), FORMATO);
  assert.equal(remuestrear(original, 44100), original);
});

test("remuestrear rechaza lo que no sea 16 bits", () => {
  assert.throws(() => remuestrear({ ...pcmDe([1, 2]), bits: 8 }, 16000), /16 bits/);
});

test("remuestrear sobrevive a un PCM desalineado", () => {
  // Un subarray del WAV puede arrancar en byteOffset impar; Int16Array no lo
  // tolera. Si esto tira RangeError, el lip-sync se cae en producción.
  const crudo = new Uint8Array(23);
  new DataView(crudo.buffer).setInt16(1, 500, true);
  const desalineado = crudo.subarray(1, 21);
  assert.equal(desalineado.byteOffset % 2, 1);
  assert.doesNotThrow(() => remuestrear({ ...FORMATO, pcm: desalineado }, 16000));
});
