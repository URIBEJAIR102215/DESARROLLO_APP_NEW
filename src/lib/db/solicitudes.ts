/**
 * Solicitudes de baja: el empleado avisa que un animal murió, se vendió o se
 * registró por error, y el dueño decide. Se pueden crear sin señal.
 */
import { todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { getDB, type GanaderiaDB } from "./dexie";
import { attachPhoto, newId, saveRecord } from "./repository";
import type { ISODate, MotivoBaja, SolicitudBaja } from "./types";

export type EstadoSolicitud = "por_subir" | "en_revision" | "aprobada" | "rechazada";

export const ESTADO_LABEL: Record<EstadoSolicitud, string> = {
  por_subir: "Pendiente de subir",
  en_revision: "En revisión",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

export const MOTIVO_LABEL: Record<MotivoBaja, string> = {
  fallecimiento: "Murió",
  venta: "Venta",
  error_registro: "Error de registro",
};

export interface SolicitudVista extends SolicitudBaja {
  estadoVisible: EstadoSolicitud;
  /** Por qué falló la última subida, si falló */
  error: string | null;
}

export interface NuevaSolicitud {
  animalId: string;
  motivo: MotivoBaja;
  fecha: ISODate;
  nota?: string | null;
  photo?: ProcessedPhoto | null;
}

export async function crearSolicitud(input: NuevaSolicitud, db: GanaderiaDB = getDB()): Promise<SolicitudBaja> {
  if (!input.fecha) throw new Error("Elige la fecha.");
  if (input.fecha > todayISO()) throw new Error("La fecha no puede ser futura.");

  // Todo o nada; además evita dos solicitudes si se toca dos veces el botón
  return db.transaction("rw", [db.animals, db.solicitudes_baja, db.photos, db.sync_queue], async () => {
    const animal = await db.animals.get(input.animalId);
    if (!animal) throw new Error("No existe el animal.");
    if (animal.status !== "activo") throw new Error("Este animal ya está dado de baja.");
    const abierta = await db.solicitudes_baja
      .where("animal_id")
      .equals(animal.id)
      .filter((s) => s.estado === "pendiente")
      .first();
    if (abierta) throw new Error("Este animal ya tiene una solicitud pendiente.");

    const id = newId();
    const foto = input.photo
      ? await attachPhoto(
          { table: "solicitudes_baja", record_id: id, field: "foto_url", thumbnail_field: "miniatura_url", kind: "general", blob: input.photo.blob, thumbnail: input.photo.thumbnail },
          db,
        )
      : null;
    return saveRecord(
      "solicitudes_baja",
      {
        id,
        animal_id: animal.id,
        animal_nombre: animal.name,
        motivo: input.motivo,
        fecha: input.fecha,
        nota: input.nota?.trim() || null,
        foto_url: foto?.ref ?? null,
        miniatura_url: foto?.thumbnailRef ?? null,
        estado: "pendiente",
      },
      db,
    );
  });
}

/** Solicitudes con su estado en palabras, la más nueva primero. */
export async function listarSolicitudes(animalId?: string, db: GanaderiaDB = getDB()): Promise<SolicitudVista[]> {
  const filas = animalId
    ? await db.solicitudes_baja.where("animal_id").equals(animalId).toArray()
    : await db.solicitudes_baja.toArray();
  const cola = new Map<string, string | null>();
  await db.sync_queue.filter((q) => q.table === "solicitudes_baja").each((q) => {
    cola.set(q.record_id, q.last_error ?? cola.get(q.record_id) ?? null);
  });
  return filas
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((s) => ({
      ...s,
      estadoVisible: s.estado !== "pendiente" ? s.estado : cola.has(s.id) ? "por_subir" : "en_revision",
      error: cola.get(s.id) ?? null,
    }));
}
