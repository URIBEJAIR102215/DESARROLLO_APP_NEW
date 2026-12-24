/**
 * Leche de la finca: un registro por día con los litros y una foto de
 * evidencia (báscula o marca del tacho). El precio va en otra tabla que solo
 * tiene el dueño; aquí se juntan para mostrarlos. El precio se precarga con
 * el último que se usó, porque cambia más o menos cada semana.
 */
import { getRol } from "@/lib/auth/session";
import { todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, newId, saveRecord } from "./repository";
import type { ISODate, PrecioLeche, RegistroLeche } from "./types";

/** Un día de leche como lo usan la pantalla y el Excel: litros + precio de ese día. */
export interface MilkDay {
  id: string;
  record_date: ISODate;
  liters: number;
  /** null si no hay precio o si quien mira es un empleado */
  price_per_liter?: number | null;
  photo_url?: string | null;
  notes?: string | null;
}

export interface MilkInput {
  record_date: ISODate;
  liters: number;
  /** Vacío = no cambia el precio que ya regía ese día */
  price_per_liter?: number | null;
  photo?: ProcessedPhoto | null;
  /** Sin este dato se conservan las notas que ya tenía el día */
  notes?: string | null;
}

/** 6.75 → "$6,75" */
export const usd = (n: number) => n.toLocaleString("es-EC", { style: "currency", currency: "USD" });
/** 15.5 → "15,5" */
export const litros = (n: number) => n.toLocaleString("es-EC", { maximumFractionDigits: 2 });
/** 0.45 → "0,45", para ponerlo en un campo; sin dato → "" */
export const paraCampo = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

export function validateMilk(input: MilkInput, today: ISODate = todayISO()): string | null {
  if (!input.record_date) return "Elige el día.";
  if (input.record_date > today) return "El día no puede ser futuro.";
  if (!Number.isFinite(input.liters) || input.liters <= 0) return "Escribe cuántos litros salieron.";
  if (input.liters >= 100000) return "Revisa los litros: el número es demasiado grande.";
  if (input.price_per_liter != null && (!Number.isFinite(input.price_per_liter) || input.price_per_liter < 0))
    return "El precio no es válido.";
  if (input.price_per_liter != null && input.price_per_liter >= 10000) return "Revisa el precio: el número es demasiado grande.";
  return null;
}

/** Total del día en USD, redondeado a centavos. null si no hay precio. */
export function milkTotal(r: Pick<MilkDay, "liters" | "price_per_liter">): number | null {
  return r.price_per_liter == null ? null : Math.round(r.liters * r.price_per_liter * 100) / 100;
}

/** Precio que rige un día: el último con vigente_desde <= ese día. `precios` va en orden de fecha. */
export function precioVigente(precios: PrecioLeche[], fecha: ISODate): PrecioLeche | undefined {
  return precios.findLast((p) => p.vigente_desde <= fecha);
}

const leerPrecios = (db: GanaderiaDB) =>
  getRol() === "dueno" ? db.precios_leche.orderBy("vigente_desde").toArray() : Promise.resolve([]);

const aDia = (r: RegistroLeche, precios: PrecioLeche[]): MilkDay => ({
  id: r.id,
  record_date: r.fecha,
  liters: r.litros,
  price_per_liter: precioVigente(precios, r.fecha)?.precio_litro ?? null,
  photo_url: r.foto_url,
  notes: r.notas,
});

/** Todos los días registrados, del más viejo al más nuevo. */
export async function listMilk(db: GanaderiaDB = getDB()): Promise<MilkDay[]> {
  const [registros, precios] = await Promise.all([db.registros_leche.orderBy("fecha").toArray(), leerPrecios(db)]);
  return registros.map((r) => aDia(r, precios));
}

/** Registro de un día, si ya existe. */
export async function milkForDate(date: ISODate, db: GanaderiaDB = getDB()): Promise<MilkDay | undefined> {
  const [r, precios] = await Promise.all([db.registros_leche.where("fecha").equals(date).first(), leerPrecios(db)]);
  return r && aDia(r, precios);
}

/** Desde qué día rige el precio de una fecha (null si no hay precio). */
export async function vigenteDesde(date: ISODate, db: GanaderiaDB = getDB()): Promise<ISODate | null> {
  return date ? (precioVigente(await leerPrecios(db), date)?.vigente_desde ?? null) : null;
}

/** Último precio usado. */
export async function lastMilkPrice(db: GanaderiaDB = getDB()): Promise<number | null> {
  return (await leerPrecios(db)).at(-1)?.precio_litro ?? null;
}

/** El dueño pone el precio por litro: vale desde ese día hasta el siguiente cambio. */
export async function guardarPrecioLeche(desde: ISODate, valor: number, db: GanaderiaDB = getDB()): Promise<number> {
  if (!desde) throw new Error("Elige desde qué día vale.");
  if (desde > todayISO()) throw new Error("El día no puede ser futuro.");
  if (!Number.isFinite(valor) || valor <= 0) throw new Error("Escribe el precio por litro.");
  if (valor >= 10000) throw new Error("Revisa el precio: el número es demasiado grande.");
  const precio = Math.round(valor * 10000) / 10000;
  await db.transaction("rw", db.precios_leche, db.sync_queue, async () => {
    const precios = await leerPrecios(db);
    if (precioVigente(precios, desde)?.precio_litro === precio) return;
    const mismoDia = precios.find((p) => p.vigente_desde === desde);
    await saveRecord("precios_leche", { ...mismoDia, precio_litro: precio, vigente_desde: desde }, db);
  });
  return precio;
}

/**
 * Pone el precio de UN día. Como cada precio vale "desde" su fecha, al corregir
 * un día pasado se fija también el precio que ya tenía el siguiente día
 * registrado: así la corrección no cambia el dinero de los demás días.
 */
async function ponerPrecio(fecha: ISODate, valor: number, db: GanaderiaDB) {
  const precio = Math.round(valor * 10000) / 10000;
  const precios = await leerPrecios(db);
  if (precioVigente(precios, fecha)?.precio_litro === precio) return;

  const siguiente = await db.registros_leche.where("fecha").above(fecha).first();
  const antes = siguiente && precioVigente(precios, siguiente.fecha);
  const mismoDia = precios.find((p) => p.vigente_desde === fecha);
  await saveRecord("precios_leche", { ...mismoDia, precio_litro: precio, vigente_desde: fecha }, db);
  if (siguiente && antes && antes.vigente_desde <= fecha)
    await saveRecord("precios_leche", { precio_litro: antes.precio_litro, vigente_desde: siguiente.fecha }, db);
}

/**
 * Guarda los litros de un día. Si ese día ya tenía registro, lo reemplaza
 * (se conserva su foto si no se toma otra).
 */
export async function saveMilk(input: MilkInput, db: GanaderiaDB = getDB()): Promise<MilkDay> {
  const error = validateMilk(input);
  if (error) throw new Error(error);

  // Todo o nada: litros, foto y precio
  await db.transaction("rw", [db.registros_leche, db.precios_leche, db.photos, db.sync_queue], async () => {
    const existing = await db.registros_leche.where("fecha").equals(input.record_date).first();
    const id = existing?.id ?? newId();
    const foto: Pick<RegistroLeche, "foto_url" | "miniatura_url" | "foto_tomada_at"> = {
      foto_url: existing?.foto_url ?? null,
      miniatura_url: existing?.miniatura_url ?? null,
      foto_tomada_at: existing?.foto_tomada_at ?? null,
    };
    if (input.photo) {
      const ref = await attachPhoto(
        { table: "registros_leche", record_id: id, field: "foto_url", thumbnail_field: "miniatura_url", kind: "general", blob: input.photo.blob, thumbnail: input.photo.thumbnail },
        db,
      );
      foto.foto_url = ref.ref;
      foto.miniatura_url = ref.thumbnailRef;
      foto.foto_tomada_at = input.photo.takenAt?.toISOString() ?? null;
    }
    await saveRecord(
      "registros_leche",
      {
        id,
        created_at: existing?.created_at,
        fecha: input.record_date,
        litros: Math.round(input.liters * 100) / 100,
        ...foto,
        notas: input.notes === undefined ? (existing?.notas ?? null) : input.notes?.trim() || null,
      },
      db,
    );
    if (input.price_per_liter != null) await ponerPrecio(input.record_date, input.price_per_liter, db);
  });
  return (await milkForDate(input.record_date, db))!;
}
