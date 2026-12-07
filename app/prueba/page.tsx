import { notFound } from "next/navigation";
import PruebaCliente from "./cliente";

// Solo en desarrollo: comprueba que ffmpeg.wasm arma un MP4 en este navegador
// sin gastar cupo de la API de NVIDIA.
export default function Prueba() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PruebaCliente />;
}
