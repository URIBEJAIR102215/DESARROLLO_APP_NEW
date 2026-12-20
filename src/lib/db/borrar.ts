/**
 * Borrado definitivo. Solo para registros duplicados o hechos por error: una
 * venta o una muerte se registra como baja, que conserva el historial.
 */
import { getRol } from "@/lib/auth/session";
import { getDB, type GanaderiaDB } from "./dexie";
import { enqueue } from "./repository";

const HIJAS = ["weight_records", "health_records", "reproductive_events", "expenses"] as const;

/** Tablas que toca quitarAnimal(), para abrir la transacción. */
export const tablasDeAnimal = (db: GanaderiaDB) => [
  db.animals, db.weight_records, db.health_records, db.reproductive_events, db.expenses, db.costos_salud, db.solicitudes_baja, db.photos, db.sync_queue,
];

/** Quita una fila del teléfono con lo que tenía pendiente y sus fotos. */
export async function quitar(db: GanaderiaDB, tabla: string, id: string) {
  await db.table(tabla).delete(id);
  await db.sync_queue.where("[table+record_id]").equals([tabla, id]).delete();
  await db.photos.where("record_id").equals(id).delete();
  if (tabla === "health_records") await db.costos_salud.delete(id);
}

/**
 * Quita un animal con todo su historial, igual que hace la nube. Sus crías se
 * quedan, sin madre. Se usa dentro de una transacción.
 */
export async function quitarAnimal(db: GanaderiaDB, id: string) {
  await quitar(db, "animals", id);
  for (const hija of HIJAS)
    for (const h of await db.table(hija).where("animal_id").equals(id).primaryKeys()) await quitar(db, hija, String(h));
  await db.animals.where("mother_id").equals(id).modify({ mother_id: null });
  await db.reproductive_events.filter((r) => r.calf_id === id).modify({ calf_id: null });
  await db.solicitudes_baja.where("animal_id").equals(id).modify({ animal_id: null });
}

/** Cuánto historial se perdería, para avisar antes. */
export async function contarHistorial(id: string, db: GanaderiaDB = getDB()) {
  const n = await Promise.all(HIJAS.map((t) => db.table(t).where("animal_id").equals(id).count()));
  return n.reduce((a, b) => a + b, 0);
}

/** Borra un animal para siempre, aquí y en la nube. Solo el dueño. */
export async function eliminarAnimal(id: string, db: GanaderiaDB = getDB()) {
  if (getRol() !== "dueno") throw new Error("Solo el dueño puede eliminar animales.");
  await db.transaction("rw", tablasDeAnimal(db), async () => {
    await quitarAnimal(db, id);
    await enqueue(db, "delete", "animals", id); // la nube borra su historial en cascada
  });
}
