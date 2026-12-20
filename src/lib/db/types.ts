/**
 * Tipos compartidos entre Dexie (local) y Supabase (remoto).
 * Los nombres de campos son iguales a las columnas de supabase/schema.sql
 * para que la sincronización sea un "upsert" directo sin traducciones.
 *
 * Fechas:
 *  - Campos *_date  → "YYYY-MM-DD" (fecha local, sin hora)
 *  - Campos *_at    → ISO 8601 con hora (timestamptz)
 */

export type ISODate = string; // "2026-12-13"
export type ISODateTime = string; // "2026-12-13T23:20:00.000Z"

export const ANIMAL_CATEGORIES = ["vaca", "toro", "ternero"] as const;
export type AnimalCategory = (typeof ANIMAL_CATEGORIES)[number];

export const ANIMAL_STATUSES = ["activo", "vendido", "fallecido", "salida"] as const;
export type AnimalStatus = (typeof ANIMAL_STATUSES)[number];

export const HEALTH_CATEGORIES = ["desparasitacion", "vacunacion", "vitaminas", "tratamiento"] as const;
export type HealthCategory = (typeof HEALTH_CATEGORIES)[number];

export const EXPENSE_CATEGORIES = ["salud", "alimentacion", "otro"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const REPRO_EVENT_TYPES = ["celo", "servicio_inseminacion", "confirmacion_gestacion", "parto"] as const;
export type ReproEventType = (typeof REPRO_EVENT_TYPES)[number];

export const WEIGHT_METHODS = ["ia_foto", "bascula"] as const;
export type WeightMethod = (typeof WEIGHT_METHODS)[number];

/** Campos que todas las tablas sincronizables tienen. */
export interface SyncedRow {
  id: string;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface Animal extends SyncedRow {
  name: string;
  category: AnimalCategory;
  sex?: "hembra" | "macho" | null;
  origin: "nacimiento" | "inventario";
  birth_date?: ISODate | null;
  photo_url?: string | null;
  thumbnail_url?: string | null;
  photo_taken_at?: ISODateTime | null;
  mother_id?: string | null;
  status: AnimalStatus;
  status_date?: ISODate | null;
  notes?: string | null;
}

export interface WeightRecord extends SyncedRow {
  animal_id: string;
  weight_kg: number;
  method: WeightMethod;
  photo_side_url?: string | null;
  photo_rear_url?: string | null;
  reference_cm?: number | null;
  chest_girth_cm?: number | null;
  body_length_cm?: number | null;
  formula?: string | null;
  error_margin_kg?: number | null;
  recorded_at: ISODateTime;
  notes?: string | null;
}

export interface HealthRecord extends SyncedRow {
  animal_id: string;
  group_application_id?: string | null;
  category: HealthCategory;
  product_name: string;
  batch_lot?: string | null;
  responsible?: string | null;
  withdrawal_days_milk?: number | null;
  withdrawal_days_meat?: number | null;
  event_date: ISODate;
  next_due_date?: ISODate | null;
  completed_at?: ISODateTime | null;
  photo_url?: string | null;
  thumbnail_url?: string | null;
  photo_taken_at?: ISODateTime | null;
  notes?: string | null;
  /**
   * Qué toca en el próximo control cuando NO es lo mismo que se aplicó
   * (ej.: hoy desparasitante, la próxima semana la vitamina). null = lo mismo.
   */
  next_category?: HealthCategory | null;
}

export interface Expense extends SyncedRow {
  animal_id?: string | null;
  health_record_id?: string | null;
  category: ExpenseCategory;
  amount: number;
  expense_date: ISODate;
  notes?: string | null;
}

export interface ReproductiveEvent extends SyncedRow {
  animal_id: string;
  event_type: ReproEventType;
  bull_name_or_id?: string | null;
  event_date: ISODate;
  estimated_birth_date?: ISODate | null;
  calf_id?: string | null;
  notes?: string | null;
}

/** Leche de la finca en un día (una fila por fecha). */
export interface MilkRecord extends SyncedRow {
  record_date: ISODate;
  liters: number;
  /** Precio por litro en USD de ese día (se precarga con el último usado) */
  price_per_liter?: number | null;
  photo_url?: string | null;
  thumbnail_url?: string | null;
  photo_taken_at?: ISODateTime | null;
  notes?: string | null;
}

/** Mapa tabla → tipo de fila. Sirve para tipar el repositorio y la sync. */
export interface SyncedTables {
  animals: Animal;
  weight_records: WeightRecord;
  health_records: HealthRecord;
  expenses: Expense;
  reproductive_events: ReproductiveEvent;
  milk_records: MilkRecord;
}
export type SyncedTableName = keyof SyncedTables;

export const SYNCED_TABLES: SyncedTableName[] = [
  "animals",
  "weight_records",
  "health_records",
  "expenses",
  "reproductive_events",
  "milk_records",
];

/**
 * Foto guardada en el teléfono hasta que haya señal.
 * Mientras no se sube, el registro dueño apunta a ella con "local:<id>".
 */
export type PhotoKind = "general" | "peso_ia";

export interface LocalPhoto {
  id: string;
  kind: PhotoKind;
  blob: Blob;
  thumbnail?: Blob | null;
  /** Tabla, registro y campo que la usan (para reemplazar la URL al subirla). */
  table: SyncedTableName;
  record_id: string;
  field: string;
  thumbnail_field?: string | null;
  remote_path?: string | null;
  thumbnail_remote_path?: string | null;
  created_at: ISODateTime;
}

export type SyncOperation = "upsert" | "delete" | "photo";
export type SyncStatus = "pending" | "error";

/** Fila de la cola de sincronización (solo existe en IndexedDB). */
export interface SyncQueueItem {
  seq?: number; // autoincremental: define el orden de subida
  op: SyncOperation;
  table: SyncedTableName;
  record_id: string;
  /** Solo para op = "photo" */
  photo_id?: string | null;
  status: SyncStatus;
  attempts: number;
  last_error?: string | null;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}
