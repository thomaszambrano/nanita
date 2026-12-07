export const IDIOMA = "es-US";
export const SAMPLE_RATE = 44100;

export type Emocion = "Neutral" | "Calm" | "Sad" | "Angry" | "Happy" | "Fearful";

export type Voz = { id: string; nombre: string; emociones: Emocion[] };

// Nombres segun docs/api-nvidia.md. La lista real manda: /api/voces la consulta.
export const VOCES: Voz[] = [
  {
    id: "Magpie-Multilingual.ES-US.Isabela",
    nombre: "Isabela",
    emociones: ["Neutral", "Calm", "Sad", "Angry", "Happy"],
  },
  {
    id: "Magpie-Multilingual.ES-US.Aria",
    nombre: "Aria",
    emociones: ["Neutral", "Calm", "Sad", "Angry", "Happy", "Fearful"],
  },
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
  Fearful: "Temerosa",
};

/** Devuelve el id completo que espera la API, con el sufijo de estilo si aplica. */
export function resolverVoz(vozId?: string, emocion?: string): string {
  const voz = VOCES.find((v) => v.id === vozId) ?? VOCES[0];
  const emo = voz.emociones.find((e) => e === emocion);
  return emo && emo !== "Neutral" ? `${voz.id}.${emo}` : voz.id;
}
