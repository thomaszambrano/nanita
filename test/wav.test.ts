import { test } from "node:test";
import assert from "node:assert/strict";
import { construirWav, parsearAudio, duracionSegundos } from "../lib/wav.ts";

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
