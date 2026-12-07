import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, igualConstante, protegido, tokenEsperado } from "@/lib/auth";

export const config = {
  // El ícono y el manifest quedan fuera: los pide la pantalla de login, antes
  // de que exista la cookie.
  matcher: ["/((?!entrar|api/login|_next|ffmpeg|icon|apple-icon|favicon.ico|manifest.webmanifest).*)"],
};

export async function middleware(req: NextRequest) {
  if (!protegido()) return NextResponse.next();

  const cookie = req.cookies.get(COOKIE)?.value ?? "";
  if (cookie && igualConstante(cookie, await tokenEsperado())) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api"))
    return NextResponse.json({ error: "Sesión vencida. Volvé a entrar." }, { status: 401 });

  const url = req.nextUrl.clone();
  url.pathname = "/entrar";
  url.search = "";
  return NextResponse.redirect(url);
}
