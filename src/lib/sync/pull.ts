/**
 * Descarga desde la nube. Cada tabla recuerda hasta dónde bajó y la próxima
 * vez pide solo lo nuevo. Nunca pisa algo que este teléfono no ha subido.
 */
import type { Rol } from "@/lib/auth/session";
import { quitar, quitarAnimal } from "@/lib/db/borrar";
import type { GanaderiaDB } from "@/lib/db/dexie";
import { enqueue } from "@/lib/db/repository";
import {
  FINANCIERAS_SOLO_LECTURA,
  SYNCED_TABLES,
  TABLAS_FINANCIERAS,
  TABLAS_OPERATIVAS,
  type SyncedTableName,
} from "@/lib/db/types";
import type { SyncBackend } from "./sync-engine";

type Fila = Record<string, unknown>;

/** Punto desde el que se descarga: hora del servidor y, si empatan, el id. */
export interface Marca {
  hora: string;
  id: string;
}

export const FILAS_POR_PAGINA = 500;
const ID_CERO = "00000000-0000-0000-0000-000000000000";
/** Se vuelve a pedir un poco hacia atrás, por si algo terminó de guardarse tarde en el servidor. */
const MARGEN_MS = 2 * 60_000;

/** Columnas que ordenan la descarga de cada tabla. */
export function columnasDe(tabla: string): { hora: string; id: string } {
  if (tabla === "registros_borrados") return { hora: "borrado_at", id: "registro_id" };
  return { hora: "server_updated_at", id: tabla === "costos_salud" ? "health_record_id" : "id" };
}

/** Datos que no se pueden repetir en la nube aunque el id sea distinto (dos teléfonos, mismo día). */
const CLAVE_UNICA: Partial<Record<string, string[]>> = {
  registros_leche: ["fecha"],
  precios_leche: ["vigente_desde"],
  precios_productos_salud: ["producto_id", "vigente_desde"],
  // El mismo producto creado en dos teléfonos sin señal (el primero es un índice de Dexie)
  productos_salud: ["categoria", "nombre"],
};

/** Igual que el índice único de la nube: el nombre no distingue mayúsculas ni espacios a los lados. */
const valorClave = (campo: string, v: unknown) => (campo === "nombre" ? String(v).trim().toLowerCase() : v);

/** Fila local con la misma clave única pero otro id. */
export async function mismaClave(db: GanaderiaDB, tabla: string, fila: Fila): Promise<Fila | undefined> {
  const clave = CLAVE_UNICA[tabla];
  if (!clave) return undefined;
  return db
    .table<Fila>(tabla)
    .where(clave[0])
    .equals(fila[clave[0]] as string)
    .filter((f) => f.id !== fila.id && clave.every((c) => valorClave(c, f[c]) === valorClave(c, fila[c])))
    .first();
}

export const masNueva = (a: Fila, b: Fila) => Date.parse(String(a.updated_at)) > Date.parse(String(b.updated_at));

const enCola = (db: GanaderiaDB, tabla: string, id: string) => db.sync_queue.where("[table+record_id]").equals([tabla, id]);

/**
 * Dos teléfonos crearon el mismo producto y queda uno solo: lo que usaba el id
 * viejo pasa al nuevo. Si no, la nube rechazaría esos registros para siempre.
 */
async function cambiarProducto(db: GanaderiaDB, viejo: string, nuevo: string) {
  for (const p of await db.precios_productos_salud.where("producto_id").equals(viejo).toArray()) {
    const fila = { ...p, producto_id: nuevo };
    // El nuevo ya tiene precio de ese día: sobra el otro
    if (await mismaClave(db, "precios_productos_salud", fila as unknown as Fila)) await quitar(db, "precios_productos_salud", p.id);
    else await db.precios_productos_salud.put(fila);
  }
  await db.health_records.where("producto_id").equals(viejo).modify({ producto_id: nuevo });
  await db.costos_salud.filter((c) => c.producto_id === viejo).modify({ producto_id: nuevo });
}

async function aplicarFila(db: GanaderiaDB, tabla: string, fila: Fila) {
  const id = String(fila[columnasDe(tabla).id]);
  if (tabla === "solicitudes_baja") {
    // Ya está en la nube y no se edita: lo pendiente de ella sobra
    await enCola(db, tabla, id).delete();
  } else if (await enCola(db, tabla, id).count()) {
    return; // hay un cambio local sin subir: ese gana
  }

  const otra = await mismaClave(db, tabla, fila);
  if (otra) {
    const otroId = String(otra.id);
    if (tabla === "productos_salud") await cambiarProducto(db, otroId, id);
    if ((await enCola(db, tabla, otroId).count()) && masNueva(otra, fila)) {
      // Lo de este teléfono es más nuevo: se queda, pero con el id de la nube
      await db.table(tabla).delete(otroId);
      await db.table(tabla).put({ ...otra, id, created_at: fila.created_at });
      await db.photos.where("record_id").equals(otroId).modify({ record_id: id });
      await enCola(db, tabla, otroId).filter((q) => q.op !== "photo").delete();
      await enCola(db, tabla, otroId).modify({ record_id: id });
      await enqueue(db, "upsert", tabla as SyncedTableName, id);
      return;
    }
    await quitar(db, tabla, otroId);
  }
  await db.table(tabla).put(fila);
}

/** Algo que el dueño borró en la nube se borra aquí, aunque tuviera cambios sin subir. */
async function aplicarBorrado(db: GanaderiaDB, fila: Fila) {
  const tabla = String(fila.tabla);
  const id = String(fila.registro_id);
  if (!(SYNCED_TABLES as string[]).includes(tabla)) return;
  await (tabla === "animals" ? quitarAnimal(db, id) : quitar(db, tabla, id));
}

async function bajarTabla(db: GanaderiaDB, backend: SyncBackend, tabla: string) {
  const col = columnasDe(tabla);
  const clave = `desde:${tabla}`;
  const ultima = (await db.meta.get(clave))?.value;
  let desde: Marca | null = ultima ? { hora: new Date(Date.parse(ultima) - MARGEN_MS).toISOString(), id: ID_CERO } : null;
  const local = tabla === "registros_borrados" ? [] : [db.table(tabla)];

  for (;;) {
    const filas = await backend.descargar(tabla, desde);
    if (filas.length === 0) return;
    const fin = filas[filas.length - 1];
    await db.transaction(
      "rw",
      [...new Set([...local, db.animals, db.weight_records, db.health_records, db.reproductive_events, db.expenses, db.costos_salud,
        ...SYNCED_TABLES.map((t) => db.table(t)), db.photos, db.sync_queue, db.meta])],
      async () => {
        for (const f of filas) await (tabla === "registros_borrados" ? aplicarBorrado(db, f) : aplicarFila(db, tabla, f));
        await db.meta.put({ key: clave, value: String(fin[col.hora]) });
      },
    );
    if (filas.length < FILAS_POR_PAGINA) return;
    desde = { hora: String(fin[col.hora]), id: String(fin[col.id]) };
  }
}

/** Los cierres se reabren borrándolos y la nube no avisa: son pocos, se bajan todos. */
async function bajarCierres(db: GanaderiaDB, backend: SyncBackend) {
  const todas: Fila[] = [];
  for (let desde: Marca | null = null; ; ) {
    const filas: Fila[] = await backend.descargar("finanzas_leche", desde);
    todas.push(...filas);
    if (filas.length < FILAS_POR_PAGINA) break;
    const fin = filas[filas.length - 1];
    desde = { hora: String(fin.server_updated_at), id: String(fin.id) };
  }
  await db.transaction("rw", db.finanzas_leche, async () => {
    await db.finanzas_leche.clear();
    await db.table("finanzas_leche").bulkPut(todas);
  });
}

/** Baja lo nuevo. A un empleado ni siquiera se le piden las tablas de dinero. */
export async function descargarTodo(db: GanaderiaDB, backend: SyncBackend, rol: Rol, seguir: () => void = () => {}) {
  const tablas: string[] = [...TABLAS_OPERATIVAS];
  if (rol === "dueno") tablas.push(...TABLAS_FINANCIERAS, "costos_salud");
  tablas.push("registros_borrados");
  for (const t of tablas) {
    seguir();
    await bajarTabla(db, backend, t);
  }
  if (rol === "dueno") await bajarCierres(db, backend);
}

/** Cuando un dueño pasa a ser empleado: fuera todo el dinero de este teléfono. */
export async function borrarFinanzas(db: GanaderiaDB) {
  const tablas = [...TABLAS_FINANCIERAS, ...FINANCIERAS_SOLO_LECTURA, "milk_records"];
  await db.transaction("rw", [...tablas.map((t) => db.table(t)), db.sync_queue, db.meta], async () => {
    for (const t of tablas) {
      await db.table(t).clear();
      await db.meta.delete(`desde:${t}`);
    }
    await db.sync_queue.filter((q) => tablas.includes(q.table)).delete();
  });
}
