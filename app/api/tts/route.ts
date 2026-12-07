import { ErrorNvidia, sintetizar } from "@/lib/nvidia";
import { duracionSegundos } from "@/lib/wav";
import { resolverVoz } from "@/lib/voces";
import { ipDe, pasaLimite } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_CARACTERES = 2000;

export async function POST(req: Request) {
  if (!pasaLimite(ipDe(req)))
    return Response.json({ error: "Estás generando muy seguido. Esperá un minuto." }, { status: 429 });

  let cuerpo: { texto?: unknown; voz?: unknown; emocion?: unknown };
  try {
    cuerpo = await req.json();
  } catch {
    return Response.json({ error: "No se entendió la petición." }, { status: 400 });
  }

  const texto = typeof cuerpo.texto === "string" ? cuerpo.texto.trim() : "";
  if (!texto) return Response.json({ error: "Escribí un texto para narrar." }, { status: 400 });
  if (texto.length > MAX_CARACTERES)
    return Response.json(
      { error: `El texto es muy largo. Máximo ${MAX_CARACTERES} caracteres (tiene ${texto.length}).` },
      { status: 400 },
    );

  const voz = resolverVoz(
    typeof cuerpo.voz === "string" ? cuerpo.voz : undefined,
    typeof cuerpo.emocion === "string" ? cuerpo.emocion : undefined,
  );

  try {
    const { wav, trozos, formato } = await sintetizar(texto, voz);
    return new Response(wav as unknown as BodyInit, {
      headers: {
        "Content-Type": "audio/wav",
        "Content-Length": String(wav.byteLength),
        "Cache-Control": "no-store",
        "X-Trozos": String(trozos),
        "X-Duracion": duracionSegundos(formato).toFixed(2),
      },
    });
  } catch (e) {
    if (e instanceof ErrorNvidia) {
      console.error("tts", e.estado, e.message);
      // 500 es configuración nuestra; un 5xx de NVIDIA se reporta como 502.
      const estado = e.estado === 500 ? 500 : e.estado > 500 ? 502 : e.estado;
      return Response.json({ error: e.mensajeUsuario }, { status: estado });
    }
    console.error("tts", e);
    return Response.json({ error: "Algo falló al generar la voz." }, { status: 500 });
  }
}
