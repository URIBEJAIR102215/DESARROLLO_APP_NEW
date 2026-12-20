import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const isDev = process.env.NODE_ENV === "development";

// Origen exacto de Supabase (por si usa un dominio propio), además de *.supabase.co
const supabase = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "";
  }
})();
const supabaseWs = supabase.replace(/^http/, "ws");
const turnstile = "https://challenges.cloudflare.com";

/**
 * Política de contenido. Sin nonces: las páginas se generan estáticas y el
 * service worker las guarda para abrir sin internet, así que no hay un HTML
 * distinto por visita donde poner un nonce. Por eso los scripts en línea de
 * Next se permiten con 'unsafe-inline' (lo que recomienda la guía de Next
 * para este caso: node_modules/next/dist/docs/app/guides/content-security-policy.md).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} ${turnstile}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: https://*.supabase.co ${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co ${supabase} ${supabaseWs} ${turnstile}${isDev ? " ws:" : ""}`,
  `frame-src ${turnstile}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
]
  .join("; ")
  .replace(/\s+/g, " ");

// La app usa la cámara (Peso IA y fotos), nunca el micrófono ni la ubicación.
const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
];

// Nota: cacheComponents queda apagado porque @serwist/turbopack (service
// worker para que la app abra sin internet) aún no lo soporta. La app
// es "cliente primero": todo se lee desde IndexedDB en el teléfono.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // La app no es export estático (no usa output: "export"): Next sirve las
  // páginas, también en Vercel, y aplica estas cabeceras a todas las rutas.
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default withSerwist(nextConfig);
