/**
 * Entrar, vincular los datos "Sin respaldo" y cerrar sesión.
 *
 * Los datos sin cuenta y los de cada cuenta viven en bases distintas. Por eso
 * nada se mezcla solo: vincular es un paso aparte que el dueño confirma.
 */
import Dexie from "dexie";
import { GanaderiaDB, getDB } from "@/lib/db/dexie";
import { enqueue, getPendingSummary } from "@/lib/db/repository";
import { SYNCED_TABLES, type LocalPhoto, type SyncedTableName } from "@/lib/db/types";
import { aGuardar } from "@/lib/images/bytes";
import { signOut } from "@/lib/sync/auth";
import { descargarTodo, masNueva, mismaClave } from "@/lib/sync/pull";
import type { Solicitud } from "@/lib/sync/solicitud-hacienda";
import { detenerSync, type SyncBackend } from "@/lib/sync/sync-engine";
import { BASE_LOCAL, basesPorBorrar, getCuenta, guardarCuenta, nombreBase, setBasesPorBorrar, type Cuenta, type Superadmin } from "./session";

export type Entrada =
  | { estado: "sin_sesion" }
  /** Tiene correo, pero ninguna hacienda: necesita un código o que acepten su solicitud de dueño */
  | { estado: "sin_hacienda"; solicitud: Solicitud | null }
  | { estado: "desactivado" }
  | { estado: "suspendida"; hacienda: string | null }
  | { estado: "superadmin"; admin: Superadmin }
  /** Puede entrar. `locales` = registros sin cuenta que hay en este teléfono */
  | { estado: "listo"; cuenta: Cuenta; locales: number };

/** Abre una base por su nombre, la usa y la cierra. */
async function con<T>(nombre: string, fn: (db: GanaderiaDB) => Promise<T>): Promise<T> {
  const db = new GanaderiaDB(nombre);
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

/** Cuántos registros hay en este teléfono sin cuenta ("Sin respaldo"). */
export const contarLocales = () =>
  con(BASE_LOCAL, async (db) => (await Promise.all(SYNCED_TABLES.map((t) => db.table(t).count()))).reduce((a, b) => a + b, 0));

/** Paso 1, con señal: pregunta a la nube quién es. No cambia nada en el teléfono. */
export async function consultarEntrada(backend: SyncBackend, email: string | null): Promise<Entrada> {
  const user_id = await backend.getUserId();
  if (!user_id) return { estado: "sin_sesion" };
  const actual = getCuenta();
  if (actual && actual.user_id !== user_id) throw new Error(`Primero cierra la sesión de ${actual.email ?? "la otra cuenta"}.`);
  const acceso = await backend.miAcceso();
  if (!acceso) {
    const { superadmin, solicitud } = await backend.miRegistro();
    return superadmin ? { estado: "superadmin", admin: { user_id, email } } : { estado: "sin_hacienda", solicitud };
  }
  if (!acceso.activo) return acceso.suspendida ? { estado: "suspendida", hacienda: acceso.hacienda } : { estado: "desactivado" };
  return {
    estado: "listo",
    cuenta: { ...acceso, user_id, email, verificado_at: new Date().toISOString() },
    locales: await contarLocales(),
  };
}

/**
 * Paso 2: este teléfono pasa a trabajar con la cuenta. Después hay que recargar
 * la página. Los datos sin cuenta no se tocan, salvo que el dueño pida vincularlos.
 */
export async function activarCuenta(cuenta: Cuenta, opciones: { vincular: boolean; backend: SyncBackend }) {
  const actual = getCuenta();
  if (actual && actual.user_id !== cuenta.user_id) throw new Error("Primero cierra la sesión de la otra cuenta.");
  await limpiarRestos(); // si esta misma cuenta se cerró antes, que no reaparezcan datos viejos
  if (opciones.vincular) await vincularLocales(cuenta, opciones.backend);
  guardarCuenta(cuenta);
}

/**
 * Pasa los datos "Sin respaldo" a la base del dueño y los deja en cola para
 * subir. Primero baja lo que ya hay en la nube, para no duplicar ni pisar:
 * lo que ya está arriba solo se reemplaza si aquí tenía cambios sin subir.
 * Se puede repetir si se corta: hasta el final no se borra nada del origen.
 */
export async function vincularLocales(cuenta: Cuenta, backend: SyncBackend): Promise<number> {
  if (cuenta.rol !== "dueno") throw new Error("Solo el dueño puede vincular los datos de este teléfono.");
  return con(BASE_LOCAL, (origen) =>
    con(nombreBase(cuenta), async (destino) => {
      await descargarTodo(destino, backend, "dueno");

      // Las fotos, de una en una: son lo pesado
      for (const id of await origen.photos.toCollection().primaryKeys()) {
        const foto = await origen.photos.get(id);
        if (foto && !(await destino.photos.get(id))) 
          await destino.photos.put({ ...foto, blob: aGuardar(foto.blob), thumbnail: foto.thumbnail ? aGuardar(foto.thumbnail) : null });
      }

      const cola = await origen.sync_queue.toArray();
      const pendientes = new Set(cola.map((q) => `${q.table}/${q.record_id}`));
      const filas = new Map<SyncedTableName, Record<string, unknown>[]>();
      for (const t of SYNCED_TABLES) {
        const f = (await origen.table(t).toArray()) as Record<string, unknown>[];
        // Las madres antes que sus crías
        filas.set(t, f.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))));
      }

      let vinculados = 0;
      // Productos que en la nube tienen otro id: sus aplicaciones y precios usan ese
      const productos = new Map<string, string>();
      await destino.transaction("rw", [...SYNCED_TABLES.map((t) => destino.table(t)), destino.photos, destino.sync_queue], async () => {
        for (const [tabla, lista] of filas) {
          for (const original of lista) {
            const producto = productos.get(String(original.producto_id));
            const fila = producto ? { ...original, producto_id: producto } : original;
            const propio = String(fila.id);
            if ((await destino.table(tabla).get(propio)) && !pendientes.has(`${tabla}/${propio}`)) continue;
            const otra = await mismaClave(destino, tabla, fila);
            if (otra && tabla === "productos_salud") productos.set(propio, String(otra.id));
            if (otra && !masNueva(fila, otra)) continue;
            // Mismo día en la nube con otro id: se usa el de la nube
            const id = otra ? String(otra.id) : propio;
            await destino.table(tabla).put({ ...fila, id });

            const deEsta = (p: LocalPhoto) => p.table === tabla;
            await destino.photos.where("record_id").equals(propio).filter(deEsta).modify({ record_id: id });
            for (const p of await destino.photos.where("record_id").equals(id).filter(deEsta).toArray())
              if (!p.remote_path && !(await destino.sync_queue.where("photo_id").equals(p.id).count()))
                await enqueue(destino, "photo", tabla, id, p.id);
            await enqueue(destino, "upsert", tabla, id);
            vinculados++;
          }
        }
        for (const q of cola) if (q.op === "delete") await enqueue(destino, "delete", q.table, q.record_id);
      });

      // Ya están en la base del dueño: se vacía el origen para que no queden a la vista al cerrar sesión
      await origen.transaction("rw", origen.tables, async () => {
        for (const t of origen.tables) await t.clear();
      });
      return vinculados;
    }),
  );
}

export interface Pendientes {
  total: number;
  records: number;
  photos: number;
  errors: number;
}

/** Cambios que todavía no llegan a la nube. Consultar ANTES de cerrar sesión. */
export const revisarPendientes = (db: GanaderiaDB = getDB()): Promise<Pendientes> => getPendingSummary(db);

export class HayPendientesError extends Error {
  constructor(readonly pendientes: Pendientes) {
    super(`Hay ${pendientes.total} cambios sin subir. Si cierras sesión se pierden.`);
  }
}

/**
 * Cierra la sesión y borra de este teléfono todo lo de esa cuenta. Si hay
 * cambios sin subir se niega, salvo que la persona ya haya aceptado perderlos.
 * Después hay que recargar la página.
 */
export async function cerrarSesion({ perderPendientes = false } = {}, salir: () => Promise<void> = signOut) {
  const reanudar = await detenerSync();
  try {
    const cuenta = getCuenta();
    if (cuenta) {
      const nombre = nombreBase(cuenta);
      const pendientes = await con(nombre, revisarPendientes);
      if (pendientes.total > 0 && !perderPendientes) throw new HayPendientesError(pendientes);
      // Se anota antes de borrar: si la app se cierra a la mitad, termina al abrir
      setBasesPorBorrar([...new Set([...basesPorBorrar(), nombre])]);
      guardarCuenta(null);
    }
    // A la vez: con señal mala, avisar a la nube puede tardar y los datos no deben esperar.
    // Sin señal igual se borra la sesión de este teléfono.
    await Promise.all([limpiarRestos(), salir().catch(() => {})]);
  } finally {
    reanudar();
  }
}

/** Borra las bases de cuentas ya cerradas y lo que el navegador guardó de la nube. */
export async function limpiarRestos() {
  const nombres = basesPorBorrar();
  if (nombres.length === 0) return;
  for (const n of nombres) await Dexie.delete(n);
  if (typeof caches !== "undefined") await caches.delete("cross-origin");
  setBasesPorBorrar([]);
}
