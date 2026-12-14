/**
 * Registro sanitario (desparasitación, vacunación, vitaminas, tratamiento).
 * Un mismo registro puede aplicarse a varios animales a la vez (modo grupo):
 * se crea una fila por animal con el mismo group_application_id.
 */
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, newId, patchRecord, saveRecord } from "./repository";
import type { HealthCategory, HealthRecord, ISODate } from "./types";

export interface HealthInput {
  animalIds: string[];
  category: HealthCategory;
  product_name: string;
  batch_lot?: string | null;
  responsible?: string | null;
  withdrawal_days_milk?: number | null;
  withdrawal_days_meat?: number | null;
  /** Fecha real de aplicación (puede ser pasada) */
  event_date: ISODate;
  /** La pone el usuario; la app nunca la inventa */
  next_due_date?: ISODate | null;
  notes?: string | null;
  photo?: ProcessedPhoto | null;
  /** Costo POR ANIMAL en USD; se suma a sus gastos */
  cost_per_animal?: number | null;
}

export function validateHealth(input: HealthInput): string | null {
  if (input.animalIds.length === 0) return "Elige al menos un animal.";
  if (!input.product_name.trim()) return "Escribe el producto que se aplicó.";
  if (input.next_due_date && input.next_due_date < input.event_date)
    return "El próximo control no puede ser antes de la aplicación.";
  for (const d of [input.withdrawal_days_milk, input.withdrawal_days_meat])
    if (d != null && (!Number.isInteger(d) || d < 0)) return "Los días de retiro deben ser un número entero.";
  if (input.cost_per_animal != null && (!Number.isFinite(input.cost_per_animal) || input.cost_per_animal < 0))
    return "El costo no es válido.";
  return null;
}

/**
 * Guarda el registro para cada animal. Además:
 *  - cierra (completed_at) los controles pendientes anteriores de la misma
 *    categoría, porque esta aplicación es justamente ese control;
 *  - crea el gasto de salud ligado, si se indicó costo.
 */
export async function registerHealth(input: HealthInput, db: GanaderiaDB = getDB()): Promise<HealthRecord[]> {
  const error = validateHealth(input);
  if (error) throw new Error(error);

  const groupId = input.animalIds.length > 1 ? newId() : null;
  const now = new Date().toISOString();
  const saved: HealthRecord[] = [];

  for (const animalId of input.animalIds) {
    // Cierra los pendientes anteriores (solo los aplicados antes o el mismo día)
    const previous = await db.health_records
      .where("animal_id")
      .equals(animalId)
      .filter((h) => h.category === input.category && !h.completed_at && !!h.next_due_date && h.event_date <= input.event_date)
      .toArray();
    for (const p of previous) await patchRecord("health_records", p.id, { completed_at: now }, db);

    const id = newId();
    let photo_url: string | null = null;
    let thumbnail_url: string | null = null;
    if (input.photo) {
      // Una copia por registro: así cada fila sube con su propia ruta en la nube
      const ref = await attachPhoto(
        { table: "health_records", record_id: id, field: "photo_url", thumbnail_field: "thumbnail_url", kind: "general", blob: input.photo.blob, thumbnail: input.photo.thumbnail },
        db,
      );
      photo_url = ref.ref;
      thumbnail_url = ref.thumbnailRef;
    }

    const record = await saveRecord(
      "health_records",
      {
        id,
        animal_id: animalId,
        group_application_id: groupId,
        category: input.category,
        product_name: input.product_name.trim(),
        batch_lot: input.batch_lot?.trim() || null,
        responsible: input.responsible?.trim() || null,
        withdrawal_days_milk: input.withdrawal_days_milk ?? null,
        withdrawal_days_meat: input.withdrawal_days_meat ?? null,
        event_date: input.event_date,
        next_due_date: input.next_due_date ?? null,
        completed_at: null,
        photo_url,
        thumbnail_url,
        photo_taken_at: input.photo?.takenAt?.toISOString() ?? null,
        notes: input.notes?.trim() || null,
      },
      db,
    );
    saved.push(record);

    if (input.cost_per_animal && input.cost_per_animal > 0) {
      await saveRecord(
        "expenses",
        {
          animal_id: animalId,
          health_record_id: id,
          category: "salud",
          amount: Math.round(input.cost_per_animal * 100) / 100,
          expense_date: input.event_date,
          notes: input.product_name.trim(),
        },
        db,
      );
    }
  }
  return saved;
}

/** Botones rápidos del próximo control (los elige el usuario según la etiqueta o su veterinario). */
export const NEXT_DUE_PRESETS = [
  { key: "30d", label: "30 días", amount: { days: 30 } },
  { key: "3m", label: "3 meses", amount: { months: 3 } },
  { key: "6m", label: "6 meses", amount: { months: 6 } },
  { key: "1a", label: "1 año", amount: { years: 1 } },
] as const;
