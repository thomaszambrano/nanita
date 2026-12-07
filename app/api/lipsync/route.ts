import { ErrorLipSync, sincronizarLabios } from "@/lib/lipsync";
import { ipDe, pasaLimite } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Vercel topa el payload en 4.5 MB. Con el audio a 16 kHz (32 KB/s) y la foto
 *  reducida, un minuto de narración entra en ~2 MB. Este margen es para cortar
 *  temprano y con un mensaje claro, no para apurar el límite. */
const MAX_FOTO = 2 * 1024 * 1024;
const MAX_AUDIO = 2 * 1024 * 1024;

const SIN_LIPSYNC = "No se pudo mover la boca. Te armamos el video con la foto quieta.";

export async function POST(req: Request) {
  if (!pasaLimite(ipDe(req)))
    return Response.json({ error: "Estás generando muy seguido. Esperá un minuto." }, { status: 429 });

  let datos: FormData;
  try {
    datos = await req.formData();
  } catch {
    return Response.json({ error: "No se entendió la petición." }, { status: 400 });
  }

  const foto = datos.get("foto");
  const audio = datos.get("audio");
  if (!(foto instanceof Blob) || !(audio instanceof Blob))
    return Response.json({ error: "Faltan la foto o el audio." }, { status: 400 });

  if (foto.size > MAX_FOTO || audio.size > MAX_AUDIO)
    return Response.json({ error: SIN_LIPSYNC }, { status: 413 });

  try {
    const mp4 = await sincronizarLabios(foto, audio);
    return new Response(mp4, {
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(mp4.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof ErrorLipSync) {
      // El detalle va al log del servidor; al usuario le llega el mensaje corto.
      console.error("lipsync", e.message);
      return Response.json({ error: e.mensajeUsuario }, { status: 503 });
    }
    console.error("lipsync", e);
    return Response.json({ error: SIN_LIPSYNC }, { status: 503 });
  }
}
