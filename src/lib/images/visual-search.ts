import { getDB } from "@/lib/db/dexie";
import type { Animal } from "@/lib/db/types";
import { fetchPhotoBlob } from "./photo-url";
import { computeSignature, similarity, type VisualSignature } from "./visual-signature";

/** Firma de la foto de un animal (con caché local para no recalcular). */
async function signatureFor(animal: Animal): Promise<VisualSignature | null> {
  const ref = animal.thumbnail_url ?? animal.photo_url;
  if (!ref) return null;
  const db = getDB();
  const cached = await db.visual_signatures.get(ref);
  if (cached) return cached;
  const blob = await fetchPhotoBlob(ref);
  if (!blob) return null;
  try {
    const sig = await computeSignature(blob);
    await db.visual_signatures.put({ ref, ...sig });
    return sig;
  } catch {
    return null;
  }
}

export interface VisualMatch {
  animal: Animal;
  /** 0–100, parecido aproximado */
  score: number;
}

/**
 * Ordena los animales activos por parecido con la foto. Devuelve los
 * mejores N. Los animales cuya foto no está en el teléfono y no hay señal
 * se cuentan en `skipped`.
 */
export async function searchByPhoto(photo: Blob, top = 5): Promise<{ matches: VisualMatch[]; skipped: number }> {
  const query = await computeSignature(photo);
  const animals = await getDB().animals.where("status").equals("activo").toArray();
  const matches: VisualMatch[] = [];
  let skipped = 0;
  for (const a of animals) {
    const sig = await signatureFor(a);
    if (!sig) {
      skipped++;
      continue;
    }
    matches.push({ animal: a, score: Math.round(similarity(query, sig) * 100) });
  }
  matches.sort((x, y) => y.score - x.score);
  return { matches: matches.slice(0, top), skipped };
}
