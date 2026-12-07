import { ErrorNvidia, listarVoces } from "@/lib/nvidia";

export const runtime = "nodejs";

// Diagnostico: la lista del endpoint manda sobre lib/voces.ts.
export async function GET() {
  try {
    return Response.json(await listarVoces(), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const estado = e instanceof ErrorNvidia ? e.estado : 500;
    const error = e instanceof ErrorNvidia ? e.mensajeUsuario : "No se pudo consultar la lista de voces.";
    return Response.json({ error }, { status: estado });
  }
}
