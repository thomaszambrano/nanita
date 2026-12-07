const LADO_MAX = 1280;

const par = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

/** Normaliza a JPEG con lados pares y tamaño acotado: yuv420p exige dimensiones
 *  pares y ffmpeg.wasm en un celular no aguanta una foto de 48 MP. */
export async function prepararImagen(archivo: File): Promise<{ blob: Blob; ancho: number; alto: number; url: string }> {
  const bitmap = await leerBitmap(archivo);
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const ancho = par(bitmap.width * escala);
  const alto = par(bitmap.height * escala);

  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Este navegador no puede procesar la imagen.");
  ctx.drawImage(bitmap, 0, 0, ancho, alto);
  if ("close" in bitmap) bitmap.close();

  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new Error("No se pudo preparar la imagen.");
  return { blob, ancho, alto, url: URL.createObjectURL(blob) };
}

async function leerBitmap(archivo: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(archivo);
    } catch {
      /* HEIC y algunos formatos solo los decodifica <img>. */
    }
  }
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error("No pudimos leer esa imagen. Probá con una foto JPG o PNG.");
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}
