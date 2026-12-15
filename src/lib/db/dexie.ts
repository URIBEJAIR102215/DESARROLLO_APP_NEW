import Dexie, { type EntityTable } from "dexie";
import type {
  Animal,
  Expense,
  HealthRecord,
  LocalPhoto,
  MilkRecord,
  ReproductiveEvent,
  SyncQueueItem,
  WeightRecord,
} from "./types";

/**
 * Base de datos local (IndexedDB) de la app.
 * Toda la interfaz lee y escribe aquí; nunca directo a Supabase.
 * La sincronización sube los cambios cuando hay señal.
 *
 * Si cambias los índices, sube el número de versión y agrega
 * un nuevo bloque .version(n).stores({...}).
 */
export class GanaderiaDB extends Dexie {
  animals!: EntityTable<Animal, "id">;
  weight_records!: EntityTable<WeightRecord, "id">;
  health_records!: EntityTable<HealthRecord, "id">;
  expenses!: EntityTable<Expense, "id">;
  reproductive_events!: EntityTable<ReproductiveEvent, "id">;
  milk_records!: EntityTable<MilkRecord, "id">;
  photos!: EntityTable<LocalPhoto, "id">;
  sync_queue!: EntityTable<SyncQueueItem, "seq">;
  /** Caché local (no se sincroniza) de firmas para la búsqueda por foto. */
  visual_signatures!: EntityTable<{ ref: string; hist: number[]; hash: number[] }, "ref">;

  constructor(name = "gestion-ganadera") {
    super(name);
    this.version(1).stores({
      animals: "id, name, category, status, mother_id, birth_date, created_at, [status+category]",
      weight_records: "id, animal_id, recorded_at, [animal_id+recorded_at]",
      health_records: "id, animal_id, category, event_date, next_due_date, group_application_id",
      expenses: "id, animal_id, health_record_id, expense_date",
      reproductive_events: "id, animal_id, event_type, event_date, estimated_birth_date",
      photos: "id, record_id",
      sync_queue: "++seq, status, [table+record_id], photo_id",
    });
    // v2: caché de firmas visuales para la búsqueda por foto
    this.version(2).stores({ visual_signatures: "ref" });
    // v3: registro diario de leche
    this.version(3).stores({ milk_records: "id, record_date" });
  }
}

let instance: GanaderiaDB | null = null;

/** Devuelve la BD local (una sola instancia por pestaña). */
export function getDB(): GanaderiaDB {
  if (!instance) instance = new GanaderiaDB();
  return instance;
}

/** Solo para pruebas: reemplaza la instancia global. */
export function __setDB(db: GanaderiaDB | null) {
  instance = db;
}
