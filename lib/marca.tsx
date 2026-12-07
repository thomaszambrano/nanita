// Vive fuera de app/icon.tsx porque los archivos de metadatos de Next solo
// admiten ciertos exports, y un export extra rompe el build.
export const marca = (lado: number) => (
  <div
    style={{
      width: "100%",
      height: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      background: "#b4532a",
      color: "#f7f3ee",
      fontSize: lado * 0.62,
      fontWeight: 700,
      letterSpacing: -lado * 0.02,
    }}
  >
    N
  </div>
);
