export const IDIOMA = "es-US";
export const SAMPLE_RATE = 44100;

export type Emocion = "Neutral" | "Calm" | "Sad" | "Angry" | "Happy";

export type Voz = { id: string; nombre: string; emociones: Emocion[] };

// Verificado contra /v1/audio/list_voices el 2026-12-07. Solo Isabela tiene
// estilos entre las voces femeninas; el resto se pide sin sufijo.
export const VOCES: Voz[] = [
  {
    id: "Magpie-Multilingual.ES-US.Isabela",
    nombre: "Isabela",
    emociones: ["Neutral", "Calm", "Sad", "Angry", "Happy"],
  },
  { id: "Magpie-Multilingual.ES-US.Aria", nombre: "Aria", emociones: [] },
  { id: "Magpie-Multilingual.ES-US.Mia", nombre: "Mía", emociones: [] },
  { id: "Magpie-Multilingual.ES-US.Sofia", nombre: "Sofía", emociones: [] },
  { id: "Magpie-Multilingual.ES-US.Louise", nombre: "Louise", emociones: [] },
];

export const VOZ_DEFECTO = VOCES[0].id;

export const ETIQUETA_EMOCION: Record<Emocion, string> = {
  Neutral: "Normal",
  Calm: "Tranquila",
  Happy: "Alegre",
  Sad: "Triste",
  Angry: "Enojada",
};

/** Devuelve el id completo que espera la API, con el sufijo de estilo si aplica. */
export function resolverVoz(vozId?: string, emocion?: string): string {
  const voz = VOCES.find((v) => v.id === vozId) ?? VOCES[0];
  const emo = voz.emociones.find((e) => e === emocion);
  return emo && emo !== "Neutral" ? `${voz.id}.${emo}` : voz.id;
}
