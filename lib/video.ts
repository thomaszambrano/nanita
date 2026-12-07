import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

const BASE = "/ffmpeg";
const FPS_FIJO = 15;
const FPS_ZOOM = 24;

let instancia: FFmpeg | null = null;

async function cargar(onLog?: (l: string) => void): Promise<FFmpeg> {
  if (instancia) return instancia;
  if (typeof SharedArrayBuffer === "undefined")
    throw new Error("Este navegador no puede armar el video. Probá con Chrome o Safari actualizado.");

  const ff = new FFmpeg();
  if (onLog) ff.on("log", ({ message }) => onLog(message));
  // URLs absolutas a archivos servidos crudos desde /public (ver
  // scripts/copiar-ffmpeg.mjs): el worker los resuelve con import() nativo.
  const url = (f: string) => new URL(`${BASE}/${f}`, location.href).href;
  await ff.load({
    coreURL: url("ffmpeg-core.js"),
    wasmURL: url("ffmpeg-core.wasm"),
    classWorkerURL: url("worker.js"),
  });
  instancia = ff;
  return ff;
}

export type OpcionesVideo = {
  imagen: Blob;
  audio: Blob;
  ancho: number;
  alto: number;
  zoom?: boolean;
  onProgreso?: (fraccion: number) => void;
};

export async function armarVideo({
  imagen,
  audio,
  ancho,
  alto,
  zoom = false,
  onProgreso,
}: OpcionesVideo): Promise<Blob> {
  const ff = await cargar();
  const progreso = ({ progress }: { progress: number }) =>
    onProgreso?.(Math.min(0.99, Math.max(0, progress)));
  ff.on("progress", progreso);

  const fps = zoom ? FPS_ZOOM : FPS_FIJO;
  const entradaImg = "entrada.jpg";
  const entradaAudio = "entrada.wav";
  const salida = "nanita.mp4";

  try {
    await ff.writeFile(entradaImg, await fetchFile(imagen));
    await ff.writeFile(entradaAudio, await fetchFile(audio));

    const video = zoom
      ? [
          "-filter_complex",
          `zoompan=z='min(zoom+0.0004,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${ancho}x${alto}:fps=${fps}`,
        ]
      : ["-tune", "stillimage"];

    const codigo = await ff.exec([
      "-loop", "1",
      "-framerate", String(fps),
      "-i", entradaImg,
      "-i", entradaAudio,
      ...video,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-r", String(fps),
      "-c:a", "aac",
      "-b:a", "128k",
      "-ar", "44100",
      "-shortest",
      "-movflags", "+faststart",
      salida,
    ]);
    if (codigo !== 0) throw new Error(`ffmpeg terminó con código ${codigo}`);

    const datos = await ff.readFile(salida);
    onProgreso?.(1);
    return new Blob([datos as Uint8Array<ArrayBuffer>], { type: "video/mp4" });
  } finally {
    ff.off("progress", progreso);
    for (const f of [entradaImg, entradaAudio, salida]) await ff.deleteFile(f).catch(() => {});
  }
}

export const precargarFfmpeg = () => cargar().catch(() => {});
