import { ImageResponse } from "next/og";
import { marca } from "@/lib/marca";

// PNG generado en el build: no hace falta meter binarios en el repo ni una
// herramienta de imágenes. A 16 px solo se lee una letra, así que es una letra.
export const size = { width: 192, height: 192 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(marca(size.width), size);
}
