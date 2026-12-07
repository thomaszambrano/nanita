// Medido el 2026-12-07: el tope real no son caracteres sino el tamaño de la
// respuesta (gRPC corta en 4 MiB). A 44.1 kHz / 16 bits mono eso son ~800
// caracteres. 500 deja margen y da ~30 s de audio, que es lo que la ficha del
// modelo declara como máximo por llamada.
export const LIMITE_TROZO = 500;

const FIN_DE_FRASE = /([.!?…]+["'”’)\]]*\s+|\n+)/;

const normalizar = (t: string) =>
  t.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/** Parte en unidades que nunca exceden el limite, cortando por puntuacion y, en
 *  el peor caso, por espacios. Nunca a media palabra. */
const partirDuro = (frase: string, limite: number): string[] => {
  if (frase.length <= limite) return [frase];

  for (const sep of [/(?<=[;:])\s+/, /(?<=,)\s+/, /\s+(?=(?:y|o|pero|porque|que|aunque)\s)/i]) {
    const partes = frase.split(sep).map((p) => p.trim()).filter(Boolean);
    if (partes.length > 1 && partes.every((p) => p.length <= limite)) return partes;
    if (partes.length > 1) return partes.flatMap((p) => partirDuro(p, limite));
  }

  const out: string[] = [];
  let actual = "";
  for (const palabra of frase.split(" ")) {
    const cand = actual ? `${actual} ${palabra}` : palabra;
    if (cand.length <= limite) actual = cand;
    else {
      if (actual) out.push(actual);
      // Palabra sola mas larga que el limite (URL, pegote): se parte por fuerza.
      if (palabra.length > limite) {
        for (let i = 0; i < palabra.length; i += limite) out.push(palabra.slice(i, i + limite));
        actual = "";
      } else actual = palabra;
    }
  }
  if (actual) out.push(actual);
  return out;
};

export function trocearTexto(texto: string, limite = LIMITE_TROZO): string[] {
  const limpio = normalizar(texto);
  if (!limpio) return [];
  if (limpio.length <= limite) return [limpio];

  const frases = limpio
    .split(FIN_DE_FRASE)
    .reduce<string[]>((acc, parte, i) => {
      if (i % 2 === 0) acc.push(parte);
      else acc[acc.length - 1] += parte;
      return acc;
    }, [])
    .map((f) => f.trim())
    .filter(Boolean)
    .flatMap((f) => partirDuro(f, limite));

  // Empaquetado codicioso: menos llamadas = menos riesgo de rate limit.
  const trozos: string[] = [];
  for (const frase of frases) {
    const ultimo = trozos[trozos.length - 1];
    if (ultimo && `${ultimo} ${frase}`.length <= limite) trozos[trozos.length - 1] = `${ultimo} ${frase}`;
    else trozos.push(frase);
  }
  return trozos;
}
