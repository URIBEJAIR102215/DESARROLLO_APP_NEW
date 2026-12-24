"use client";

import { useEffect, useState } from "react";
import { getDB } from "@/lib/db/dexie";
import { isLocalPhotoRef, photoIdFromRef } from "@/lib/db/repository";
import { getSupabase, PHOTO_BUCKET } from "@/lib/sync/supabase-client";

interface FotoLocal {
  blob: Blob;
  /** Aquí queda solo la miniatura: la grande está en la nube */
  soloMiniatura: boolean;
}

/**
 * Resuelve lo que hay guardado en un campo de foto a algo que un <img>
 * pueda mostrar:
 *  - "local:<id>" o "local:<id>#thumb" → Blob guardado en el teléfono
 *  - ruta de Storage ya subida → primero busca la copia local; si no hay
 *    (p. ej. otro teléfono), pide una URL firmada a Supabase
 */
async function buscarFoto(ref: string): Promise<FotoLocal | null> {
  const db = getDB();
  if (isLocalPhotoRef(ref)) {
    const raw = photoIdFromRef(ref);
    const thumb = raw.endsWith("#thumb");
    const photo = await db.photos.get(thumb ? raw.slice(0, -6) : raw);
    if (!photo) return null;
    return thumb ? { blob: photo.thumbnail ?? photo.blob, soloMiniatura: false } : { blob: photo.blob, soloMiniatura: Boolean(photo.liviana) };
  }
  // El archivo se llama como la foto (<id>.jpg o <id>_thumb.jpg): se busca por id,
  // sin recorrer todas las fotos del teléfono por cada imagen de la lista
  const archivo = /([^/]+?)(_thumb)?\.jpg$/.exec(ref);
  const local = archivo ? await db.photos.get(archivo[1]) : undefined;
  if (local?.remote_path === ref) return { blob: local.blob, soloMiniatura: Boolean(local.liviana) };
  if (local?.thumbnail_remote_path === ref) return { blob: local.thumbnail ?? local.blob, soloMiniatura: false };
  return null;
}

export const resolvePhotoBlob = async (ref: string): Promise<Blob | null> => (await buscarFoto(ref))?.blob ?? null;

/** true cuando la imagen terminó de cargar; false si no se pudo. */
const carga = (url: string) =>
  new Promise<boolean>((listo) => {
    const img = new Image();
    img.onload = () => listo(true);
    img.onerror = () => listo(false);
    img.src = url;
  });

const signedCache = new Map<string, { url: string; expires: number }>();

async function signedUrl(path: string): Promise<string | null> {
  const hit = signedCache.get(path);
  if (hit && hit.expires > Date.now()) return hit.url;
  const supabase = getSupabase();
  if (!supabase || (typeof navigator !== "undefined" && !navigator.onLine)) return null;
  const { data } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrl(path, 3600);
  if (!data?.signedUrl) return null;
  signedCache.set(path, { url: data.signedUrl, expires: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

/** Hook: URL lista para <img src>, o null mientras carga / si no hay foto. */
export function usePhotoUrl(ref: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    (async () => {
      if (!ref) return setUrl(null);
      const local = await buscarFoto(ref);
      if (cancelled) return;
      if (local) {
        objectUrl = URL.createObjectURL(local.blob);
        setUrl(objectUrl);
        if (!local.soloMiniatura || isLocalPhotoRef(ref)) return;
        // Se ve la miniatura al instante y, si hay señal, se cambia por la grande
        const grande = await signedUrl(ref).catch(() => null);
        if (grande && (await carga(grande)) && !cancelled) setUrl(grande);
        return;
      }
      const remote = isLocalPhotoRef(ref) ? null : await signedUrl(ref);
      if (!cancelled) setUrl(remote);
    })().catch(() => {
      if (!cancelled) setUrl(null); // sin foto se ve el dibujo de siempre
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [ref]);
  return url;
}

/** Blob de una foto aunque esté solo en la nube (para la búsqueda por foto). */
export async function fetchPhotoBlob(ref: string): Promise<Blob | null> {
  const local = await resolvePhotoBlob(ref);
  if (local) return local;
  if (isLocalPhotoRef(ref)) return null;
  const url = await signedUrl(ref);
  if (!url) return null;
  try {
    const res = await fetch(url);
    return res.ok ? await res.blob() : null;
  } catch {
    return null;
  }
}
