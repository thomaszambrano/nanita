import { ImageResponse } from "next/og";
import { marca } from "@/lib/marca";

// iOS no acepta transparencia y recorta las esquinas él mismo.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(marca(size.width), size);
}
