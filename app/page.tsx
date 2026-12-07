"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { ETIQUETA_EMOCION, VOCES, VOZ_DEFECTO, type Emocion } from "@/lib/voces";
import { prepararImagen } from "@/lib/imagen";
import { trocearTexto } from "@/lib/texto";

const MAX_CARACTERES = 2000;

type Foto = { blob: Blob; url: string; ancho: number; alto: number };
type Fase = "listo" | "voz" | "labios" | "video";

export default function Pagina() {
  const [foto, setFoto] = useState<Foto | null>(null);
  const [texto, setTexto] = useState("");
  const [vozId, setVozId] = useState(VOZ_DEFECTO);
  const [emocion, setEmocion] = useState<Emocion>("Neutral");
  const [zoom, setZoom] = useState(false);
  const [fase, setFase] = useState<Fase>("listo");
  const [progreso, setProgreso] = useState(0);
  const [audio, setAudio] = useState<string | null>(null);
  const [video, setVideo] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const entradaFoto = useRef<HTMLInputElement>(null);

  const voz = useMemo(() => VOCES.find((v) => v.id === vozId) ?? VOCES[0], [vozId]);
  const trozos = useMemo(() => trocearTexto(texto).length, [texto]);
  const trabajando = fase !== "listo";
  const muyLargo = texto.length > MAX_CARACTERES;
  const puedeGenerar = Boolean(foto) && texto.trim().length > 0 && !muyLargo && !trabajando;

  const elegirFoto = useCallback(async (archivo?: File) => {
    if (!archivo) return;
    setError(null);
    try {
      const { blob, url, ancho, alto } = await prepararImagen(archivo);
      setFoto((previa) => {
        if (previa) URL.revokeObjectURL(previa.url);
        return { blob, url, ancho, alto };
      });
      setVideo(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos leer esa imagen.");
    }
  }, []);

  async function generar() {
    if (!foto) return;
    setError(null);
    setAviso(null);
    setVideo(null);
    setAudio(null);
    setProgreso(0);
    setFase("voz");

    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto, voz: voz.id, emocion }),
      });

      if (!res.ok) {
        const { error: msg } = await res.json().catch(() => ({ error: null }));
        throw new Error(msg ?? "No se pudo generar la voz.");
      }

      const wav = await res.blob();
      setAudio(URL.createObjectURL(wav));

      // El lip-sync se intenta siempre, pero nunca puede tumbar el video: si la
      // cuota de GPU se agotó o el Space no responde, se arma con foto quieta.
      // Ver docs/propuesta.md, "Fase 2".
      const { armarVideo, remuxar } = await import("@/lib/video");
      let mp4: Blob | null = null;

      try {
        setFase("labios");
        const { pedirLipSync } = await import("@/lib/lipsync-cliente");
        const conLabios = await pedirLipSync(foto.blob, wav);
        // Vuelve con el audio de 16 kHz que le mandamos: se repone el original.
        setFase("video");
        mp4 = await remuxar({ video: conLabios, audio: wav });
      } catch (e) {
        setAviso(e instanceof Error ? e.message : "No se pudo mover la boca.");
      }

      if (!mp4) {
        setFase("video");
        mp4 = await armarVideo({
          imagen: foto.blob,
          audio: wav,
          ancho: foto.ancho,
          alto: foto.alto,
          zoom,
          onProgreso: setProgreso,
        });
      }

      setVideo({ url: URL.createObjectURL(mp4), blob: mp4 });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo falló. Volvé a intentar.");
    } finally {
      setFase("listo");
    }
  }

  async function compartir() {
    if (!video) return;
    const archivo = new File([video.blob], "nanita.mp4", { type: "video/mp4" });
    if (navigator.canShare?.({ files: [archivo] })) {
      await navigator.share({ files: [archivo], title: "Un video para vos" }).catch(() => {});
      return;
    }
    descargar();
  }

  function descargar() {
    if (!video) return;
    const a = document.createElement("a");
    a.href = video.url;
    a.download = "nanita.mp4";
    a.click();
  }

  return (
    <main className="envoltura">
      <h1 className="titulo">Ponele voz a una foto</h1>
      <p className="bajada">Elegí una foto, escribí lo que quieras que diga y te armamos el video.</p>

      <section className="paso">
        <h2>
          <span className="numero" aria-hidden="true">1</span> La foto
        </h2>
        <input
          ref={entradaFoto}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => elegirFoto(e.target.files?.[0])}
        />
        {foto ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="vista-previa" src={foto.url} alt="La foto elegida" />
            <div className="botonera">
              <button type="button" className="boton secundario" onClick={() => entradaFoto.current?.click()}>
                Cambiar la foto
              </button>
            </div>
          </>
        ) : (
          <button type="button" className="selector-foto" onClick={() => entradaFoto.current?.click()}>
            <span className="emoji" aria-hidden="true">🖼️</span>
            <span>Tocá acá para elegir una foto</span>
          </button>
        )}
      </section>

      <section className="paso">
        <h2>
          <span className="numero" aria-hidden="true">2</span> El texto
        </h2>
        <label htmlFor="texto">¿Qué querés que diga?</label>
        <textarea
          id="texto"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Hola, abuela. Te mandamos este video para contarte que…"
        />
        <p className={`contador${muyLargo ? " largo" : ""}`}>
          {texto.length} / {MAX_CARACTERES} caracteres
          {trozos > 1 ? ` · se lee en ${trozos} partes` : ""}
        </p>
      </section>

      <section className="paso">
        <h2>
          <span className="numero" aria-hidden="true">3</span> La voz
        </h2>
        <label htmlFor="voz">¿Quién lo lee?</label>
        <select
          id="voz"
          value={vozId}
          onChange={(e) => {
            setVozId(e.target.value);
            setEmocion("Neutral");
          }}
        >
          {VOCES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.nombre}
            </option>
          ))}
        </select>

        {voz.emociones.length > 0 && (
          <>
            <div className="emociones" role="group" aria-label="Tono de la voz">
              {voz.emociones.map((e) => (
                <button
                  key={e}
                  type="button"
                  className="chip"
                  aria-pressed={emocion === e}
                  onClick={() => setEmocion(e)}
                >
                  {ETIQUETA_EMOCION[e]}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="emociones" role="group" aria-label="Movimiento de la imagen">
          <button type="button" className="chip" aria-pressed={!zoom} onClick={() => setZoom(false)}>
            Foto quieta
          </button>
          <button type="button" className="chip" aria-pressed={zoom} onClick={() => setZoom(true)}>
            Zoom suave (más lento)
          </button>
        </div>
      </section>

      <button type="button" className="boton" onClick={generar} disabled={!puedeGenerar}>
        {fase === "voz"
          ? "Grabando la voz…"
          : fase === "labios"
            ? "Moviendo la boca…"
            : fase === "video"
              ? "Armando el video…"
              : "Crear el video"}
      </button>

      {fase === "voz" && (
        <div className="aviso estado" role="status">
          Estamos grabando la voz{trozos > 1 ? ` (${trozos} partes)` : ""}. Puede tardar hasta un minuto.
        </div>
      )}

      {fase === "labios" && (
        <div className="aviso estado" role="status">
          Haciendo que la boca se mueva con la voz. Suele tardar menos de medio minuto.
        </div>
      )}

      {fase === "video" && (
        <div className="aviso estado" role="status">
          Armando el video en tu teléfono. No cierres esta pantalla.
          <div className="barra">
            <span style={{ width: `${Math.round(progreso * 100)}%` }} />
          </div>
        </div>
      )}

      {error && (
        <div className="aviso error" role="alert">
          {error}
        </div>
      )}

      {aviso && !error && (
        <div className="aviso estado" role="status">
          {aviso}
        </div>
      )}

      {audio && !video && <audio controls src={audio} />}

      {video && (
        <>
          <video controls playsInline src={video.url} />
          <div className="botonera">
            <button type="button" className="boton" onClick={compartir}>
              Compartir
            </button>
            <button type="button" className="boton secundario" onClick={descargar}>
              Descargar el video
            </button>
          </div>
        </>
      )}

      <p className="pie">
        Hecho en casa. No guardamos nada: ni la foto, ni el texto, ni el video. Para que la boca se
        mueva, la foto y la voz se procesan en un servicio externo y se descartan apenas vuelve el
        video.
      </p>
    </main>
  );
}
