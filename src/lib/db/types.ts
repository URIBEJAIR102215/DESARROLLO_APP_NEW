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
  /** inventario = ya estaba en la finca */
  origin: "nacimiento" | "compra" | "inventario";
  birth_date?: ISODate | null;
  /** true = birth_date se calculó de una edad aproximada */
  nacimiento_aprox?: boolean;
  photo_url?: string | null;
  thumbnail_url?: string | null;
  photo_taken_at?: ISODateTime | null;
  mother_id?: string | null;
  status: AnimalStatus;
  status_date?: ISODate | null;
  motivo_baja?: string | null;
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
  /** Producto del catálogo y cuánto se aplicó (el costo va aparte) */
  producto_id?: string | null;
  dosis_ml?: number | null;
}

export interface Expense extends SyncedRow {
  animal_id?: string | null;
  health_record_id?: string | null;
  category: ExpenseCategory;
  amount: number;
  expense_date: ISODate;
  notes?: string | null;
}

export type MetodoServicio = "monta_natural" | "inseminacion";

export interface ReproductiveEvent extends SyncedRow {
  animal_id: string;
  event_type: ReproEventType;
  /** Toro (monta natural) o código/nombre de la pajilla (inseminación) */
  bull_name_or_id?: string | null;
  /** null en datos viejos = monta natural */
  metodo_servicio?: MetodoServicio | null;
  event_date: ISODate;
  estimated_birth_date?: ISODate | null;
  calf_id?: string | null;
  notes?: string | null;
}

/** Litros de la hacienda en un día (una fila por fecha). Sin dinero. */
export interface RegistroLeche extends SyncedRow {
  fecha: ISODate;
  litros: number;
  foto_url?: string | null;
  miniatura_url?: string | null;
  foto_tomada_at?: ISODateTime | null;
  notas?: string | null;
}

/** Precio por litro en USD. Vale desde su fecha hasta que haya otro más nuevo. */
export interface PrecioLeche extends SyncedRow {
  precio_litro: number;
  vigente_desde: ISODate;
}

/** Cierre de un mes, con el precio congelado. Lo calcula el servidor. */
export interface FinanzaLeche {
  id: string;
  mes: ISODate;
  litros_total: number;
  monto_total: number;
  detalle: { fecha: ISODate; litros: number; precio_litro: number; monto: number }[];
  cerrado_at: ISODateTime;
}

/** Producto de salud del catálogo de la hacienda. Sin precio. */
export interface ProductoSalud extends SyncedRow {
  nombre: string;
  categoria: HealthCategory;
  ml_frasco?: number | null;
  activo: boolean;
}

export interface PrecioProductoSalud extends SyncedRow {
  producto_id: string;
  precio_frasco: number;
  ml_frasco: number;
  /** Lo calcula el servidor */
  costo_ml?: number;
  vigente_desde: ISODate;
}

/** Costo congelado de una aplicación. Lo calcula el servidor. */
export interface CostoSalud {
  health_record_id: string;
  producto_id: string;
  dosis_ml: number;
  costo_ml: number;
  costo_total: number;
  /** Precio y ml del frasco con que se calculó (no cambian después) */
  precio_frasco?: number | null;
  ml_frasco?: number | null;
}

export const MOTIVOS_BAJA = ["fallecimiento", "venta", "error_registro"] as const;
export type MotivoBaja = (typeof MOTIVOS_BAJA)[number];

/** Pedido de un empleado para dar de baja un animal. Lo resuelve el dueño. */
export interface SolicitudBaja extends SyncedRow {
  animal_id?: string | null;
  animal_nombre?: string | null;
  motivo: MotivoBaja;
  fecha: ISODate;
  nota?: string | null;
  foto_url?: string | null;
  miniatura_url?: string | null;
  /** Lo decide el servidor; aquí siempre nace "pendiente" */
  estado: "pendiente" | "aprobada" | "rechazada";
  nota_dueno?: string | null;
  /** Quién la pidió (lo llena el servidor) */
  creada_por?: string | null;
  resuelta_at?: ISODateTime | null;
}

/** Fila de leche de la versión 3 de la base local (litros y precio juntos). */
export interface LegacyMilkRecord extends SyncedRow {
  record_date: ISODate;
  liters: number;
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
  reproductive_events: ReproductiveEvent;
  registros_leche: RegistroLeche;
  productos_salud: ProductoSalud;
  solicitudes_baja: SolicitudBaja;
  expenses: Expense;
  precios_leche: PrecioLeche;
  precios_productos_salud: PrecioProductoSalud;
}
export type SyncedTableName = keyof SyncedTables;

/** Lo que ven dueño y empleado. El orden respeta las dependencias (el animal va primero). */
export const TABLAS_OPERATIVAS = [
  "animals",
  "productos_salud",
  "registros_leche",
  "health_records",
  "weight_records",
  "reproductive_events",
  "solicitudes_baja",
] as const satisfies SyncedTableName[];

/** Dinero: un empleado no las guarda, no las sube y no las descarga. */
export const TABLAS_FINANCIERAS = ["expenses", "precios_leche", "precios_productos_salud"] as const satisfies SyncedTableName[];

/** Dinero que calcula el servidor: solo se descarga. */
export const FINANCIERAS_SOLO_LECTURA = ["finanzas_leche", "costos_salud"] as const;

export const SYNCED_TABLES: SyncedTableName[] = [...TABLAS_OPERATIVAS, ...TABLAS_FINANCIERAS];

export const esFinanciera = (tabla: string) => (TABLAS_FINANCIERAS as readonly string[]).includes(tabla);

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
  /** Ya subió y aquí quedó solo la miniatura (blob = miniatura). La grande se pide a la nube. */
  liviana?: boolean;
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
  /** Sube con cada cambio: si cambió durante la subida, la fila se vuelve a subir */
  rev?: number;
  /**
   * Campos que cambió este teléfono y cómo estaban antes. Al subir se mandan solo
   * esos, para no pisar lo que otra persona cambió en otros campos.
   * Sin `campos` (pendientes viejos) se sube la fila entera.
   */
  campos?: string[];
  antes?: Record<string, unknown>;
  /** La fila todavía no existe en la nube: se sube entera. */
  nueva?: boolean;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}
