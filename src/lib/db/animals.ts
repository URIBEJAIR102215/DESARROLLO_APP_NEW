/**
 * Operaciones de ganado. Todo pasa por saveRecord/attachPhoto, así queda
 * en el teléfono y en la cola de sincronización.
 */
import { getRol } from "@/lib/auth/session";
import { formatAge, todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, igual, newId, patchRecord, saveRecord } from "./repository";
import type { Animal, AnimalCategory, AnimalStatus, ISODate } from "./types";

export interface NewAnimalInput {
  mode: Animal["origin"];
  name: string;
  category: AnimalCategory;
  sex?: "hembra" | "macho" | null;
  birth_date?: ISODate | null;
  nacimiento_aprox?: boolean;
  /** Por defecto "activo". Un empleado no puede registrar bajas. */
  status?: AnimalStatus;
  status_date?: ISODate | null;
  /** Solo dueño: se guarda como gasto del animal, nunca en la ficha */
  compra?: { precio: number; fecha: ISODate } | null;
  mother_id?: string | null;
  notes?: string | null;
  photo: ProcessedPhoto;
}

/**
 * Edita los datos básicos y, si llega, cambia la foto. `animal` es como estaba
 * al abrir el formulario: solo se guarda lo que la persona cambió, para no
 * deshacer lo que otro corrigió mientras tanto.
 */
export async function updateAnimal(
  animal: Animal,
  changes: Partial<Pick<Animal, "name" | "category" | "sex" | "birth_date" | "nacimiento_aprox" | "mother_id" | "notes">>,
  photo?: ProcessedPhoto | null,
  db: GanaderiaDB = getDB(),
) {
  const distintos = Object.fromEntries(
    Object.entries(changes).filter(([k, v]) => !igual(v, animal[k as keyof Animal])),
  ) as typeof changes;
  // La fecha y si es aproximada van juntas: una sin la otra diría algo falso
  if ("birth_date" in distintos || "nacimiento_aprox" in distintos)
    Object.assign(distintos, { birth_date: changes.birth_date, nacimiento_aprox: changes.nacimiento_aprox });
  return db.transaction("rw", db.animals, db.photos, db.sync_queue, async () => {
    const extra: Partial<Animal> = {};
    if (photo) {
      const p = await attachPhoto(
        { table: "animals", record_id: animal.id, field: "photo_url", thumbnail_field: "thumbnail_url", kind: "general", blob: photo.blob, thumbnail: photo.thumbnail },
        db,
      );
      extra.photo_url = p.ref;
      extra.thumbnail_url = p.thumbnailRef;
      extra.photo_taken_at = photo.takenAt?.toISOString() ?? null;
    }
    return patchRecord("animals", animal.id, { ...distintos, ...extra }, db);
  });
}

/**
 * Registra un animal. En modo "nacimiento" con madre elegida, además deja
 * el evento reproductivo "parto" en la madre (para su historial).
 */
export async function registerAnimal(input: NewAnimalInput, db: GanaderiaDB = getDB()): Promise<Animal> {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre es obligatorio");
  if (!input.photo) throw new Error("La foto es obligatoria");
  const dueno = getRol() === "dueno";
  const status = input.status ?? "activo";
  if (!dueno && status !== "activo") throw new Error("Solo el dueño puede registrar un animal dado de baja.");
  if (!dueno && input.compra) throw new Error("Solo el dueño maneja precios y gastos.");

  // Todo o nada: animal, foto, parto de la madre y compra
  return db.transaction("rw", [db.animals, db.photos, db.reproductive_events, db.expenses, db.sync_queue], async () => {
    const id = newId();
    const photo = await attachPhoto(
      {
        table: "animals",
        record_id: id,
        field: "photo_url",
        thumbnail_field: "thumbnail_url",
        kind: "general",
        blob: input.photo.blob,
        thumbnail: input.photo.thumbnail,
      },
      db,
    );
    const animal = await saveRecord(
      "animals",
      {
        id,
        name,
        category: input.category,
        sex: input.sex ?? null,
        origin: input.mode,
        birth_date: input.birth_date ?? null,
        nacimiento_aprox: Boolean(input.birth_date && input.nacimiento_aprox),
        mother_id: input.mother_id ?? null,
        photo_url: photo.ref,
        thumbnail_url: photo.thumbnailRef,
        photo_taken_at: input.photo.takenAt?.toISOString() ?? null,
        status,
        status_date: status === "activo" ? null : (input.status_date ?? null),
        notes: input.notes?.trim() || null,
      },
      db,
    );

    if (input.mode === "nacimiento" && input.mother_id && input.birth_date) {
      await saveRecord(
        "reproductive_events",
        { animal_id: input.mother_id, event_type: "parto", event_date: input.birth_date, calf_id: id, notes: null },
        db,
      );
    }
    if (input.compra) {
      await saveRecord(
        "expenses",
        { animal_id: id, health_record_id: null, category: "otro", amount: input.compra.precio, expense_date: input.compra.fecha, notes: "Compra del animal" },
        db,
      );
    }
    return animal;
  });
}

/** Venta, fallecimiento o salida. "activo" sirve para corregir una baja por error. */
export async function changeStatus(
  id: string,
  status: AnimalStatus,
  date: ISODate | null,
  notes?: string | null,
  db: GanaderiaDB = getDB(),
) {
  if (getRol() !== "dueno") throw new Error("Solo el dueño puede dar de baja. Envíale una solicitud.");
  if (status !== "activo" && !date) throw new Error("Elige la fecha.");
  if (date && date > todayISO()) throw new Error("La fecha no puede ser futura.");
  return db.transaction("rw", db.animals, db.sync_queue, async () => {
    const current = await db.animals.get(id);
    if (!current) throw new Error("No existe el animal");
    const extra = notes?.trim() ? `${current.notes ? `${current.notes}\n` : ""}${notes.trim()}` : current.notes;
    const activo = status === "activo";
    return patchRecord(
      "animals",
      id,
      { status, status_date: activo ? null : date, notes: extra ?? null, ...(activo && current.motivo_baja ? { motivo_baja: null } : {}) },
      db,
    );
  });
}

/** Edad para mostrar, con "Aprox." si no se sabe la fecha exacta. */
export function edadAnimal(a: Pick<Animal, "birth_date" | "nacimiento_aprox">) {
  return a.birth_date && a.nacimiento_aprox ? `Aprox. ${formatAge(a.birth_date)}` : formatAge(a.birth_date);
}

export const ORIGEN_LABEL: Record<Animal["origin"], string> = {
  nacimiento: "Nació en la finca",
  compra: "Compra",
  inventario: "Ya estaba en la finca",
};

export const CATEGORY_LABEL: Record<AnimalCategory, string> = { vaca: "Vaca", toro: "Toro", ternero: "Ternero" };
export const STATUS_LABEL: Record<AnimalStatus, string> = {
  activo: "Activo",
  vendido: "Vendido",
  fallecido: "Fallecido",
  salida: "Salida",
};

/** Posibles madres: vacas (activas o no, por si se registra un nacimiento pasado). */
export function isPossibleMother(a: Animal) {
  return a.category === "vaca" || (a.category === "ternero" && a.sex === "hembra");
}
