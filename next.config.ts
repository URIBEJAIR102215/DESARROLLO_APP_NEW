import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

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
};

export default withSerwist(nextConfig);
