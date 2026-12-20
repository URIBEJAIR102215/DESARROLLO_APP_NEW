/**
 * Empleados e invitaciones. Viven solo en la nube y solo el dueño los ve: los
 * permisos los comprueba Supabase (RLS y funciones), no esta pantalla.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase } from "./supabase-client";

export interface Empleado {
  user_id: string;
  nombre: string | null;
  activo: boolean;
  created_at: string;
}

export interface Invitacion {
  id: string;
  nombre: string | null;
  vence_at: string;
}

/** El código se ve una sola vez: la nube guarda únicamente su huella. */
export interface InvitacionNueva {
  id: string;
  codigo: string;
  vence_at: string;
}

function nube(cliente: SupabaseClient | null = getSupabase()): SupabaseClient {
  if (!cliente) throw new Error("La nube no está conectada todavía.");
  return cliente;
}

function revisar(error: { message: string } | null) {
  if (!error) return;
  throw new Error(/fetch|network|timeout/i.test(error.message) ? "No hay señal. Inténtalo otra vez." : error.message);
}

export async function listarEmpleados(cliente?: SupabaseClient): Promise<Empleado[]> {
  const { data, error } = await nube(cliente)
    .from("perfiles")
    .select("user_id,nombre,activo,created_at")
    .eq("rol", "empleado")
    .order("created_at");
  revisar(error);
  return (data ?? []) as Empleado[];
}

/** Códigos que todavía sirven. */
export async function listarInvitaciones(cliente?: SupabaseClient): Promise<Invitacion[]> {
  const { data, error } = await nube(cliente)
    .from("invitaciones_hacienda")
    .select("id,nombre,vence_at") // "select *" falla a propósito: la huella del código no se puede leer
    .is("usada_at", null)
    .is("revocada_at", null)
    .gt("vence_at", new Date().toISOString())
    .order("created_at");
  revisar(error);
  return (data ?? []) as Invitacion[];
}

export async function crearInvitacion(nombre: string, cliente?: SupabaseClient): Promise<InvitacionNueva> {
  if (!nombre.trim()) throw new Error("Escribe el nombre del empleado.");
  const { data, error } = await nube(cliente).rpc("crear_invitacion", { p_nombre: nombre.trim() });
  revisar(error);
  const fila = (data as InvitacionNueva[] | null)?.[0];
  if (!fila) throw new Error("La nube no devolvió el código. Inténtalo otra vez.");
  return fila;
}

export async function revocarInvitacion(id: string, cliente?: SupabaseClient) {
  const { data, error } = await nube(cliente)
    .from("invitaciones_hacienda")
    .update({ revocada_at: new Date().toISOString() })
    .eq("id", id)
    .is("usada_at", null)
    .select("id");
  revisar(error);
  if (!data?.length) throw new Error("Ese código ya se usó o ya no existe.");
}

/** activo = false le quita el acceso; su historial se conserva. */
export async function cambiarActivo(userId: string, activo: boolean, cliente?: SupabaseClient) {
  const { data, error } = await nube(cliente).from("perfiles").update({ activo }).eq("user_id", userId).select("user_id");
  revisar(error);
  // Si los permisos no dejan, Supabase no da error: simplemente no cambia ninguna fila
  if (!data?.length) throw new Error("No se pudo cambiar el acceso de esa persona.");
}

export async function resolverEnNube(id: string, aprobar: boolean, nota?: string | null, cliente?: SupabaseClient) {
  const { error } = await nube(cliente).rpc("resolver_solicitud_baja", {
    p_solicitud: id,
    p_aprobar: aprobar,
    p_nota: nota?.trim() || null,
    p_confirmar_borrado: aprobar, // la pantalla ya pidió confirmar el borrado
  });
  revisar(error);
}
