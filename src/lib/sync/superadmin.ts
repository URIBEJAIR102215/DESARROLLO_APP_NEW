/**
 * Lo que puede hacer el superadmin. Todo pasa por funciones de la nube que
 * comprueban por dentro quién llama. Ninguna devuelve ganado, fotos, leche ni dinero.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { nube, revisar } from "./empleados";
import type { Solicitud } from "./solicitud-hacienda";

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

/** Borra solo los de esta lista que sigan sin uso. Devuelve cuántos borró. */
export async function borrarCorreos(ids: string[], cliente?: SupabaseClient): Promise<number> {
  const { data, error } = await nube(cliente).rpc("admin_borrar_correos", { p_ids: ids });
  revisar(error);
  return Number(data ?? 0);
}
