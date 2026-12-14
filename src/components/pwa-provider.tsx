"use client";

import { SerwistProvider } from "@serwist/turbopack/react";

/** Registra el service worker (solo en producción para no estorbar en desarrollo). */
export function PwaProvider({ children }: { children: React.ReactNode }) {
  return (
    <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV !== "production"} reloadOnOnline={false}>
      {children}
    </SerwistProvider>
  );
}
