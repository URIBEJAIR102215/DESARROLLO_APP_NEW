/**
 * Solicitud para ser dueño: la manda quien entró con su correo y no está en
 * ninguna hacienda. La acepta o rechaza el superadmin (ver superadmin.ts).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { validarNombre } from "@/lib/auth/hacienda";
import { nube, revisar } from "./empleados";

export type EstadoSolicitud = "pendiente" | "aprobada" | "rechazada";

export interface Solicitud {
  estado: EstadoSolicitud;
  nombre: string;
  hacienda: string;
  telefono: string;
  /** Por qué se rechazó */
  motivo: string | null;
  enviada_at: string;
}

export interface Registro {
  superadmin: boolean;
  /** La última que mandó, o null si nunca pidió */
  solicitud: Solicitud | null;
}

/** Lo que responde mi_registro() de supabase/schema.sql: sin solicitud, todo lo demás viene en null. */
export type FilaRegistro = { superadmin: boolean } & { [K in keyof Solicitud]: Solicitud[K] | null };

export function aRegistro(fila: FilaRegistro | undefined): Registro {
  if (!fila) return { superadmin: false, solicitud: null };
  const { superadmin, ...s } = fila;
  return { superadmin, solicitud: s.estado ? (s as Solicitud) : null };
}

/** Revisa los datos antes de mandarlos. La nube los vuelve a revisar. */
export function validarSolicitud(d: { nombre: string; hacienda: string; telefono: string }) {
  const nombre = d.nombre.trim().replace(/\s+/g, " ");
  if (nombre.length < 2) throw new Error("Escribe tu nombre.");
  if (nombre.length > 80) throw new Error("Tu nombre es muy largo: máximo 80 letras.");
  const hacienda = validarNombre(d.hacienda);
  const telefono = d.telefono.replace(/[\s().-]/g, "");
  if (!/^\+?\d{7,15}$/.test(telefono)) throw new Error("Revisa el teléfono: solo números, por ejemplo 0991234567.");
  return { nombre, hacienda, telefono };
}

export async function solicitarHacienda(d: { nombre: string; hacienda: string; telefono: string }, cliente?: SupabaseClient) {
  const v = validarSolicitud(d);
  const { error } = await nube(cliente).rpc("solicitar_hacienda", { p_nombre: v.nombre, p_hacienda: v.hacienda, p_telefono: v.telefono });
  revisar(error);
}
