/**
 * Catálogo de productos de salud con memoria (productos_salud) y su precio
 * (precios_productos_salud, solo del dueño).
 *
 * Costo de una aplicación = precio del frasco ÷ ml del frasco × ml aplicados.
 * Si falta el precio o los ml, el costo queda en null ("Pendiente de precio"),
 * nunca en $0. Cada aplicación guarda una foto fija de los datos con que se
 * calculó (costos_salud), así un precio nuevo no cambia lo de antes.
 */
import { getRol } from "@/lib/auth/session";
import { getDB, type GanaderiaDB } from "./dexie";
import { patchRecord, saveRecord } from "./repository";
import type { CostoSalud, HealthCategory, HealthRecord, ISODate, PrecioProductoSalud, ProductoSalud } from "./types";

const clave = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleLowerCase("es");

/** null si falta algo o los ml son 0 (no se divide entre cero). */
export function costoAplicado(precioFrasco?: number | null, mlFrasco?: number | null, mlAplicados?: number | null): number | null {
  if (precioFrasco == null || !mlFrasco || !mlAplicados) return null;
  if (!(mlFrasco > 0) || !(mlAplicados > 0) || !(precioFrasco >= 0)) return null;
  return Math.round((precioFrasco / mlFrasco) * mlAplicados * 100) / 100;
}

export const productosDe = (categoria: HealthCategory, db: GanaderiaDB = getDB()) =>
  db.productos_salud.where("categoria").equals(categoria).filter((p) => p.activo !== false).sortBy("nombre");

export async function buscarProducto(nombre: string, categoria: HealthCategory, db: GanaderiaDB = getDB()) {
  const k = clave(nombre);
  if (!k) return undefined;
  return db.productos_salud.where("categoria").equals(categoria).filter((p) => clave(p.nombre) === k).first();
}

/** Lo busca por nombre; si no existe, lo agrega. Actualiza los ml del frasco si cambian. */
export async function productoPara(
  nombre: string,
  categoria: HealthCategory,
  mlFrasco: number | null,
  db: GanaderiaDB = getDB(),
): Promise<ProductoSalud> {
  const existente = await buscarProducto(nombre, categoria, db);
  if (existente) {
    if (mlFrasco && mlFrasco !== existente.ml_frasco)
      return patchRecord("productos_salud", existente.id, { ml_frasco: mlFrasco }, db) as Promise<ProductoSalud>;
    return existente;
  }
  return saveRecord(
    "productos_salud",
    { nombre: nombre.trim().replace(/\s+/g, " "), categoria, ml_frasco: mlFrasco, activo: true },
    db,
  );
}

/** Precio que valía ese día (o el último, si no se da fecha). Solo el dueño los tiene. */
export async function precioVigente(productoId: string, fecha?: ISODate, db: GanaderiaDB = getDB()) {
  if (getRol() !== "dueno") return undefined;
  const lista = await db.precios_productos_salud.where("producto_id").equals(productoId).toArray();
  return lista
    .filter((p) => !fecha || p.vigente_desde <= fecha)
    .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))[0];
}

/** Lo último que se aplicó de un producto (para sugerir la dosis). */
export async function ultimaAplicacion(productoId: string, db: GanaderiaDB = getDB()) {
  const usos = await db.health_records.where("producto_id").equals(productoId).toArray();
  return usos.sort((a, b) => b.event_date.localeCompare(a.event_date) || b.created_at.localeCompare(a.created_at))[0];
}

/** El último producto que se aplicó en esa categoría ("Repetir último producto"). */
export async function ultimoDeCategoria(categoria: HealthCategory, db: GanaderiaDB = getDB()): Promise<HealthRecord | undefined> {
  const filas = await db.health_records.where("category").equals(categoria).toArray();
  return filas.sort((a, b) => b.event_date.localeCompare(a.event_date) || b.created_at.localeCompare(a.created_at))[0];
}

/** Guarda el precio del frasco desde esa fecha (si ya había uno ese día, lo corrige). */
export async function guardarPrecio(
  productoId: string,
  precioFrasco: number,
  mlFrasco: number,
  desde: ISODate,
  db: GanaderiaDB = getDB(),
): Promise<PrecioProductoSalud> {
  if (getRol() !== "dueno") throw new Error("Solo el dueño registra precios.");
  if (!Number.isFinite(precioFrasco) || precioFrasco < 0) throw new Error("El precio del producto no es válido.");
  if (!(mlFrasco > 0)) throw new Error("Escribe los ml totales del producto.");
  return db.transaction("rw", [db.precios_productos_salud, db.health_records, db.costos_salud, db.sync_queue], async () => {
    const mismoDia = await db.precios_productos_salud
      .where("producto_id")
      .equals(productoId)
      .filter((p) => p.vigente_desde === desde)
      .first();
    const fila = await saveRecord(
      "precios_productos_salud",
      { ...mismoDia, producto_id: productoId, precio_frasco: precioFrasco, ml_frasco: mlFrasco, vigente_desde: desde },
      db,
    );
    // Completa las aplicaciones de ese producto que estaban pendientes de precio
    const pendientes = await db.health_records
      .where("producto_id")
      .equals(productoId)
      .filter((h) => !!h.dosis_ml && h.event_date >= desde)
      .toArray();
    for (const h of pendientes) if (!(await db.costos_salud.get(h.id))) await congelarCosto(h, db);
    return fila;
  });
}

/**
 * Foto fija del costo de una aplicación, en el teléfono del dueño. En la nube
 * la calcula el servidor con la misma fórmula y, al bajar, reemplaza esta.
 */
export async function congelarCosto(h: HealthRecord, db: GanaderiaDB = getDB()): Promise<CostoSalud | null> {
  if (getRol() !== "dueno" || !h.producto_id || !h.dosis_ml) return null;
  const precio = await precioVigente(h.producto_id, h.event_date, db);
  const total = costoAplicado(precio?.precio_frasco, precio?.ml_frasco, h.dosis_ml);
  if (!precio || total == null) return null;
  const fila: CostoSalud = {
    health_record_id: h.id,
    producto_id: h.producto_id,
    dosis_ml: h.dosis_ml,
    costo_ml: precio.precio_frasco / precio.ml_frasco,
    costo_total: total,
    precio_frasco: precio.precio_frasco,
    ml_frasco: precio.ml_frasco,
  };
  // Lo escribe el servidor: aquí no se encola para subir
  await db.costos_salud.put(fila);
  return fila;
}
