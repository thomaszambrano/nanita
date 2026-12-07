"use client";

import { useState } from "react";
import { construirWav } from "@/lib/wav";

const SAMPLE_RATE = 44100;
const SEGUNDOS = 3;
const ANCHO = 640;
const ALTO = 640;

function tonoWav(): Blob {
  const muestras = SAMPLE_RATE * SEGUNDOS;
  const pcm = new Uint8Array(muestras * 2);
  const v = new DataView(pcm.buffer);
  for (let i = 0; i < muestras; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.min(1, t * 4, (SEGUNDOS - t) * 4);
    v.setInt16(i * 2, Math.round(Math.sin(2 * Math.PI * 220 * t) * 9000 * env), true);
  }
  return new Blob([construirWav([{ sampleRate: SAMPLE_RATE, canales: 1, bits: 16, pcm }]) as BlobPart], {
    type: "audio/wav",
  });
}

async function imagenPrueba(): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = ANCHO;
  canvas.height = ALTO;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, ANCHO, ALTO);
  grad.addColorStop(0, "#b4532a");
  grad.addColorStop(1, "#f7f3ee");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.fillStyle = "#fff";
  ctx.font = "bold 56px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("prueba", ANCHO / 2, ALTO / 2);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.9));
  if (!blob) throw new Error("canvas.toBlob devolvió null");
  return blob;
}

export default function PruebaCliente() {
  const [registro, setRegistro] = useState<string[]>([]);
  const [video, setVideo] = useState<string | null>(null);
  const [corriendo, setCorriendo] = useState(false);
  const anotar = (l: string) => setRegistro((r) => [...r, l]);

  async function correr(zoom = false) {
    setCorriendo(true);
    setRegistro([]);
    setVideo(null);
    try {
      anotar(`SharedArrayBuffer: ${typeof SharedArrayBuffer !== "undefined" ? "sí" : "NO"}`);
      anotar(`crossOriginIsolated: ${String(window.crossOriginIsolated)}`);
      const audio = tonoWav();
      anotar(`audio de prueba: ${audio.size} bytes`);
      const imagen = await imagenPrueba();
      anotar(`imagen de prueba: ${imagen.size} bytes`);
      const t0 = performance.now();
      const { armarVideo } = await import("@/lib/video");
      anotar(`modo: ${zoom ? "zoom suave" : "foto quieta"}`);
      const mp4 = await armarVideo({
        imagen,
        audio,
        ancho: ANCHO,
        alto: ALTO,
        zoom,
        onProgreso: (p) => anotar(`progreso ${Math.round(p * 100)}%`),
      });
      anotar(`MP4: ${mp4.size} bytes en ${Math.round(performance.now() - t0)} ms`);
      setVideo(URL.createObjectURL(mp4));
      anotar("RESULTADO: OK");
    } catch (e) {
      anotar(`RESULTADO: FALLO — ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setCorriendo(false);
    }
  }

  return (
    <main className="envoltura">
      <h1 className="titulo">Prueba de ffmpeg.wasm</h1>
      <p className="bajada">Arma un MP4 de 3 s sin tocar la API de NVIDIA.</p>
      <div className="botonera">
        <button className="boton" onClick={() => correr(false)} disabled={corriendo}>
          {corriendo ? "Corriendo…" : "Foto quieta"}
        </button>
        <button className="boton secundario" onClick={() => correr(true)} disabled={corriendo}>
          Con zoom suave
        </button>
      </div>
      <pre className="aviso estado" style={{ whiteSpace: "pre-wrap", fontSize: "0.85rem" }}>
        {registro.join("\n") || "sin ejecutar"}
      </pre>
      {video && <video controls playsInline src={video} />}
    </main>
  );
}
