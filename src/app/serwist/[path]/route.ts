import { createSerwistRoute } from "@serwist/turbopack";

// Genera /serwist/sw.js en el build. La revisión cambia en cada
// despliegue para que el teléfono descargue la versión nueva.
const revision = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.COMMIT_REF ?? crypto.randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute({
  additionalPrecacheEntries: [
    { url: "/", revision },
    { url: "/~offline", revision },
  ],
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
});
