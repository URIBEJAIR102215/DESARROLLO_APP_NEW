/**
 * Cuenta y rol guardados en el teléfono, para abrir la app sin señal.
 *
 * Esto decide qué se MUESTRA y qué se guarda aquí. La protección real está
 * en Supabase (RLS): cambiar este dato a mano no da acceso a nada en la nube.
 */
import { useSyncExternalStore } from "react";
import { isSupabaseConfigured } from "@/lib/sync/supabase-client";

export type Rol = "dueno" | "empleado";

/** Lo que responde la función mi_acceso() de supabase/schema.sql */
export interface Acceso {
  hacienda_id: string;
  hacienda: string | null;
  rol: Rol;
  nombre: string | null;
  activo: boolean;
  /** La suspendió el superadmin: no entra nadie de la hacienda (activo también es false) */
  suspendida?: boolean;
  /** El superadmin borró la hacienda entera: lo de este teléfono ya no se puede subir */
  eliminada?: boolean;
}

/** Cuenta que administra la app. No tiene hacienda ni datos guardados en el teléfono. */
export interface Superadmin {
  user_id: string;
  email: string | null;
}

export interface Cuenta extends Acceso {
  user_id: string;
  email: string | null;
  /** Última vez que la nube confirmó el rol */
  verificado_at: string;
  /** La nube dijo que esta sesión ya no vale (se cerró desde otro teléfono): hay que entrar otra vez */
  sesion_cerrada?: boolean;
}

const CUENTA = "mi-ganado:cuenta";
const SUPERADMIN = "mi-ganado:superadmin";
const POR_BORRAR = "mi-ganado:por-borrar";
const ROL_DEV = "mi-ganado:rol-dev";

/** Base sin cuenta: ahí están los datos "Sin respaldo" de siempre. */
export const BASE_LOCAL = "gestion-ganadera";

// Fuera del navegador (build y pruebas) se usa la memoria
const memoria = new Map<string, string>();
const leer = (k: string) => (typeof window === "undefined" ? (memoria.get(k) ?? null) : window.localStorage.getItem(k));
function escribir(k: string, v: string | null) {
  if (typeof window === "undefined") {
    if (v === null) memoria.delete(k);
    else memoria.set(k, v);
  } else if (v === null) window.localStorage.removeItem(k);
  else window.localStorage.setItem(k, v);
  oyentes.forEach((f) => f());
}

const oyentes = new Set<() => void>();
function suscribir(f: () => void) {
  oyentes.add(f);
  window.addEventListener("storage", f); // cambios desde otra pestaña
  return () => {
    oyentes.delete(f);
    window.removeEventListener("storage", f);
  };
}

let ultima: { texto: string | null; cuenta: Cuenta | null } = { texto: null, cuenta: null };

/** Cuenta con la que se trabaja en este teléfono (null = modo local). */
export function getCuenta(): Cuenta | null {
  const texto = leer(CUENTA);
  if (texto !== ultima.texto) {
    let cuenta: Cuenta | null = null;
    try {
      cuenta = texto ? (JSON.parse(texto) as Cuenta) : null;
    } catch {
      // dato dañado: se trata como si no hubiera cuenta
    }
    ultima = { texto, cuenta };
  }
  return ultima.cuenta;
}

let ultimoAdmin: { texto: string | null; admin: Superadmin | null } = { texto: null, admin: null };

/** Superadmin de este teléfono. Solo decide qué pantalla sale: cada acción la comprueba la nube. */
export function getSuperadmin(): Superadmin | null {
  const texto = leer(SUPERADMIN);
  if (texto !== ultimoAdmin.texto) {
    let admin: Superadmin | null = null;
    try {
      admin = texto ? (JSON.parse(texto) as Superadmin) : null;
    } catch {
      // dato dañado: vuelve a entrar con su correo
    }
    ultimoAdmin = { texto, admin };
  }
  return ultimoAdmin.admin;
}

export const guardarSuperadmin = (a: Superadmin | null) => escribir(SUPERADMIN, a && JSON.stringify(a));

export const guardarCuenta = (c: Cuenta | null) => escribir(CUENTA, c && JSON.stringify(c));

/**
 * Cada cuenta tiene su propia base en el teléfono. Así los datos de una nunca
 * se mezclan con los de otra y al cerrar sesión se borra solo la suya.
 */
export const nombreBase = (c: Pick<Cuenta, "user_id"> | null) => (c ? `${BASE_LOCAL}-${c.user_id}` : BASE_LOCAL);

/** El selector de rol existe solo en desarrollo (`npm run dev`) y sin Supabase. */
export const rolDevHabilitado = () => process.env.NODE_ENV === "development" && !isSupabaseConfigured();

/** Solo cambia lo que se ve: no borra ni mueve ningún dato. */
export function setRolDev(rol: Rol) {
  if (rolDevHabilitado()) escribir(ROL_DEV, rol);
}

/** Rol actual. Sin cuenta se trabaja como dueño de los datos de este teléfono. */
export function getRol(): Rol {
  const cuenta = getCuenta();
  if (cuenta) return cuenta.rol === "dueno" ? "dueno" : "empleado"; // ante la duda, el que ve menos
  return rolDevHabilitado() && leer(ROL_DEV) === "empleado" ? "empleado" : "dueno";
}

/** Qué se abre al entrar a la app: con la nube conectada, siempre hay que tener cuenta. Es una guía para la persona: los permisos los pone la nube. */
export function getAcceso(): "abierto" | "entrar" | "cerrada" | "desactivado" | "suspendida" | "eliminada" | "superadmin" {
  if (!isSupabaseConfigured()) return "abierto";
  const cuenta = getCuenta();
  if (cuenta) {
    if (cuenta.eliminada) return "eliminada";
    if (!cuenta.activo) return cuenta.suspendida ? "suspendida" : "desactivado";
    return cuenta.sesion_cerrada ? "cerrada" : "abierto";
  }
  return getSuperadmin() ? "superadmin" : "entrar";
}

export const useAcceso = () => useSyncExternalStore(suscribir, getAcceso, () => "abierto" as const);
export const useCuenta = () => useSyncExternalStore(suscribir, getCuenta, () => null);
export const useSuperadmin = () => useSyncExternalStore(suscribir, getSuperadmin, () => null);
export const useRol = () => useSyncExternalStore(suscribir, getRol, () => "dueno" as Rol);

/** Bases de cuentas cerradas que falta borrar (por si la app se cierra a la mitad). */
export function basesPorBorrar(): string[] {
  try {
    const lista: unknown = JSON.parse(leer(POR_BORRAR) ?? "[]");
    return Array.isArray(lista) ? lista : [];
  } catch {
    return []; // dato dañado: que no impida entrar
  }
}
export const setBasesPorBorrar = (nombres: string[]) => escribir(POR_BORRAR, nombres.length ? JSON.stringify(nombres) : null);
