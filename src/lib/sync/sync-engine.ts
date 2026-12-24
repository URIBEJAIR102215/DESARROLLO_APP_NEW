import { getCuenta, guardarCuenta, type Acceso, type Cuenta } from "@/lib/auth/session";
import type { Registro } from "./solicitud-hacienda";
import { getDB, type GanaderiaDB } from "@/lib/db/dexie";
import { enqueue, igual, isLocalPhotoRef, LOCAL_PHOTO_PREFIX, tomar } from "@/lib/db/repository";
import type { LocalPhoto, SyncQueueItem } from "@/lib/db/types";
import { juntar, nombresCampos, type Lectora } from "./juntar";
import { limpiarFotos } from "./limpieza";
import { borrarFinanzas, descargarTodo, type Marca } from "./pull";

/**
 * Lo mínimo que la sync necesita del backend. En producción se arma con
 * el cliente de Supabase (ver createSupabaseBackend); en pruebas se usa
 * un backend falso en memoria.
 */
export interface SyncBackend extends Lectora {
  /** id del usuario con sesión iniciada, o null si no hay sesión. */
  getUserId(): Promise<string | null>;
  /** Rol y hacienda de quien tiene la sesión, según el servidor. null = sin hacienda. */
  miAcceso(): Promise<Acceso | null>;
  /** true si el superadmin borró esa hacienda. Contesta aunque la cuenta ya no exista. */
  haciendaEliminada(id: string): Promise<boolean>;
  /** Para quien no está en ninguna hacienda: si es el superadmin y cómo va su solicitud de dueño. */
  miRegistro(): Promise<Registro>;
  /** Siguiente página de una tabla, en orden, después de la marca. */
  descargar(table: string, desde: Marca | null): Promise<Record<string, unknown>[]>;
  upsert(table: string, row: Record<string, unknown>): Promise<void>;
  remove(table: string, id: string): Promise<void>;
  uploadPhoto(path: string, blob: Blob): Promise<void>;
  /** Rutas de fotos de la hacienda que ningún registro usa (máximo 100). Solo le responde al dueño. */
  fotosSinUso(): Promise<string[]>;
  borrarFotos(rutas: string[]): Promise<void>;
}

export type SyncRunResult =
  | { state: "sin_internet" }
  | { state: "sin_configurar" }
  /** No hay cuenta en este teléfono, o su sesión venció y hay que entrar otra vez */
  | { state: "sin_sesion" }
  /** El dueño desactivó a esta persona, o la hacienda está suspendida: no se sube ni se baja nada */
  | { state: "sin_acceso" }
  | { state: "error"; message: string }
  | { state: "ok"; uploaded: number; failed: number; waiting: number; conflictos?: string[] };

/** Error de red: hay que cortar la corrida y reintentar luego. */
export class NetworkError extends Error {}

const nowISO = () => new Date().toISOString();

function isOffline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Las fotos van en la carpeta de la hacienda: la seguridad de Storage lo exige. */
function photoPath(haciendaId: string, photo: LocalPhoto, suffix = "") {
  return `${haciendaId}/${photo.table}/${photo.record_id}/${photo.id}${suffix}.jpg`;
}

/**
 * Copia en memoria de un archivo guardado en el teléfono. En iPhone, el archivo
 * leído de la base deja de servir cuando su fila se vuelve a guardar.
 */
const copiar = async (b: Blob) => new Blob([await b.arrayBuffer()], { type: b.type });

async function processPhoto(db: GanaderiaDB, backend: SyncBackend, haciendaId: string, item: SyncQueueItem) {
  const photo = item.photo_id ? await db.photos.get(item.photo_id) : undefined;
  if (!photo) return; // la foto se borró: nada que subir

  // Las dos copias se sacan antes de anotar nada en la fila de la foto
  const grande = photo.remote_path ? null : await copiar(photo.blob);
  const mini = photo.thumbnail && !photo.thumbnail_remote_path ? await copiar(photo.thumbnail) : null;

  const path = photo.remote_path ?? photoPath(haciendaId, photo);
  if (grande) {
    await backend.uploadPhoto(path, grande);
    await db.photos.update(photo.id, { remote_path: path });
  }
  let thumbPath: string | null = photo.thumbnail_remote_path ?? null;
  if (mini) {
    thumbPath = photoPath(haciendaId, photo, "_thumb");
    await backend.uploadPhoto(thumbPath, mini);
    await db.photos.update(photo.id, { thumbnail_remote_path: thumbPath });
  }

  // Reemplaza "local:<id>" por la ruta real dentro de la fila dueña. Va en una
  // transacción para no pisar una edición hecha mientras subía la foto.
  const table = db.table(photo.table);
  await db.transaction("rw", table, db.sync_queue, async () => {
    const row = await table.get(photo.record_id);
    if (!row) return;
    const changes: Record<string, string> = {};
    const ref = `${LOCAL_PHOTO_PREFIX}${photo.id}`;
    if (row[photo.field] === ref) changes[photo.field] = path;
    if (photo.thumbnail_field && thumbPath && row[photo.thumbnail_field] === `${ref}#thumb`) {
      changes[photo.thumbnail_field] = thumbPath;
    }
    if (!Object.keys(changes).length) return;
    await table.update(photo.record_id, changes);
    // La fila cambió: asegúrate de que vuelva a subir con la ruta real
    const pending = await db.sync_queue
      .where("[table+record_id]")
      .equals([photo.table, photo.record_id])
      .filter((q) => q.op === "upsert")
      .first();
    if (!pending) await enqueue(db, "upsert", photo.table, photo.record_id);
  });
}

type Fila = Record<string, unknown>;

interface Subida {
  /** false = la fila espera a que suban sus fotos */
  done: boolean;
  /** Lo que se mandó desde este teléfono */
  enviada?: Fila;
  /** Cómo quedó la fila en la nube, si se juntó con los cambios de otros */
  fila?: Fila;
  /** Campos que cambió otra persona después: quedó lo suyo */
  perdidos?: string[];
}

async function processUpsert(db: GanaderiaDB, backend: SyncBackend, item: SyncQueueItem): Promise<Subida> {
  const row = (await db.table(item.table).get(item.record_id)) as Fila | undefined;
  if (!row) return { done: true }; // se borró localmente; el delete irá en su propio item
  if (Object.values(row).some(isLocalPhotoRef)) return { done: false };
  // Fila nueva, pendiente viejo o solicitud (no se edita): se sube entera
  if (!item.campos || item.nueva || item.table === "solicitudes_baja") {
    await backend.upsert(item.table, row);
    return { done: true, enviada: row };
  }
  const r = await juntar(backend, item, row);
  if (!r) {
    await backend.upsert(item.table, row); // no estaba en la nube
    return { done: true, enviada: row };
  }
  return { done: true, enviada: row, ...r };
}

const AVISOS = "avisos:conflictos";

/** Cambios de este teléfono que no quedaron porque otra persona cambió lo mismo después. */
export async function leerAvisos(db: GanaderiaDB = getDB()): Promise<string[]> {
  const v = (await db.meta.get(AVISOS))?.value;
  return v ? (JSON.parse(v) as string[]) : [];
}
export const borrarAvisos = (db: GanaderiaDB = getDB()) => db.meta.delete(AVISOS);

async function anotarAviso(db: GanaderiaDB, item: SyncQueueItem, fila: Fila, perdidos: string[]) {
  const animalId = item.table === "animals" ? item.record_id : (fila.animal_id as string | undefined);
  const animal = animalId ? await db.animals.get(animalId) : undefined;
  const que = item.table === "registros_leche" ? `Leche del ${fila.fecha}` : (animal?.name ?? "Un registro");
  const texto = `${que}: ${nombresCampos(perdidos)}`;
  const lista = (await leerAvisos(db)).filter((t) => t !== texto);
  await db.meta.put({ key: AVISOS, value: JSON.stringify([texto, ...lista].slice(0, 20)) });
  return texto;
}

let running: Promise<SyncRunResult> | null = null;
let detenida = false;
/** Cambia cada vez que se detiene la sync: una corrida vieja que se quedó esperando ya no sigue. */
let turno = 0;

/** Corta la corrida sin marcar nada como error. */
class Detenida extends Error {}

/** Comprobación de una corrida: sigue solo si nadie la detuvo y la cuenta es la misma (otra pestaña pudo cerrarla). */
function vigilar(userId?: string) {
  const mio = turno;
  return () => {
    if (detenida || mio !== turno || (userId && getCuenta()?.user_id !== userId)) throw new Detenida();
  };
}

/**
 * Comprueba el acceso, baja lo nuevo y sube lo pendiente en el orden en que se
 * registró (así un animal sube antes que sus vacunas). Si se corta la red, se
 * detiene y lo que faltó queda en la cola para la próxima vez.
 * Si ya hay una corrida en curso, devuelve esa misma.
 */
export function runSync(backend: SyncBackend | null, db: GanaderiaDB = getDB()): Promise<SyncRunResult> {
  if (running) return running;
  running = doSync(backend, db)
    .catch((err): SyncRunResult => {
      if (err instanceof NetworkError || err instanceof Detenida || isOffline()) return { state: "sin_internet" };
      return { state: "error", message: err instanceof Error ? err.message : String(err) };
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Espera a que termine la corrida y no deja empezar otra (para cerrar sesión). Devuelve cómo reanudar. */
export async function detenerSync() {
  detenida = true;
  turno++;
  // Con señal mala una subida puede tardar: no se espera más de 8 segundos
  await Promise.race([running, new Promise((r) => setTimeout(r, 8000))]);
  return () => {
    detenida = false;
  };
}

/** No borra nada del teléfono: la app se bloquea y la persona decide al salir. */
function marcarEliminada(cuenta: Cuenta, seguir: () => void): SyncRunResult {
  seguir();
  guardarCuenta({ ...cuenta, sesion_cerrada: undefined, activo: false, suspendida: false, eliminada: true });
  return { state: "sin_acceso" };
}

async function doSync(backend: SyncBackend | null, db: GanaderiaDB): Promise<SyncRunResult> {
  if (isOffline()) return { state: "sin_internet" };
  if (!backend) return { state: "sin_configurar" };
  const cuenta = getCuenta();
  if (!cuenta) return { state: "sin_sesion" };
  const seguir = vigilar(cuenta.user_id);
  seguir();
  const userId = await backend.getUserId();
  seguir();
  if (userId !== cuenta.user_id) {
    // Al borrar una hacienda se borran también sus cuentas: no es una sesión vencida
    if (!userId && (await backend.haciendaEliminada(cuenta.hacienda_id))) return marcarEliminada(cuenta, seguir);
    seguir();
    // La nube confirmó que la sesión ya no vale: la app se bloquea hasta entrar otra vez. No se borra nada.
    if (!userId) guardarCuenta({ ...cuenta, sesion_cerrada: true });
    return { state: "sin_sesion" };
  }

  // Antes de mover un solo dato: ¿sigue activo y con qué rol?
  const acceso = await backend.miAcceso();
  seguir();
  if (!acceso && (await backend.haciendaEliminada(cuenta.hacienda_id))) return marcarEliminada(cuenta, seguir);
  seguir();
  if (!acceso?.activo || acceso.hacienda_id !== cuenta.hacienda_id) {
    guardarCuenta({ ...cuenta, sesion_cerrada: undefined, activo: false, suspendida: acceso?.suspendida ?? false });
    return { state: "sin_acceso" };
  }
  if (acceso.rol !== "dueno" && cuenta.rol === "dueno") await borrarFinanzas(db);
  seguir();
  guardarCuenta({ ...cuenta, ...acceso, sesion_cerrada: undefined, eliminada: undefined, verificado_at: nowISO() });

  // Primero bajar: así no se vuelve a subir un animal que el dueño ya borró
  await descargarTodo(db, backend, acceso.rol, seguir);
  const r = await subirCola(db, backend, acceso.hacienda_id, seguir);
  if (r.state === "ok") {
    // Es solo orden: si falla, los datos ya se guardaron y se intenta en la próxima
    await limpiarFotos(db, backend, acceso.rol, seguir).catch((e) => console.warn("Limpieza de fotos:", e));
  }
  return r;
}

/**
 * Saca el pendiente de la cola y deja la fila local como quedó en la nube.
 * Si la fila cambió mientras subía, sigue pendiente, pero lo que ya subió pasa
 * a ser su punto de partida.
 */
async function terminar(db: GanaderiaDB, item: SyncQueueItem, cambios?: Partial<SyncQueueItem>, subida?: Subida) {
  const tabla = db.table(item.table);
  await db.transaction("rw", db.sync_queue, tabla, async () => {
    const actual = await db.sync_queue.get(item.seq!);
    if (!actual) return;
    if ((actual.rev ?? 0) !== (item.rev ?? 0)) {
      const base = subida?.fila ?? subida?.enviada;
      if (!base || actual.op !== "upsert" || !actual.campos) return;
      const local = (await tabla.get(item.record_id)) as Fila | undefined;
      // Lo que ganó otra persona se queda, salvo que se haya vuelto a cambiar aquí
      const otros = (subida?.perdidos ?? []).filter((c) => local && subida?.enviada && igual(local[c], subida.enviada[c]));
      if (local && otros.length) await tabla.put({ ...local, ...tomar(base, otros) });
      await db.sync_queue.update(item.seq!, {
        nueva: false,
        antes: tomar(base, actual.campos),
        campos: actual.campos.filter((c) => !otros.includes(c)),
      });
      return;
    }
    if (cambios) await db.sync_queue.update(item.seq!, cambios);
    else {
      await db.sync_queue.delete(item.seq!);
      if (subida?.fila) await tabla.put(subida.fila);
    }
  });
}

async function subirCola(db: GanaderiaDB, backend: SyncBackend, haciendaId: string, seguir: () => void): Promise<SyncRunResult> {
  let uploaded = 0;
  let failed = 0;
  let waiting = 0;
  const conflictos: string[] = [];
  const seqs = await db.sync_queue.orderBy("seq").primaryKeys();

  for (const seq of seqs) {
    seguir();
    const item = await db.sync_queue.get(seq);
    if (!item) continue;
    try {
      let r: Subida = { done: true };
      if (item.op === "photo") await processPhoto(db, backend, haciendaId, item);
      else if (item.op === "delete") await backend.remove(item.table, item.record_id);
      else r = await processUpsert(db, backend, item);

      if (r.done) {
        await terminar(db, item, undefined, r);
        if (r.perdidos?.length) conflictos.push(await anotarAviso(db, item, r.fila ?? r.enviada ?? {}, r.perdidos));
        uploaded++;
      } else {
        waiting++;
      }
    } catch (err) {
      if (err instanceof NetworkError || isOffline()) return { state: "sin_internet" };
      failed++;
      await terminar(db, item, {
        status: "error",
        attempts: item.attempts + 1,
        last_error: err instanceof Error ? err.message : String(err),
        updated_at: nowISO(),
      });
    }
  }

  // Las filas que esperaban fotos pueden subir ahora en una segunda vuelta
  if (waiting > 0 && uploaded > 0) {
    const again = await subirCola(db, backend, haciendaId, seguir);
    if (again.state === "ok") {
      return {
        state: "ok", uploaded: uploaded + again.uploaded, failed: failed + again.failed, waiting: again.waiting,
        conflictos: [...conflictos, ...(again.conflictos ?? [])],
      };
    }
    return again;
  }
  return { state: "ok", uploaded, failed, waiting, conflictos };
}
