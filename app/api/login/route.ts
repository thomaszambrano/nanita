import { COOKIE, igualConstante, protegido, tokenEsperado } from "@/lib/auth";
import { ipDe, pasaLimite } from "@/lib/ratelimit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!pasaLimite(`login:${ipDe(req)}`))
    return Response.json({ error: "Demasiados intentos. Esperá un minuto." }, { status: 429 });

  const datos = await req.formData().catch(() => null);
  const pass = String(datos?.get("password") ?? "");

  if (!protegido() || !igualConstante(pass, process.env.APP_PASSWORD ?? ""))
    return Response.json({ error: "La contraseña no es correcta." }, { status: 401 });

  const res = Response.json({ ok: true });
  res.headers.append(
    "Set-Cookie",
    `${COOKIE}=${await tokenEsperado()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${
      process.env.NODE_ENV === "production" ? "; Secure" : ""
    }`,
  );
  return res;
}
