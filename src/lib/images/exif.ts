/**
 * Lectura de la fecha original de una foto desde sus metadatos EXIF.
 * IMPORTANTE: llamar con el archivo ORIGINAL, antes de comprimir,
 * porque la compresión en canvas borra los metadatos.
 */
export async function readPhotoTakenAt(file: Blob): Promise<Date | null> {
  try {
    const { default: exifr } = await import("exifr");
    const data = await exifr.parse(file, {
      pick: ["DateTimeOriginal", "CreateDate", "DateTimeDigitized"],
    });
    const raw: unknown = data?.DateTimeOriginal ?? data?.CreateDate ?? data?.DateTimeDigitized;
    return toValidDate(raw);
  } catch {
    // Fotos sin EXIF (capturas, WhatsApp, PNG) son normales: no es un error
    return null;
  }
}

/** Acepta Date o texto EXIF "2026:12:13 10:30:00"; descarta fechas imposibles. */
export function toValidDate(raw: unknown): Date | null {
  let d: Date | null = null;
  if (raw instanceof Date) d = raw;
  else if (typeof raw === "string") {
    const m = raw.match(/^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    d = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : new Date(raw);
  }
  if (!d || Number.isNaN(d.getTime())) return null;
  // Cámaras sin hora configurada guardan 1970 o fechas futuras
  if (d.getFullYear() < 1990 || d.getTime() > Date.now() + 86_400_000) return null;
  return d;
}
