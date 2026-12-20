/**
 * Operaciones de ganado. Todo pasa por saveRecord/attachPhoto, así queda
 * en el teléfono y en la cola de sincronización.
 */
import { getRol } from "@/lib/auth/session";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, newId, patchRecord, saveRecord } from "./repository";
import type { Animal, AnimalCategory, AnimalStatus, ISODate } from "./types";

export interface NewAnimalInput {
  mode: "nacimiento" | "inventario";
  name: string;
  category: AnimalCategory;
  sex?: "hembra" | "macho" | null;
  birth_date?: ISODate | null;
  mother_id?: string | null;
  notes?: string | null;
  photo: ProcessedPhoto;
}

/** Edita los datos básicos y, si llega, cambia la foto. */
export async function updateAnimal(
  animal: Animal,
  changes: Partial<Pick<Animal, "name" | "category" | "sex" | "birth_date" | "mother_id" | "notes">>,
  photo?: ProcessedPhoto | null,
  db: GanaderiaDB = getDB(),
) {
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
  return patchRecord("animals", animal.id, { ...changes, ...extra }, db);
}

/**
 * Registra un animal. En modo "nacimiento" con madre elegida, además deja
 * el evento reproductivo "parto" en la madre (para su historial).
 */
export async function registerAnimal(input: NewAnimalInput, db: GanaderiaDB = getDB()): Promise<Animal> {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre es obligatorio");
  if (!input.photo) throw new Error("La foto es obligatoria");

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
      mother_id: input.mother_id ?? null,
      photo_url: photo.ref,
      thumbnail_url: photo.thumbnailRef,
      photo_taken_at: input.photo.takenAt?.toISOString() ?? null,
      status: "activo",
      status_date: null,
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
  return animal;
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
  const current = await db.animals.get(id);
  if (!current) throw new Error("No existe el animal");
  const extra = notes?.trim() ? `${current.notes ? `${current.notes}\n` : ""}${notes.trim()}` : current.notes;
  return patchRecord("animals", id, { status, status_date: status === "activo" ? null : date, notes: extra ?? null }, db);
}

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
