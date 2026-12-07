import { test } from "node:test";
import assert from "node:assert/strict";
import { trocearTexto, LIMITE_TROZO } from "../lib/texto.ts";

const PARRAFO = `Hola, abuela. Te mandamos este video desde la casa nueva, que ya quedó pintada.
Los niños preguntan por vos todos los días; el más chico dice que quiere aprender a hacer tu arroz.
¿Te acordás del árbol de mango del patio? Dio fruta otra vez, y esta vez sí alcanzó para todos.
Te queremos mucho y esperamos verte pronto, apenas pasen las lluvias y la carretera esté buena.`;

// Largo de verdad, para que el troceo tenga que actuar sea cual sea el límite.
const LARGO = `${PARRAFO}\n${PARRAFO}\n${PARRAFO}`;

const palabras = (t: string) => t.split(/\s+/).filter(Boolean);

test("texto corto queda en un solo trozo", () => {
  assert.deepEqual(trocearTexto("Hola, abuela."), ["Hola, abuela."]);
});

test("texto vacío o solo espacios no produce trozos", () => {
  assert.deepEqual(trocearTexto("   \n  "), []);
});

test("ningún trozo pasa el límite", () => {
  const trozos = trocearTexto(LARGO);
  assert.ok(trozos.length > 1, "el texto de prueba debería partirse");
  for (const t of trozos) assert.ok(t.length <= LIMITE_TROZO, `trozo de ${t.length}`);
});

test("no corta a media palabra ni pierde ninguna", () => {
  assert.deepEqual(palabras(trocearTexto(LARGO).join(" ")), palabras(LARGO));
});

test("una frase sola más larga que el límite se parte igual", () => {
  const frase = `${"Mi abuela cocina, canta, cose, siembra, cuida y aconseja, ".repeat(12)}y nunca se queja.`;
  const trozos = trocearTexto(frase);
  assert.ok(trozos.length > 1);
  for (const t of trozos) assert.ok(t.length <= LIMITE_TROZO, `trozo de ${t.length}`);
});

test("una palabra absurdamente larga no rompe el troceo", () => {
  const largo = 4 * LIMITE_TROZO + 7;
  const trozos = trocearTexto("a".repeat(largo));
  assert.equal(trozos.length, Math.ceil(largo / LIMITE_TROZO));
  for (const t of trozos) assert.ok(t.length <= LIMITE_TROZO);
});

test("empaqueta frases cortas para hacer menos llamadas", () => {
  const trozos = trocearTexto("Uno. Dos. Tres. Cuatro. Cinco. Seis.");
  assert.equal(trozos.length, 1);
});
