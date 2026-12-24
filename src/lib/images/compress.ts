/**
 * Compresión diferenciada de fotos:
 *  - "general" (fichas y evidencias): ~250–300 KB + miniatura liviana
 *  - "peso_ia" (cálculo de peso): alta resolución y calidad, para no
 *    perder el contorno del animal ni la vara de referencia
 */
import type { Options } from "browser-image-compression";
import type { PhotoKind } from "@/lib/db/types";
import { prepararParaGuardar } from "./bytes";
import { readPhotoTakenAt } from "./exif";

export const COMPRESSION_PRESETS = {
  general: { maxSizeMB: 0.28, maxWidthOrHeight: 1280, initialQuality: 0.8 },
  thumbnail: { maxSizeMB: 0.03, maxWidthOrHeight: 320, initialQuality: 0.7 },
  peso_ia: { maxSizeMB: 2.5, maxWidthOrHeight: 2560, initialQuality: 0.92, alwaysKeepResolution: true },
} satisfies Record<string, Options>;

async function compress(file: File | Blob, opts: Options): Promise<Blob> {
  const { default: imageCompression } = await import("browser-image-compression");
  const input = file instanceof File ? file : new File([file], "foto.jpg", { type: file.type || "image/jpeg" });
  // useWebWorker: false porque el worker de la librería se descarga de un CDN y sin internet se cuelga
  return imageCompression(input, { useWebWorker: false, fileType: "image/jpeg", ...opts });
}

export interface ProcessedPhoto {
  blob: Blob;
  thumbnail: Blob | null;
  /** Fecha EXIF original, o null si la foto no la trae */
  takenAt: Date | null;
  originalSize: number;
}

/**
 * Prepara una foto tomada con la cámara o elegida de la galería.
 * Lee el EXIF primero (la compresión lo borra) y luego comprime
 * según el tipo de foto.
 */
export async function processPhoto(file: File | Blob, kind: PhotoKind): Promise<ProcessedPhoto> {
  const takenAt = await readPhotoTakenAt(file);
  if (kind === "peso_ia") {
    const blob = await compress(file, COMPRESSION_PRESETS.peso_ia);
    return { blob, thumbnail: null, takenAt, originalSize: file.size };
  }
  const blob = await compress(file, COMPRESSION_PRESETS.general);
  const thumbnail = await compress(blob, COMPRESSION_PRESETS.thumbnail);
  await prepararParaGuardar(blob, thumbnail);
  return { blob, thumbnail, takenAt, originalSize: file.size };
}
