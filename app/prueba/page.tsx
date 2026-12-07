import { notFound } from "next/navigation";
import { protegido } from "@/lib/auth";
import PruebaCliente from "./cliente";

// Comprueba que ffmpeg.wasm arma un MP4 en este navegador sin gastar cupo de la
// API de NVIDIA. Es la herramienta para diagnosticar el celular de la familia,
// así que en producción existe, pero solo detrás de la contraseña: el
// middleware ya la tapa, y esto es el segundo cerrojo por si queda sin definir.
export const dynamic = "force-dynamic";

export default function Prueba() {
  if (process.env.NODE_ENV === "production" && !protegido()) notFound();
  return <PruebaCliente />;
}
