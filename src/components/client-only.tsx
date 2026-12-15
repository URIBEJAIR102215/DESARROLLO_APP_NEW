"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Dibuja su contenido solo en el teléfono, nunca en el HTML que se arma al
 * compilar. Las pantallas usan la fecha de HOY y los datos de IndexedDB:
 * si el servidor (Vercel, en UTC) arma la página con otra fecha que la del
 * teléfono (en Ecuador, de 19:00 a 24:00 ya es "mañana" en UTC), React da
 * error de hidratación (#418). Así eso no puede pasar.
 */
export function ClientOnly({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? children : fallback;
}
