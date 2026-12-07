// Copia el core y el worker de ffmpeg.wasm a /public.
// Dos razones para servirlos crudos en vez de importarlos desde el bundle:
//  1. COEP require-corp impide cargarlos desde un CDN; tienen que ser same-origin.
//  2. El worker ESM de @ffmpeg/ffmpeg hace `await import(coreURL)` con una URL
//     variable: si lo empaqueta webpack, eso se vuelve "Cannot find module".
//     Servido tal cual, el import dinámico lo resuelve el navegador.
import { cp, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const require = createRequire(join(process.cwd(), "noop.js"));
const destino = join(process.cwd(), "public", "ffmpeg");

// Los paquetes no exportan './package.json': se parte del entrypoint resuelto.
const dirDist = (nombre) => {
  let dir = dirname(require.resolve(nombre));
  while (dir !== resolve(dir, "..")) {
    if (/[\\/]dist$/.test(dir)) return dir;
    dir = resolve(dir, "..");
  }
  throw new Error(`No se encontró dist/ para ${nombre}`);
};

const ARCHIVOS = [
  ["@ffmpeg/core", "esm/ffmpeg-core.js", "ffmpeg-core.js"],
  ["@ffmpeg/core", "esm/ffmpeg-core.wasm", "ffmpeg-core.wasm"],
  ["@ffmpeg/ffmpeg", "esm/worker.js", "worker.js"],
  ["@ffmpeg/ffmpeg", "esm/const.js", "const.js"],
  ["@ffmpeg/ffmpeg", "esm/errors.js", "errors.js"],
];

try {
  await mkdir(destino, { recursive: true });
  for (const [paquete, origen, salida] of ARCHIVOS)
    await cp(join(dirDist(paquete), origen), join(destino, salida));
  console.log(`ffmpeg: ${ARCHIVOS.length} archivos copiados a public/ffmpeg`);
} catch (e) {
  const yaEsta = ARCHIVOS.every(([, , f]) => existsSync(join(destino, f)));
  console.error(`ffmpeg: no se pudo copiar (${e.message})`);
  if (!yaEsta) process.exit(1);
  console.error("ffmpeg: se usan los archivos ya presentes en public/ffmpeg");
}
