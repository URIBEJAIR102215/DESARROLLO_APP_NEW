import { getRol } from "@/lib/auth/session";
import { aGuardar } from "@/lib/images/bytes";
import { getDB, type GanaderiaDB } from "./dexie";
import { esFinanciera } from "./types";
import type {
  LocalPhoto,
  PhotoKind,
  SyncedTableName,
  SyncedTables,
  SyncOperation,
  SyncQueueItem,
} from "./types";

/** Prefijo que marca una foto que aún vive solo en el teléfono. */
export const LOCAL_PHOTO_PREFIX = "local:";

export const isLocalPhotoRef = (value: unknown): value is string =>
  typeof value === "string" && value.startsWith(LOCAL_PHOTO_PREFIX);

export const localPhotoRef = (photoId: string) => `${LOCAL_PHOTO_PREFIX}${photoId}`;
export const photoIdFromRef = (ref: string) => ref.slice(LOCAL_PHOTO_PREFIX.length);

export const newId = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();

/** Campos que no cuentan como un cambio de la persona. */
const AUTOMATICOS = ["id", "created_at", "updated_at", "server_updated_at", "registrado_por", "actualizado_por", "hacienda_id"];
const FECHA_HORA = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Mismo valor aunque venga escrito distinto (la nube escribe las horas con +00:00). */
export function igual(a: unknown, b: unknown) {
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === "string" && typeof b === "string" && FECHA_HORA.test(a) && FECHA_HORA.test(b)) return Date.parse(a) === Date.parse(b);
  return JSON.stringify(a) === JSON.stringify(b);
}

export const tomar = (fila: Record<string, unknown>, campos: string[]) => Object.fromEntries(campos.map((c) => [c, fila[c] ?? null]));

/** Qué cambió este teléfono en una fila, para subir solo eso. */
export interface Cambio {
  campos: string[];
  antes: Record<string, unknown>;
  nueva: boolean;
}

/** Un empleado no guarda dinero en su teléfono. La nube también lo rechaza. */
function exigirPermiso(table: SyncedTableName) {
  if (esFinanciera(table) && getRol() !== "dueno") throw new Error("Solo el dueño maneja precios y gastos.");
}

/** Datos que el usuario llena; id y fechas automáticas son opcionales. */
export type NewRow<T extends SyncedTableName> = Omit<SyncedTables[T], "id" | "created_at" | "updated_at"> &
  Partial<Pick<SyncedTables[T], "id" | "created_at">>;

/**
 * Agrega una operación a la cola, sin duplicar: si ya hay un "upsert"
 * pendiente del mismo registro, solo se reinicia (la sync leerá la
 * versión más nueva de la fila al momento de subir).
 */
export async function enqueue(
  db: GanaderiaDB,
  op: SyncOperation,
  table: SyncedTableName,
  record_id: string,
  photo_id: string | null = null,
  cambio?: Cambio,
) {
  const ts = nowISO();
  // Sin el detalle del cambio se sube la fila entera, como antes
  const detalle = (previo?: SyncQueueItem) => {
    if (op !== "upsert" || !cambio || (previo && !previo.campos)) return { campos: undefined, antes: undefined, nueva: undefined };
    const antes = { ...cambio.antes, ...previo?.antes }; // vale el estado de antes del primer cambio
    return { campos: [...new Set([...(previo?.campos ?? []), ...cambio.campos])], antes, nueva: Boolean(previo?.nueva || cambio.nueva) };
  };
  if (op !== "photo") {
    const existing = await db.sync_queue
      .where("[table+record_id]")
      .equals([table, record_id])
      .filter((q) => q.op !== "photo")
      .first();
    if (existing) {
      // Un delete reemplaza al upsert pendiente; un upsert sobre otro upsert no hace falta repetirlo.
      await db.sync_queue.update(existing.seq!, {
        op, status: "pending", attempts: 0, last_error: null, updated_at: ts, rev: (existing.rev ?? 0) + 1,
        ...detalle(existing.op === "upsert" ? existing : undefined),
      });
      return;
    }
  }
  const item: SyncQueueItem = {
    op,
    table,
    record_id,
    photo_id,
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: ts,
    updated_at: ts,
    ...detalle(),
  };
  await db.sync_queue.add(item);
}

/**
 * Guarda (crea o actualiza) un registro en IndexedDB y lo deja en la
 * cola para subirlo a Supabase. Devuelve la fila guardada.
 */
export async function saveRecord<T extends SyncedTableName>(
  table: T,
  data: NewRow<T> | SyncedTables[T],
  db: GanaderiaDB = getDB(),
): Promise<SyncedTables[T]> {
  exigirPermiso(table);
  const ts = nowISO();
  const row = {
    ...data,
    id: data.id ?? newId(),
    created_at: data.created_at ?? ts,
    updated_at: ts,
  } as SyncedTables[T];

  await db.transaction("rw", db.table(table), db.sync_queue, async () => {
    const antes = (await db.table(table).get(row.id)) as Record<string, unknown> | undefined;
    const nueva = row as unknown as Record<string, unknown>;
    // Un campo que no viene no se toca en la nube, como pasaba al subir la fila entera
    const campos = Object.keys(nueva).filter((c) => nueva[c] !== undefined && !AUTOMATICOS.includes(c) && (!antes || !igual(antes[c], nueva[c])));
    await db.table(table).put(row);
    if (antes && campos.length === 0) return; // nada cambió: no hay nada que subir
    await enqueue(db, "upsert", table, row.id, null, { campos, antes: antes ? tomar(antes, campos) : {}, nueva: !antes });
  });
  return row;
}

/** Actualiza algunos campos de un registro existente. */
export async function patchRecord<T extends SyncedTableName>(
  table: T,
  id: string,
  changes: Partial<SyncedTables[T]>,
  db: GanaderiaDB = getDB(),
): Promise<SyncedTables[T]> {
  // Leer y guardar en un solo paso: si la sync baja un cambio en medio, no se pisa
  return db.transaction("rw", db.table(table), db.sync_queue, async () => {
    const current = (await db.table(table).get(id)) as SyncedTables[T] | undefined;
    if (!current) throw new Error(`No existe el registro ${id} en ${table}`);
    return saveRecord(table, { ...current, ...changes, id, created_at: current.created_at }, db);
  });
}

/** Borra un registro local y agenda su borrado remoto. */
export async function deleteRecord(table: SyncedTableName, id: string, db: GanaderiaDB = getDB()) {
  if (getRol() !== "dueno") throw new Error("Solo el dueño puede borrar registros.");
  await db.transaction("rw", db.table(table), db.photos, db.sync_queue, async () => {
    await db.table(table).delete(id);
    // Fotos que todavía no se subieron ya no sirven
    const photos = await db.photos.where("record_id").equals(id).toArray();
    for (const p of photos) {
      await db.photos.delete(p.id);
      await db.sync_queue.where("photo_id").equals(p.id).delete();
    }
    await enqueue(db, "delete", table, id);
  });
}

export interface AttachPhotoInput {
  table: SyncedTableName;
  record_id: string;
  field: string;
  kind: PhotoKind;
  blob: Blob;
  thumbnail?: Blob | null;
  thumbnail_field?: string | null;
}

/**
 * Guarda una foto en el teléfono y la deja en cola para subirla.
 * Devuelve la referencia "local:<id>" que se debe poner en el campo
 * de la fila (photo_url, photo_side_url, etc.). Las fotos se encolan
 * ANTES que la fila para que la fila suba ya con la URL real.
 */
export async function attachPhoto(input: AttachPhotoInput, db: GanaderiaDB = getDB()) {
  const photo: LocalPhoto = {
    id: newId(),
    kind: input.kind,
    blob: aGuardar(input.blob),
    thumbnail: input.thumbnail ? aGuardar(input.thumbnail) : null,
    table: input.table,
    record_id: input.record_id,
    field: input.field,
    thumbnail_field: input.thumbnail_field ?? null,
    remote_path: null,
    thumbnail_remote_path: null,
    created_at: nowISO(),
  };
  await db.transaction("rw", db.photos, db.sync_queue, async () => {
    await db.photos.add(photo);
    await enqueue(db, "photo", input.table, input.record_id, photo.id);
  });
  return {
    photoId: photo.id,
    ref: localPhotoRef(photo.id),
    thumbnailRef: photo.thumbnail ? localPhotoRef(`${photo.id}#thumb`) : null,
  };
}

/** Resumen de lo que falta subir, para el indicador de sincronización. */
export async function getPendingSummary(db: GanaderiaDB = getDB()) {
  const items = await db.sync_queue.toArray();
  return {
    total: items.length,
    records: items.filter((i) => i.op !== "photo").length,
    photos: items.filter((i) => i.op === "photo").length,
    errors: items.filter((i) => i.status === "error").length,
  };
}
