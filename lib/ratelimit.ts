// Mejor esfuerzo: vive en memoria de la instancia serverless, así que no es una
// garantía global. Alcanza para que un link filtrado no queme el cupo gratuito.
const VENTANA_MS = 60_000;
const MAX_POR_VENTANA = 8;

const visitas = new Map<string, number[]>();

export function pasaLimite(ip: string): boolean {
  const ahora = Date.now();
  const previas = (visitas.get(ip) ?? []).filter((t) => ahora - t < VENTANA_MS);
  if (previas.length >= MAX_POR_VENTANA) {
    visitas.set(ip, previas);
    return false;
  }
  previas.push(ahora);
  visitas.set(ip, previas);
  if (visitas.size > 500) for (const [k, v] of visitas) if (!v.some((t) => ahora - t < VENTANA_MS)) visitas.delete(k);
  return true;
}

export const ipDe = (req: Request) =>
  req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
