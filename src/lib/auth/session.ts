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
}

export interface Cuenta extends Acceso {
  user_id: string;
  email: string | null;
  /** Última vez que la nube confirmó el rol */
  verificado_at: string;
}

const CUENTA = "mi-ganado:cuenta";
const POR_BORRAR = "mi-ganado:por-borrar";
const ROL_DEV = "mi-ganado:rol-dev";
const SIN_CUENTA = "mi-ganado:sin-cuenta";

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

/** La persona eligió usar la app sin entrar; se olvida al cerrar sesión. */
export const seguirSinCuenta = () => escribir(SIN_CUENTA, "1");
export const volverAPedirAcceso = () => escribir(SIN_CUENTA, null);

/** Qué se abre al entrar a la app. Es una guía para la persona: los permisos los pone la nube. */
export function getAcceso(): "abierto" | "entrar" | "desactivado" {
  if (!isSupabaseConfigured()) return "abierto";
  const cuenta = getCuenta();
  if (cuenta) return cuenta.activo ? "abierto" : "desactivado";
  return leer(SIN_CUENTA) ? "abierto" : "entrar";
}

export const useAcceso = () => useSyncExternalStore(suscribir, getAcceso, () => "abierto" as const);
export const useCuenta = () => useSyncExternalStore(suscribir, getCuenta, () => null);
export const useRol = () => useSyncExternalStore(suscribir, getRol, () => "dueno" as Rol);

/** Bases de cuentas cerradas que falta borrar (por si la app se cierra a la mitad). */
export const basesPorBorrar = (): string[] => JSON.parse(leer(POR_BORRAR) ?? "[]");
export const setBasesPorBorrar = (nombres: string[]) => escribir(POR_BORRAR, nombres.length ? JSON.stringify(nombres) : null);
