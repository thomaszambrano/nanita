import type { MetadataRoute } from "next";

// Para que al guardar el sitio en la pantalla de inicio del celular quede con
// nombre e ícono propios, y abra sin la barra del navegador.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nanita — ponele voz a una foto",
    short_name: "Nanita",
    description: "Subí una foto, escribí un texto y recibí un video con narración en español.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    lang: "es",
    background_color: "#f7f3ee",
    theme_color: "#f7f3ee",
    icons: [
      { src: "/icon", sizes: "192x192", type: "image/png" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
