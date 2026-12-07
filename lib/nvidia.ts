import { parsearAudio, construirWav, duracionSegundos, type AudioPcm } from "./wav";
import { trocearTexto, LIMITE_TROZO } from "./texto";
import { IDIOMA, SAMPLE_RATE } from "./voces";

const PAUSA_ENTRE_LLAMADAS_MS = 120;
const INTENTOS = 3;

export class ErrorNvidia extends Error {
  constructor(
    readonly estado: number,
    readonly mensajeUsuario: string,
    detalle?: string,
  ) {
    super(detalle ?? mensajeUsuario);
  }
}

function config() {
  const key = process.env.NVIDIA_API_KEY;
  const url = process.env.NVIDIA_TTS_URL;
  if (!key) throw new ErrorNvidia(500, "El servicio no está configurado. Falta la llave de NVIDIA.");
  if (!url) throw new ErrorNvidia(500, "El servicio no está configurado. Falta la URL del modelo de voz.");
  return { key, url: url.replace(/\/+$/, "") };
}

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mensajeSegunEstado(estado: number): string {
  if (estado === 401 || estado === 403) return "La llave de NVIDIA no es válida o ya no tiene permiso.";
  if (estado === 429) return "Hay demasiadas peticiones ahora mismo. Esperá un minuto y volvé a intentar.";
  if (estado === 400 || estado === 422) return "El texto o la voz no fueron aceptados por el servicio de voz.";
  if (estado >= 500) return "El servicio de voz de NVIDIA está fallando. Volvé a intentar en un rato.";
  return "No se pudo generar la voz.";
}

async function sintetizarTrozo(trozo: string, voz: string): Promise<AudioPcm> {
  const { key, url } = config();

  for (let intento = 1; intento <= INTENTOS; intento++) {
    const form = new FormData();
    form.append("text", trozo);
    form.append("language", IDIOMA);
    form.append("voice", voz);
    form.append("encoding", "LINEAR_PCM");
    form.append("sample_rate_hz", String(SAMPLE_RATE));

    let res: Response;
    try {
      res = await fetch(`${url}/v1/audio/synthesize`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, Accept: "audio/wav" },
        body: form,
        cache: "no-store",
      });
    } catch (e) {
      if (intento === INTENTOS)
        throw new ErrorNvidia(502, "No se pudo contactar el servicio de voz.", String(e));
      await esperar(500 * intento);
      continue;
    }

    if (res.ok) {
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (!bytes.length) throw new ErrorNvidia(502, "El servicio de voz devolvió audio vacío.");
      return parsearAudio(bytes, { sampleRate: SAMPLE_RATE, canales: 1, bits: 16 });
    }

    const detalle = (await res.text().catch(() => "")).slice(0, 400);
    const reintentable = res.status === 429 || res.status >= 500;
    if (!reintentable || intento === INTENTOS)
      throw new ErrorNvidia(res.status, mensajeSegunEstado(res.status), detalle);

    const espera = Number(res.headers.get("retry-after")) * 1000 || 1000 * intento;
    await esperar(espera);
  }

  throw new ErrorNvidia(502, "No se pudo generar la voz.");
}

export type ResultadoTts = { wav: Uint8Array; trozos: number; duracion: number };

export async function sintetizar(texto: string, voz: string): Promise<ResultadoTts> {
  const trozos = trocearTexto(texto, LIMITE_TROZO);
  if (!trozos.length) throw new ErrorNvidia(400, "Escribí un texto para narrar.");

  const partes: AudioPcm[] = [];
  for (const [i, trozo] of trozos.entries()) {
    if (i > 0) await esperar(PAUSA_ENTRE_LLAMADAS_MS);
    partes.push(await sintetizarTrozo(trozo, voz));
  }

  const wav = construirWav(partes);
  // Duración del total, no del primer trozo.
  const duracion = partes.reduce((n, p) => n + duracionSegundos(p), 0);
  return { wav, trozos: trozos.length, duracion };
}

export async function listarVoces(): Promise<unknown> {
  const { key, url } = config();
  const res = await fetch(`${url}/v1/audio/list_voices`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok)
    throw new ErrorNvidia(res.status, mensajeSegunEstado(res.status), (await res.text()).slice(0, 400));
  return res.json();
}
