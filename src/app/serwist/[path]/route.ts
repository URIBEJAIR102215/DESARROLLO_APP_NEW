import { createSerwistRoute } from "@serwist/turbopack";

// Genera /serwist/sw.js en el build. La revisión cambia en cada
// despliegue para que el teléfono descargue la versión nueva.
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.COMMIT_REF ?? crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  // Todas las pantallas se guardan en el teléfono para abrir sin internet.
  // (Por eso las fichas usan ?id= en vez de rutas dinámicas.)
  additionalPrecacheEntries: ["/", "/ganado", "/ganado/nuevo", "/ganado/ficha", "/salud", "/peso", "/leche", "/cuenta", "/historial", "/~offline"].map(
    (url) => ({ url, revision }),
  ),
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
});
