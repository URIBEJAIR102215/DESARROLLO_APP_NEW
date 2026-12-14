import type { ProcessedPhoto } from "@/lib/images/compress";
import type { WeightEstimate } from "@/lib/weight/zoometry";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, newId, saveRecord } from "./repository";
import type { WeightRecord } from "./types";

/** Guarda una estimación por fotos (las 2 fotos en alta calidad + medidas + margen). */
export async function saveEstimate(
  input: {
    animalId: string;
    estimate: WeightEstimate;
    referenceCm: number | null;
    side?: ProcessedPhoto | null;
    rear?: ProcessedPhoto | null;
    source: "fotos" | "cinta";
    notes?: string | null;
  },
  db: GanaderiaDB = getDB(),
): Promise<WeightRecord> {
  const id = newId();
  const photo = async (p: ProcessedPhoto | null | undefined, field: string) =>
    p ? (await attachPhoto({ table: "weight_records", record_id: id, field, kind: "peso_ia", blob: p.blob }, db)).ref : null;

  // Todo o nada: si algo se corta, no quedan fotos sueltas en la cola sin su peso
  return db.transaction("rw", [db.weight_records, db.photos, db.sync_queue], async () =>
    saveRecord(
      "weight_records",
      {
        id,
        animal_id: input.animalId,
        weight_kg: input.estimate.weightKg,
        method: "ia_foto",
        photo_side_url: await photo(input.side, "photo_side_url"),
        photo_rear_url: await photo(input.rear, "photo_rear_url"),
        reference_cm: input.referenceCm,
        chest_girth_cm: input.estimate.girthCm,
        body_length_cm: input.estimate.lengthCm,
        formula: input.source === "cinta" ? "schaeffer_cinta" : "schaeffer_fotos",
        error_margin_kg: input.estimate.marginKg,
        recorded_at: new Date().toISOString(),
        notes: input.notes?.trim() || null,
      },
      db,
    ),
  );
}

/** Cómo se obtuvo el peso, en palabras. */
export function methodLabel(w: Pick<WeightRecord, "method" | "formula">) {
  if (w.method === "bascula") return "Báscula";
  return w.formula === "schaeffer_cinta" ? "Estimado con cinta" : "Estimado con fotos";
}
