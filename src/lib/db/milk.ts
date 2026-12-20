/**
 * Leche de la finca: un registro por día con los litros, el precio por
 * litro de ese día y una foto de evidencia (báscula o marca del tacho).
 * El precio se precarga con el último que se usó, porque cambia más o
 * menos cada semana, y el usuario lo puede cambiar.
 */
import { todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, newId, saveRecord } from "./repository";
import type { ISODate, MilkRecord } from "./types";

export interface MilkInput {
  record_date: ISODate;
  liters: number;
  price_per_liter?: number | null;
  photo?: ProcessedPhoto | null;
  notes?: string | null;
}

/** "15,5" → 15.5; "" → null; texto raro → NaN (lo rechaza la validación). */
export function parseDecimal(s: string): number | null {
  const t = s.trim().replace(",", ".");
  return t === "" ? null : Number(t);
}

export function validateMilk(input: MilkInput, today: ISODate = todayISO()): string | null {
  if (!input.record_date) return "Elige el día.";
  if (input.record_date > today) return "El día no puede ser futuro.";
  if (!Number.isFinite(input.liters) || input.liters <= 0) return "Escribe cuántos litros salieron.";
  if (input.liters >= 100000) return "Revisa los litros: el número es demasiado grande.";
  if (input.price_per_liter != null && (!Number.isFinite(input.price_per_liter) || input.price_per_liter < 0))
    return "El precio no es válido.";
  return null;
}

/** Total del día en USD, redondeado a centavos. null si no hay precio. */
export function milkTotal(r: Pick<MilkRecord, "liters" | "price_per_liter">): number | null {
  return r.price_per_liter == null ? null : Math.round(r.liters * r.price_per_liter * 100) / 100;
}

/** Registro de un día, si ya existe. */
export function milkForDate(date: ISODate, db: GanaderiaDB = getDB()) {
  return db.milk_records.where("record_date").equals(date).first();
}

/** Último precio usado (del día más reciente que tenga precio). */
export async function lastMilkPrice(db: GanaderiaDB = getDB()): Promise<number | null> {
  const rows = await db.milk_records.orderBy("record_date").reverse().toArray();
  return rows.find((r) => r.price_per_liter != null)?.price_per_liter ?? null;
}

/**
 * Guarda los litros de un día. Si ese día ya tenía registro, lo reemplaza
 * (se conserva su foto si no se toma otra).
 */
export async function saveMilk(input: MilkInput, db: GanaderiaDB = getDB()): Promise<MilkRecord> {
  const error = validateMilk(input);
  if (error) throw new Error(error);

  const existing = await milkForDate(input.record_date, db);
  const id = existing?.id ?? newId();
  let photo_url = existing?.photo_url ?? null;
  let thumbnail_url = existing?.thumbnail_url ?? null;
  let photo_taken_at = existing?.photo_taken_at ?? null;
  if (input.photo) {
    const ref = await attachPhoto(
      { table: "milk_records", record_id: id, field: "photo_url", thumbnail_field: "thumbnail_url", kind: "general", blob: input.photo.blob, thumbnail: input.photo.thumbnail },
      db,
    );
    photo_url = ref.ref;
    thumbnail_url = ref.thumbnailRef;
    photo_taken_at = input.photo.takenAt?.toISOString() ?? null;
  }

  return saveRecord(
    "milk_records",
    {
      id,
      created_at: existing?.created_at,
      record_date: input.record_date,
      liters: Math.round(input.liters * 100) / 100,
      price_per_liter: input.price_per_liter ?? null,
      photo_url,
      thumbnail_url,
      photo_taken_at,
      notes: input.notes?.trim() || null,
    },
    db,
  );
}
