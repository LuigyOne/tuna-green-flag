import "./globals.css";

export const metadata = {
  title: "TUNA RED FLAG — Radar OSINT de Verificación y Debida Diligencia en Ecuador",
  description:
    "Verificación automatizada en tiempo real sobre SRI, Función Judicial y SUPA con Supabase Realtime y Gemini Flash.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
