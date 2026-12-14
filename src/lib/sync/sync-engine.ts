import { getDB, type GanaderiaDB } from "@/lib/db/dexie";
import { isLocalPhotoRef, LOCAL_PHOTO_PREFIX } from "@/lib/db/repository";
import type { LocalPhoto, SyncQueueItem } from "@/lib/db/types";

/**
 * Lo mínimo que la sync necesita del backend. En producción se arma con
 * el cliente de Supabase (ver createSupabaseBackend); en pruebas se usa
 * un backend falso en memoria.
 */
export interface SyncBackend {
  /** id del usuario con sesión iniciada, o null si no hay sesión. */
  getUserId(): Promise<string | null>;
  upsert(table: string, row: Record<string, unknown>): Promise<void>;
  remove(table: string, id: string): Promise<void>;
  uploadPhoto(path: string, blob: Blob): Promise<void>;
}

export type SyncRunResult =
  | { state: "sin_internet" }
  | { state: "sin_configurar" }
  | { state: "sin_sesion" }
  | { state: "ok"; uploaded: number; failed: number; waiting: number };

/** Error de red: hay que cortar la corrida y reintentar luego. */
export class NetworkError extends Error {}

const nowISO = () => new Date().toISOString();

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function photoPath(userId: string, photo: LocalPhoto, suffix = "") {
  return `${userId}/${photo.table}/${photo.record_id}/${photo.id}${suffix}.jpg`;
}

async function processPhoto(db: GanaderiaDB, backend: SyncBackend, userId: string, item: SyncQueueItem) {
  const photo = item.photo_id ? await db.photos.get(item.photo_id) : undefined;
  if (!photo) return; // la foto se borró: nada que subir

  const path = photo.remote_path ?? photoPath(userId, photo);
  if (!photo.remote_path) {
    await backend.uploadPhoto(path, photo.blob);
    await db.photos.update(photo.id, { remote_path: path });
  }
  let thumbPath: string | null = photo.thumbnail_remote_path ?? null;
  if (photo.thumbnail && !thumbPath) {
    thumbPath = photoPath(userId, photo, "_thumb");
    await backend.uploadPhoto(thumbPath, photo.thumbnail);
    await db.photos.update(photo.id, { thumbnail_remote_path: thumbPath });
  }

  // Reemplaza "local:<id>" por la ruta real dentro de la fila dueña
  const table = db.table(photo.table);
  const row = await table.get(photo.record_id);
  if (!row) return;
  const changes: Record<string, string> = {};
  const ref = `${LOCAL_PHOTO_PREFIX}${photo.id}`;
  if (row[photo.field] === ref) changes[photo.field] = path;
  if (photo.thumbnail_field && thumbPath && row[photo.thumbnail_field] === `${ref}#thumb`) {
    changes[photo.thumbnail_field] = thumbPath;
  }
  if (Object.keys(changes).length) {
    await table.update(photo.record_id, changes);
    // La fila cambió: asegúrate de que vuelva a subir con la ruta real
    const pending = await db.sync_queue
      .where("[table+record_id]")
      .equals([photo.table, photo.record_id])
      .filter((q) => q.op === "upsert")
      .first();
    if (!pending) {
      const ts = nowISO();
      await db.sync_queue.add({
        op: "upsert",
        table: photo.table,
        record_id: photo.record_id,
        photo_id: null,
        status: "pending",
        attempts: 0,
        last_error: null,
        created_at: ts,
        updated_at: ts,
      });
    }
  }
}

/**
 * Devuelve true si se subió, false si la fila debe esperar (todavía
 * tiene fotos sin subir).
 */
async function processUpsert(db: GanaderiaDB, backend: SyncBackend, item: SyncQueueItem) {
  const row = (await db.table(item.table).get(item.record_id)) as Record<string, unknown> | undefined;
  if (!row) return true; // se borró localmente; el delete irá en su propio item
  if (Object.values(row).some(isLocalPhotoRef)) return false;
  await backend.upsert(item.table, row);
  return true;
}

let running: Promise<SyncRunResult> | null = null;

/**
 * Sube a Supabase todo lo pendiente, en el orden en que se registró
 * (así un animal sube antes que sus vacunas). Si se corta la red, se
 * detiene y lo que faltó queda en la cola para la próxima vez.
 * Si ya hay una corrida en curso, devuelve esa misma.
 */
export function runSync(backend: SyncBackend | null, db: GanaderiaDB = getDB()): Promise<SyncRunResult> {
  if (running) return running;
  running = doSync(backend, db).finally(() => {
    running = null;
  });
  return running;
}

async function doSync(backend: SyncBackend | null, db: GanaderiaDB): Promise<SyncRunResult> {
  if (isOffline()) return { state: "sin_internet" };
  if (!backend) return { state: "sin_configurar" };

  let userId: string | null;
  try {
    userId = await backend.getUserId();
  } catch {
    return { state: "sin_internet" };
  }
  if (!userId) return { state: "sin_sesion" };

  let uploaded = 0;
  let failed = 0;
  let waiting = 0;
  const items = await db.sync_queue.orderBy("seq").toArray();

  for (const item of items) {
    try {
      let done = true;
      if (item.op === "photo") await processPhoto(db, backend, userId, item);
      else if (item.op === "delete") await backend.remove(item.table, item.record_id);
      else done = await processUpsert(db, backend, item);

      if (done) {
        await db.sync_queue.delete(item.seq!);
        uploaded++;
      } else {
        waiting++;
      }
    } catch (err) {
      if (err instanceof NetworkError || isOffline()) {
        return { state: "sin_internet" };
      }
      failed++;
      await db.sync_queue.update(item.seq!, {
        status: "error",
        attempts: item.attempts + 1,
        last_error: err instanceof Error ? err.message : String(err),
        updated_at: nowISO(),
      });
    }
  }

  // Las filas que esperaban fotos pueden subir ahora en una segunda vuelta
  if (waiting > 0 && uploaded > 0) {
    const again = await doSync(backend, db);
    if (again.state === "ok") {
      return { state: "ok", uploaded: uploaded + again.uploaded, failed: failed + again.failed, waiting: again.waiting };
    }
    return again;
  }
  return { state: "ok", uploaded, failed, waiting };
}
