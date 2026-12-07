export const COOKIE = "nanita_ok";
const SAL = "nanita/v1";

export const protegido = () => Boolean(process.env.APP_PASSWORD);

/** Token derivado de la contraseña: la cookie no lleva la contraseña en claro y
 *  se valida sin estado (no hay base de datos). */
export async function tokenEsperado(): Promise<string> {
  const pass = process.env.APP_PASSWORD ?? "";
  const datos = new TextEncoder().encode(`${SAL}:${pass}`);
  const hash = await crypto.subtle.digest("SHA-256", datos);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function igualConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}
