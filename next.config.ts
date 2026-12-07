import type { NextConfig } from "next";

// ffmpeg.wasm necesita SharedArrayBuffer -> COOP/COEP obligatorios.
// Por eso el core de ffmpeg se sirve desde /public (same-origin): con COEP
// activo un script de CDN sin CORP queda bloqueado.
const config: NextConfig = {
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};

export default config;
