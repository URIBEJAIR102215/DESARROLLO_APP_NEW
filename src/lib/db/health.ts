/**
 * Registro sanitario (desparasitación, vacunación, vitaminas, tratamiento).
 * Un mismo registro puede aplicarse a varios animales a la vez (modo grupo):
 * se crea una fila por animal con el mismo group_application_id.
 */
import { getRol } from "@/lib/auth/session";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { congelarCosto, guardarPrecio, productoPara } from "./productos";
import { attachPhoto, newId, patchRecord, saveRecord } from "./repository";
import type { HealthCategory, HealthRecord, ISODate } from "./types";

/** Lo que se anota del producto. Todo es opcional: sin precio el costo queda pendiente. */
export interface DatosProducto {
  ml_aplicados?: number | null;
  ml_frasco?: number | null;
  /** USD, frasco completo. Solo el dueño */
  precio_frasco?: number | null;
}

/** Categorías que usan el catálogo con memoria y el costo por ml. */
export const CON_CATALOGO: HealthCategory[] = ["desparasitacion", "vitaminas"];

export interface HealthInput {
  animalIds: string[];
  category: HealthCategory;
  product_name: string;
  batch_lot?: string | null;
  responsible?: string | null;
  withdrawal_days_milk?: number | null;
  withdrawal_days_meat?: number | null;
  /** Fecha real de aplicación (puede ser pasada) */
  event_date: ISODate;
  /** La pone el usuario; la app nunca la inventa */
  next_due_date?: ISODate | null;
  notes?: string | null;
  photo?: ProcessedPhoto | null;
  /** ml aplicados, ml del frasco y precio (este solo el dueño) */
  producto?: DatosProducto | null;
  /** Qué toca en el próximo control si es otra cosa (ej. la vitamina) */
  next_category?: HealthCategory | null;
}

export function validateHealth(input: HealthInput): string | null {
  if (input.animalIds.length === 0) return "Elige al menos un animal.";
  if (!input.product_name.trim()) return "Escribe el producto que se aplicó.";
  if (input.next_due_date && input.next_due_date < input.event_date)
    return "El próximo control no puede ser antes de la aplicación.";
  for (const d of [input.withdrawal_days_milk, input.withdrawal_days_meat])
    if (d != null && (!Number.isInteger(d) || d < 0)) return "Los días de retiro deben ser un número entero.";
  return validarProducto(input.producto);
}

export function validarProducto(d?: DatosProducto | null): string | null {
  if (!d) return null;
  const malo = (n?: number | null) => n != null && (!Number.isFinite(n) || n <= 0);
  if (malo(d.ml_aplicados)) return "Los ml aplicados deben ser un número mayor que 0.";
  if (malo(d.ml_frasco)) return "Los ml totales del producto deben ser un número mayor que 0.";
  if (d.precio_frasco != null && (!Number.isFinite(d.precio_frasco) || d.precio_frasco < 0)) return "El precio del producto no es válido.";
  if (d.precio_frasco != null && !d.ml_frasco) return "Para guardar el precio escribe también los ml totales del producto.";
  return null;
}

/**
 * Guarda el registro para cada animal. Además:
 *  - cierra (completed_at) los controles pendientes anteriores de la misma
 *    categoría, porque esta aplicación es justamente ese control;
 *  - en desparasitación y vitaminas, recuerda el producto y, si el dueño puso
 *    el precio, congela el costo de cada aplicación (ver productos.ts).
 */
export async function registerHealth(input: HealthInput, db: GanaderiaDB = getDB()): Promise<HealthRecord[]> {
  const error = validateHealth(input);
  if (error) throw new Error(error);

  // Antes de guardar nada, para no dejar el registro a medias
  if (input.producto?.precio_frasco != null && getRol() !== "dueno") throw new Error("Solo el dueño registra precios.");

  const datos = input.producto ?? {};
  let productoId: string | null = null;
  if (CON_CATALOGO.includes(input.category)) {
    const producto = await productoPara(input.product_name, input.category, datos.ml_frasco ?? null, db);
    productoId = producto.id;
    if (datos.precio_frasco != null && datos.ml_frasco)
      await guardarPrecio(producto.id, datos.precio_frasco, datos.ml_frasco, input.event_date, db);
  }

  const groupId = input.animalIds.length > 1 ? newId() : null;
  const now = new Date().toISOString();
  const saved: HealthRecord[] = [];

  for (const animalId of input.animalIds) {
    // Cierra los pendientes anteriores que esperaban justo esto (solo los
    // aplicados antes o el mismo día). Ej.: la vitamina cierra la 2.ª dosis
    // que dejó pendiente una desparasitación.
    const previous = await db.health_records
      .where("animal_id")
      .equals(animalId)
      .filter(
        (h) =>
          (h.next_category ?? h.category) === input.category &&
          !h.completed_at &&
          !!h.next_due_date &&
          h.event_date <= input.event_date,
      )
      .toArray();
    for (const p of previous) await patchRecord("health_records", p.id, { completed_at: now }, db);

    const id = newId();
    let photo_url: string | null = null;
    let thumbnail_url: string | null = null;
    if (input.photo) {
      // Una copia por registro: así cada fila sube con su propia ruta en la nube
      const ref = await attachPhoto(
        { table: "health_records", record_id: id, field: "photo_url", thumbnail_field: "thumbnail_url", kind: "general", blob: input.photo.blob, thumbnail: input.photo.thumbnail },
        db,
      );
      photo_url = ref.ref;
      thumbnail_url = ref.thumbnailRef;
    }

    const record = await saveRecord(
      "health_records",
      {
        id,
        animal_id: animalId,
        group_application_id: groupId,
        category: input.category,
        product_name: input.product_name.trim(),
        batch_lot: input.batch_lot?.trim() || null,
        responsible: input.responsible?.trim() || null,
        withdrawal_days_milk: input.withdrawal_days_milk ?? null,
        withdrawal_days_meat: input.withdrawal_days_meat ?? null,
        event_date: input.event_date,
        next_due_date: input.next_due_date ?? null,
        completed_at: null,
        photo_url,
        thumbnail_url,
        photo_taken_at: input.photo?.takenAt?.toISOString() ?? null,
        notes: input.notes?.trim() || null,
        next_category: input.next_due_date && input.next_category && input.next_category !== input.category ? input.next_category : null,
        producto_id: productoId,
        dosis_ml: productoId ? (datos.ml_aplicados ?? null) : null,
      },
      db,
    );
    saved.push(record);
    await congelarCosto(record, db);
  }
  return saved;
}

/** Botones rápidos del próximo control (los elige el usuario según la etiqueta o su veterinario). */
export const NEXT_DUE_PRESETS = [
  { key: "30d", label: "30 días", amount: { days: 30 } },
  { key: "3m", label: "3 meses", amount: { months: 3 } },
  { key: "9m", label: "9 meses", amount: { months: 9 } },
  { key: "1a", label: "1 año", amount: { years: 1 } },
] as const;

/**
 * Desparasitación y vitaminas van en un solo apartado porque casi siempre
 * se aplican juntas. También se pueden dar en 2 dosis: hoy el desparasitante
 * y unos días después la vitamina (queda como alerta hasta registrarla).
 */
export type DewormMode = "juntas" | "dosis" | "solo_desp" | "solo_vit";

export interface DewormInput extends Omit<HealthInput, "category" | "product_name" | "next_category" | "producto"> {
  mode: DewormMode;
  dewormer: string;
  vitamin: string;
  dewormerDatos?: DatosProducto | null;
  vitaminDatos?: DatosProducto | null;
  /** Solo en modo "dosis": cuándo toca la vitamina */
  second_dose_date?: ISODate | null;
}

export function validateDeworm(input: DewormInput): string | null {
  const needDewormer = input.mode !== "solo_vit";
  const needVitamin = input.mode === "juntas" || input.mode === "solo_vit";
  if (input.animalIds.length === 0) return "Elige al menos un animal.";
  if (needDewormer && !input.dewormer.trim()) return "Escribe el desparasitante que se aplicó.";
  if (needVitamin && !input.vitamin.trim()) return "Escribe la vitamina que se aplicó.";
  if (input.mode === "dosis") {
    if (!input.second_dose_date) return "Elige cuándo toca la vitamina.";
    if (input.second_dose_date <= input.event_date) return "La vitamina debe ir después del desparasitante.";
  }
  return (needDewormer ? validarProducto(input.dewormerDatos) : null) ?? (needVitamin ? validarProducto(input.vitaminDatos) : null);
}

export async function registerDeworm(input: DewormInput, db: GanaderiaDB = getDB()): Promise<HealthRecord[]> {
  const error = validateDeworm(input);
  if (error) throw new Error(error);
  const { mode, dewormer, vitamin, second_dose_date, dewormerDatos, vitaminDatos, ...common } = input;
  const conPrecio = dewormerDatos?.precio_frasco != null || vitaminDatos?.precio_frasco != null;
  if (conPrecio && getRol() !== "dueno") throw new Error("Solo el dueño registra precios.");

  if (mode === "solo_vit") return registerHealth({ ...common, category: "vitaminas", product_name: vitamin, producto: vitaminDatos }, db);
  if (mode === "solo_desp") return registerHealth({ ...common, category: "desparasitacion", product_name: dewormer, producto: dewormerDatos }, db);
  if (mode === "dosis") {
    const plan = `2.ª dosis: vitamina${vitamin.trim() ? ` ${vitamin.trim()}` : ""}`;
    return registerHealth(
      {
        ...common,
        category: "desparasitacion",
        product_name: dewormer,
        producto: dewormerDatos,
        next_due_date: second_dose_date,
        next_category: "vitaminas",
        notes: [plan, common.notes?.trim()].filter(Boolean).join(". "),
      },
      db,
    );
  }
  // Juntas: el próximo control va en la desparasitación; la vitamina queda
  // registrada el mismo día, con la misma foto y su propio producto.
  const a = await registerHealth({ ...common, category: "desparasitacion", product_name: dewormer, producto: dewormerDatos }, db);
  const b = await registerHealth(
    { ...common, category: "vitaminas", product_name: vitamin, producto: vitaminDatos, next_due_date: null },
    db,
  );
  return [...a, ...b];
}
