/** Cliente del Space de lip-sync en Hugging Face ZeroGPU.
 *
 *  Traducción directa de `pruebas/lipsync/probar.py`, que es donde se midió
 *  todo esto contra el servicio real. El protocolo de Gradio son tres pasos:
 *    1. POST multipart a /upload            -> rutas en el servidor
 *    2. POST a /call/<endpoint>             -> { event_id }
 *    3. GET  a /call/<endpoint>/<event_id>  -> SSE hasta `complete` o `error`
 *
 *  Nunca se llama desde el navegador: HF_TOKEN vive solo acá. */

const HOST = process.env.HF_SPACE?.trim() || "multimodalart-moda-fast-talking-head";
const ENDPOINT = process.env.HF_ENDPOINT?.trim() || "generate_motion";
const BASE = `https://${HOST}.hf.space/gradio_api`;

/** Tope de espera. Medido: 12 s para 5 s de audio con foto chica, 21 s con una
 *  de 3511 px. Un minuto de narración puede acercarse al minuto y medio. */
const ESPERA_MS = 150_000;

export class ErrorLipSync extends Error {
  constructor(
    readonly mensajeUsuario: string,
    detalle: string,
  ) {
    super(detalle);
    this.name = "ErrorLipSync";
  }
}

/** Dos motivos distintos, dos mensajes distintos. Decirle "por hoy no se puede"
 *  a alguien cuyo problema es que falta configurar algo lo manda a esperar al
 *  día siguiente por nada: la falla no se arregla sola. */
const SIN_CUPO =
  "Por hoy no se pueden hacer más videos con la boca en movimiento. Te armamos el video igual, con la foto quieta.";
const NO_SE_PUDO = "No se pudo mover la boca esta vez. Te armamos el video igual, con la foto quieta.";

/** ZeroGPU avisa del cupo en el texto del error, cuando avisa algo. */
const esFaltaDeCupo = (texto: string) => /quota|exceeded|gpu task aborted|rate.?limit/i.test(texto);

const cabeceras = () => {
  const token = process.env.HF_TOKEN?.trim();
  return {
    "User-Agent": "nanita/1.0",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

type Archivo = { path: string; url: string; orig_name: string; meta: { _type: "gradio.FileData" } };

const referencia = (ruta: string, nombre: string): Archivo => ({
  path: ruta,
  url: `https://${HOST}.hf.space/gradio_api/file=${ruta}`,
  orig_name: nombre,
  meta: { _type: "gradio.FileData" },
});

async function subir(foto: Blob, audio: Blob, señal: AbortSignal): Promise<[string, string]> {
  const cuerpo = new FormData();
  cuerpo.append("files", foto, "foto.jpg");
  cuerpo.append("files", audio, "audio.wav");

  const res = await fetch(`${BASE}/upload`, { method: "POST", body: cuerpo, headers: cabeceras(), signal: señal });
  if (!res.ok)
    throw new ErrorLipSync(res.status === 429 ? SIN_CUPO : NO_SE_PUDO, `upload devolvió ${res.status}`);

  const rutas = (await res.json()) as unknown;
  if (!Array.isArray(rutas) || rutas.length < 2 || typeof rutas[0] !== "string" || typeof rutas[1] !== "string")
    throw new ErrorLipSync(NO_SE_PUDO, `upload devolvió algo inesperado: ${JSON.stringify(rutas).slice(0, 200)}`);

  return [rutas[0], rutas[1]];
}

async function encolar(rutaFoto: string, rutaAudio: string, señal: AbortSignal): Promise<string> {
  const res = await fetch(`${BASE}/call/${ENDPOINT}`, {
    method: "POST",
    headers: { ...cabeceras(), "Content-Type": "application/json" },
    body: JSON.stringify({
      data: [referencia(rutaFoto, "foto.jpg"), referencia(rutaAudio, "audio.wav"), "None", 1.2],
    }),
    signal: señal,
  });
  if (!res.ok)
    throw new ErrorLipSync(res.status === 429 ? SIN_CUPO : NO_SE_PUDO, `call devolvió ${res.status}`);

  const { event_id: id } = (await res.json()) as { event_id?: unknown };
  if (typeof id !== "string") throw new ErrorLipSync(NO_SE_PUDO, "call no devolvió event_id");
  return id;
}

/** Lee el SSE hasta `complete` o `error`. Agotada la cuota, Gradio suele mandar
 *  `event: error` con `data: null` y ninguna explicación. Cuando no hay texto
 *  que leer se asume cupo, que es la causa más común acá; el detalle real queda
 *  en el log del servidor. */
async function esperar(id: string, señal: AbortSignal): Promise<unknown> {
  const res = await fetch(`${BASE}/call/${ENDPOINT}/${id}`, { headers: cabeceras(), signal: señal });
  if (!res.ok || !res.body)
    throw new ErrorLipSync(res.status === 429 ? SIN_CUPO : NO_SE_PUDO, `SSE devolvió ${res.status}`);

  const lector = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = "";
  let evento = "";

  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      resto += value;

      const lineas = resto.split("\n");
      resto = lineas.pop() ?? "";

      for (const linea of lineas) {
        if (linea.startsWith("event:")) evento = linea.slice(6).trim();
        else if (linea.startsWith("data:")) {
          const crudo = linea.slice(5).trim();
          if (evento === "complete") return JSON.parse(crudo);
          if (evento === "error") {
            const vacio = crudo === "null" || crudo === "";
            throw new ErrorLipSync(
              vacio || esFaltaDeCupo(crudo) ? SIN_CUPO : NO_SE_PUDO,
              `el Space falló: ${crudo}`,
            );
          }
        }
      }
    }
  } finally {
    await lector.cancel().catch(() => {});
  }

  throw new ErrorLipSync(NO_SE_PUDO, "el SSE terminó sin resultado");
}

/** El resultado viene anidado y la forma cambia según el Space. */
function buscarVideo(x: unknown): { path?: string; url?: string } | null {
  if (Array.isArray(x)) {
    for (const v of x) {
      const r = buscarVideo(v);
      if (r) return r;
    }
    return null;
  }
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    if (o.video && typeof o.video === "object") return buscarVideo(o.video);
    if (typeof o.path === "string" || typeof o.url === "string") return o as { path?: string; url?: string };
    for (const v of Object.values(o)) {
      const r = buscarVideo(v);
      if (r) return r;
    }
  }
  return null;
}

/** Foto + audio -> MP4 con la boca sincronizada. El audio que devuelve es el
 *  que se mandó (16 kHz); quien llama remezcla el original. */
export async function sincronizarLabios(foto: Blob, audio: Blob): Promise<ArrayBuffer> {
  if (!process.env.HF_TOKEN?.trim())
    throw new ErrorLipSync(NO_SE_PUDO, "falta HF_TOKEN en el entorno: el lip-sync está apagado, no sin cupo");

  const corte = AbortSignal.timeout(ESPERA_MS);

  const [rutaFoto, rutaAudio] = await subir(foto, audio, corte);
  const id = await encolar(rutaFoto, rutaAudio, corte);
  const resultado = await esperar(id, corte);

  const v = buscarVideo(resultado);
  if (!v) throw new ErrorLipSync(SIN_CUPO, `no hay video en: ${JSON.stringify(resultado).slice(0, 300)}`);

  const url = v.url || `https://${HOST}.hf.space/gradio_api/file=${v.path}`;
  const res = await fetch(url, { headers: cabeceras(), signal: corte });
  if (!res.ok) throw new ErrorLipSync(NO_SE_PUDO, `la descarga devolvió ${res.status}`);

  return res.arrayBuffer();
}
