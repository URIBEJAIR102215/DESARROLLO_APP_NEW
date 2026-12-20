/**
 * Vista legible de la cola de sincronización para el panel de Respaldo:
 * qué falta subir, de qué animal es y, si falló, por qué.
 */
import { getDB, type GanaderiaDB } from "@/lib/db/dexie";
import type { SyncedTableName, SyncQueueItem } from "@/lib/db/types";

export const TABLE_LABEL: Record<SyncedTableName, string> = {
  animals: "Animal",
  weight_records: "Peso",
  health_records: "Salud",
  expenses: "Gasto",
  reproductive_events: "Reproducción",
  registros_leche: "Leche",
  precios_leche: "Precio de la leche",
  productos_salud: "Producto",
  precios_productos_salud: "Precio de producto",
  solicitudes_baja: "Solicitud de baja",
};

export interface QueueRow {
  seq: number;
  kind: "registro" | "foto" | "borrado";
  what: string;
  animal: string | null;
  status: SyncQueueItem["status"];
  attempts: number;
  error: string | null;
}

export async function describeQueue(db: GanaderiaDB = getDB()): Promise<QueueRow[]> {
  const items = await db.sync_queue.orderBy("seq").toArray();
  const names = new Map((await db.animals.toArray()).map((a) => [a.id, a.name]));

  return Promise.all(
    items.map(async (item) => {
      // El animal dueño: la fila misma si es "animals", o su animal_id
      let animal: string | null = null;
      if (item.table === "animals") animal = names.get(item.record_id) ?? null;
      else {
        const row = (await db.table(item.table).get(item.record_id)) as { animal_id?: string | null } | undefined;
        animal = row?.animal_id ? (names.get(row.animal_id) ?? null) : null;
      }
      return {
        seq: item.seq!,
        kind: item.op === "photo" ? "foto" : item.op === "delete" ? "borrado" : "registro",
        what: TABLE_LABEL[item.table],
        animal,
        status: item.status,
        attempts: item.attempts,
        error: item.last_error ?? null,
      } satisfies QueueRow;
    }),
  );
}

/** Vuelve a poner en "pendiente" lo que falló, para que la próxima subida lo intente. */
export async function resetErrors(db: GanaderiaDB = getDB()) {
  const now = new Date().toISOString();
  return db.sync_queue
    .where("status")
    .equals("error")
    .modify({ status: "pending", last_error: null, updated_at: now });
}
