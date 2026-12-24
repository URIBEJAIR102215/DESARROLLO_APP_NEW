import Dexie, { type EntityTable } from "dexie";
import { BASE_LOCAL, getCuenta, nombreBase } from "@/lib/auth/session";
import { aBlob } from "@/lib/images/bytes";
import { separarLeche } from "./milk-migration";
import type {
  Animal,
  CostoSalud,
  Expense,
  FinanzaLeche,
  HealthRecord,
  LegacyMilkRecord,
  LocalPhoto,
  PrecioLeche,
  PrecioProductoSalud,
  ProductoSalud,
  RegistroLeche,
  ReproductiveEvent,
  SolicitudBaja,
  SyncQueueItem,
  WeightRecord,
} from "./types";

/**
 * Base de datos local (IndexedDB) de la app.
 * Toda la interfaz lee y escribe aquí; nunca directo a Supabase.
 * La sincronización sube y baja los cambios cuando hay señal.
 *
 * Si cambias los índices, sube el número de versión y agrega
 * un nuevo bloque .version(n).stores({...}). No edites los anteriores.
 */
export class GanaderiaDB extends Dexie {
  animals!: EntityTable<Animal, "id">;
  weight_records!: EntityTable<WeightRecord, "id">;
  health_records!: EntityTable<HealthRecord, "id">;
  reproductive_events!: EntityTable<ReproductiveEvent, "id">;
  registros_leche!: EntityTable<RegistroLeche, "id">;
  productos_salud!: EntityTable<ProductoSalud, "id">;
  solicitudes_baja!: EntityTable<SolicitudBaja, "id">;
  // Dinero: en el teléfono de un empleado estas tablas quedan vacías
  expenses!: EntityTable<Expense, "id">;
  precios_leche!: EntityTable<PrecioLeche, "id">;
  precios_productos_salud!: EntityTable<PrecioProductoSalud, "id">;
  finanzas_leche!: EntityTable<FinanzaLeche, "id">;
  costos_salud!: EntityTable<CostoSalud, "health_record_id">;
  /** Leche de la versión 3 (litros y precio juntos). Se conserva como copia; ya no se usa. */
  milk_records!: EntityTable<LegacyMilkRecord, "id">;
  photos!: EntityTable<LocalPhoto, "id">;
  sync_queue!: EntityTable<SyncQueueItem, "seq">;
  /** Caché local (no se sincroniza) de firmas para la búsqueda por foto. */
  visual_signatures!: EntityTable<{ ref: string; hist: number[]; hash: number[] }, "ref">;
  /** Hasta dónde se descargó cada tabla ("desde:<tabla>"). */
  meta!: EntityTable<{ key: string; value: string }, "key">;

  constructor(name = BASE_LOCAL) {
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
    // v4: el dinero en tablas aparte, solicitudes de baja y descarga desde la nube.
    // Si algo falla, IndexedDB deshace todo y la base sigue en v3.
    this.version(4)
      .stores({
        registros_leche: "id, fecha",
        precios_leche: "id, vigente_desde",
        productos_salud: "id, categoria",
        precios_productos_salud: "id, producto_id, vigente_desde",
        finanzas_leche: "id, mes",
        costos_salud: "health_record_id",
        solicitudes_baja: "id, animal_id, estado, created_at",
        meta: "key",
      })
      .upgrade(separarLeche);
    // v5: buscar las aplicaciones de un producto (dosis sugerida y costos pendientes)
    this.version(5).stores({
      health_records: "id, animal_id, category, event_date, next_due_date, group_application_id, producto_id",
    });
    // Donde Safari no guarda archivos, la foto está en bytes: se devuelve siempre como Blob
    this.photos.hook("reading", (f) => f && { ...f, blob: aBlob(f.blob) as Blob, thumbnail: aBlob(f.thumbnail) });
  }
}

let instance: GanaderiaDB | null = null;
let fija = false;

/** Devuelve la BD de la cuenta actual (una sola instancia por pestaña). */
export function getDB(): GanaderiaDB {
  const nombre = nombreBase(getCuenta());
  if (!instance || (!fija && instance.name !== nombre)) instance = new GanaderiaDB(nombre);
  return instance;
}

/** Solo para pruebas: reemplaza la instancia global. */
export function __setDB(db: GanaderiaDB | null) {
  instance = db;
  fija = db !== null;
}
