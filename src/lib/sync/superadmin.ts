/**
 * Lo que puede hacer el superadmin. Todo pasa por funciones de la nube que
 * comprueban por dentro quién llama. Ninguna devuelve ganado, fotos, leche ni dinero.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { nube, revisar } from "./empleados";
import type { Solicitud } from "./solicitud-hacienda";
import { PHOTO_BUCKET } from "./supabase-client";

export interface SolicitudRecibida extends Solicitud {
  id: string;
  correo: string;
  resuelta_at: string | null;
}

export interface HaciendaResumen {
  id: string;
  nombre: string;
  dueno: string | null;
  correo: string | null;
  telefono: string | null;
  /** Solo los activos */
  empleados: number;
  creada_at: string;
  suspendida_at: string | null;
}

export interface CorreoSinUso {
  id: string;
  correo: string;
  /** false = pidió el código y nunca lo escribió */
  confirmado: boolean;
  creado_at: string;
}

async function lista<T>(funcion: string, cliente?: SupabaseClient): Promise<T[]> {
  const { data, error } = await nube(cliente).rpc(funcion);
  revisar(error);
  return (data ?? []) as T[];
}

export async function leerTodo(cliente?: SupabaseClient) {
  const [solicitudes, haciendas, correos] = await Promise.all([
    lista<SolicitudRecibida>("admin_solicitudes", cliente),
    lista<HaciendaResumen>("admin_haciendas", cliente),
    lista<CorreoSinUso>("admin_correos_sin_uso", cliente),
  ]);
  return { solicitudes, haciendas, correos };
}
export type DatosAdmin = Awaited<ReturnType<typeof leerTodo>>;

/** Aceptar crea la hacienda. Para rechazar hace falta un motivo: la persona lo lee. */
export async function resolverSolicitud(id: string, aprobar: boolean, motivo = "", cliente?: SupabaseClient) {
  if (!aprobar && !motivo.trim()) throw new Error("Escribe el motivo del rechazo.");
  const { error } = await nube(cliente).rpc("admin_resolver_solicitud", {
    p_solicitud: id,
    p_aprobar: aprobar,
    p_motivo: aprobar ? null : motivo.trim(),
  });
  revisar(error);
}

export async function suspenderHacienda(id: string, suspender: boolean, cliente?: SupabaseClient) {
  const { error } = await nube(cliente).rpc("admin_suspender_hacienda", { p_hacienda: id, p_suspender: suspender });
  revisar(error);
}

/** Para comparar lo que escribió la persona: no importan mayúsculas, tildes ni espacios de más. */
const simple = (t: string) =>
  t.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("es");
export const mismoNombre = (escrito: string, nombre: string) => simple(escrito) !== "" && simple(escrito) === simple(nombre);

/**
 * Borra la hacienda con todos sus datos y cuentas. NO SE PUEDE DESHACER. `escrito`
 * es el nombre que la persona escribió para confirmar.
 * Devuelve false si quedaron fotos por borrar (se cortó la señal): el panel sigue al abrirse.
 */
export async function eliminarHacienda(h: Pick<HaciendaResumen, "id" | "nombre">, escrito: string, cliente?: SupabaseClient): Promise<boolean> {
  if (!mismoNombre(escrito, h.nombre)) throw new Error("Escribe el nombre de la hacienda tal como sale arriba.");
  const { error } = await nube(cliente).rpc("admin_eliminar_hacienda", { p_hacienda: h.id, p_nombre: h.nombre });
  revisar(error);
  // Los datos ya se borraron: un fallo con las fotos no es un fallo de todo
  return borrarFotosEliminadas(cliente).catch(() => false);
}

/** Tandas de 100 fotos por vez */
const TANDAS = 50;

/** Borra de la nube las fotos de haciendas ya eliminadas. true = no queda ninguna. */
export async function borrarFotosEliminadas(cliente?: SupabaseClient): Promise<boolean> {
  for (let i = 0; i < TANDAS; i++) {
    const rutas = await lista<string>("admin_fotos_eliminadas", cliente);
    if (rutas.length === 0) return true;
    const { data, error } = await nube(cliente).storage.from(PHOTO_BUCKET).remove(rutas);
    revisar(error);
    if (!data?.length) return false; // Storage no da error si no borró nada
  }
  return false;
}

/** Borra solo los de esta lista que sigan sin uso. Devuelve cuántos borró. */
export async function borrarCorreos(ids: string[], cliente?: SupabaseClient): Promise<number> {
  const { data, error } = await nube(cliente).rpc("admin_borrar_correos", { p_ids: ids });
  revisar(error);
  return Number(data ?? 0);
}
