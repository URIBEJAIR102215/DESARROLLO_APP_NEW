"use client";

import { useEffect } from "react";

/**
 * URL temporal (blob:) para mostrar una foto guardada en el teléfono.
 *
 * Por qué no un simple useMemo + revoke: en desarrollo React monta,
 * desmonta y vuelve a montar cada componente (StrictMode). El revoke del
 * desmontaje falso dejaba la URL muerta y la foto salía rota. Aquí cada
 * Blob tiene UNA URL compartida con un contador de usos, y solo se libera
 * cuando de verdad nadie la usa (revisado en el siguiente turno).
 */
const urls = new WeakMap<Blob, { url: string; users: number }>();

function entryFor(blob: Blob) {
  let e = urls.get(blob);
  if (!e) {
    e = { url: URL.createObjectURL(blob), users: 0 };
    urls.set(blob, e);
  }
  return e;
}

export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const url = blob ? entryFor(blob).url : null;
  useEffect(() => {
    if (!blob) return;
    const e = entryFor(blob);
    e.users++;
    return () => {
      e.users--;
      setTimeout(() => {
        if (e.users === 0 && urls.get(blob) === e) {
          URL.revokeObjectURL(e.url);
          urls.delete(blob);
        }
      }, 0);
    };
  }, [blob]);
  return url;
}
