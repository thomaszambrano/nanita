"use client";

import { useState } from "react";

export default function Entrar() {
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    const res = await fetch("/api/login", { method: "POST", body: new FormData(e.currentTarget) });
    if (res.ok) window.location.replace("/");
    else {
      const { error: msg } = await res.json().catch(() => ({ error: null }));
      setError(msg ?? "No se pudo entrar.");
      setEnviando(false);
    }
  }

  return (
    <main className="entrar">
      <form onSubmit={enviar}>
        <h1 className="titulo">Nanita</h1>
        <p className="bajada">Poné la contraseña que te pasamos.</p>
        <label htmlFor="password">Contraseña</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        <div className="botonera">
          <button className="boton" type="submit" disabled={enviando}>
            {enviando ? "Entrando…" : "Entrar"}
          </button>
        </div>
        {error && (
          <div className="aviso error" role="alert">
            {error}
          </div>
        )}
      </form>
    </main>
  );
}
