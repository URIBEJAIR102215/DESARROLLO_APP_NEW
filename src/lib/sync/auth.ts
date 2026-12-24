"use client";

import { useEffect, useState } from "react";
import { limpiarCedula } from "@/lib/auth/cedula";
import { mensajeAuth, mensajeBase } from "./errores";
import { getSupabase } from "./supabase-client";

/** Cloudflare Turnstile es opcional: solo se usa si está esta variable. */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

/**
 * Código al correo: comprueba que el correo existe la primera vez y sirve para crear
 * otra contraseña. Lo de todos los días es entrarConClave. Se usa código y no "enlace mágico" porque en iPhone el enlace abre
 * Safari y no la app instalada.
 */
export async function sendLoginCode(email: string, captchaToken?: string | null) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  if (TURNSTILE_SITE_KEY && !captchaToken) throw new Error("Espera a que la casilla de verificación esté lista.");
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: true, ...(captchaToken ? { captchaToken } : {}) },
  });
  if (error) throw new Error(mensajeAuth(error));
}

export async function verifyLoginCode(email: string, code: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
  if (error) throw new Error(mensajeAuth(error));
}

/** Entrar con cédula o correo. La cédula la resuelve el servidor, sin decir de quién es. */
export async function entrarConClave(usuario: string, clave: string, captchaToken?: string | null) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  if (TURNSTILE_SITE_KEY && !captchaToken) throw new Error("Espera a que la casilla de verificación esté lista.");
  if (usuario.includes("@")) {
    const { error } = await supabase.auth.signInWithPassword({
      email: usuario.trim(),
      password: clave,
      options: captchaToken ? { captchaToken } : {},
    });
    if (error) throw new Error(mensajeAuth(error));
    return;
  }
  const { data, error } = await supabase.functions.invoke("entrar-con-cedula", {
    body: { cedula: limpiarCedula(usuario), clave, captcha: captchaToken ?? null },
  });
  if (error) throw new Error(error.name === "FunctionsFetchError" ? "No hay señal. Inténtalo otra vez." : "No se pudo entrar con la cédula. Prueba con tu correo.");
  if (data?.error) throw new Error(mensajeAuth({ message: "", code: data.error, status: data.status }));
  const { error: alAbrir } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
  if (alAbrir) throw new Error(mensajeAuth(alAbrir));
}

export interface DatosAcceso {
  cedula: string | null;
  tiene_clave: boolean;
}

/** Cédula de esta cuenta y si ya creó su contraseña. */
export async function misDatosAcceso(): Promise<DatosAcceso> {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { data, error } = await supabase.rpc("mis_datos_acceso");
  if (error) throw new Error(mensajeBase(error));
  return (data as DatosAcceso[] | null)?.[0] ?? { cedula: null, tiene_clave: false };
}

/** La cédula no se pudo guardar, pero la contraseña sí se puede crear para entrar con el correo. */
export class CedulaNoGuardada extends Error {}

/**
 * Guarda la cédula y la contraseña. Se llama justo después de escribir el código del correo.
 * Con `cedula` null crea solo la contraseña y no toca la cédula de nadie.
 */
export async function guardarDatosAcceso(cedula: string | null, clave: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  // La cédula primero: si ya es de otra cuenta, la contraseña no cambia
  if (cedula !== null) {
    const { data, error } = await supabase.rpc("guardar_cedula", { p_cedula: cedula });
    if (error) throw new Error(mensajeBase(error));
    if (data === "en_uso") throw new CedulaNoGuardada("Esa cédula ya está registrada con otro correo. Revísala o sigue solo con tu correo.");
    if (data === "muchos") throw new CedulaNoGuardada("Cambiaste la cédula muchas veces hoy. Prueba mañana o sigue solo con tu correo.");
  }
  const { error: alCambiar } = await supabase.auth.updateUser({ password: clave });
  // "same_password": eligió la que ya tenía, y sirve igual
  if (alCambiar && alCambiar.code !== "same_password") throw new Error(mensajeAuth(alCambiar));
  const { error: alAnotar } = await supabase.rpc("clave_creada");
  if (alAnotar) throw new Error(mensajeBase(alAnotar));
}

/** Cierra la sesión de ESTE teléfono. "local" la borra aquí aunque no haya señal. */
export async function signOut() {
  await getSupabase()?.auth.signOut({ scope: "local" });
}

/** Cierra la sesión de esta cuenta en todos los demás teléfonos (perdido, robado o prestado). Necesita señal. */
export async function cerrarOtrasSesiones() {
  const { error } = (await getSupabase()?.auth.signOut({ scope: "others" })) ?? { error: null };
  if (error) throw new Error(mensajeBase(error));
}

/** Une la cuenta a la hacienda que la invitó. El servidor siempre le da el rol de empleado. */
export async function aceptarInvitacion(codigo: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { error } = await supabase.rpc("aceptar_invitacion", { p_codigo: codigo });
  // Los errores propios del canje ("ya se usó o venció") ya vienen claros
  if (error) throw new Error(mensajeBase(error));
}

/** Correo de la sesión actual (null si no hay). Se actualiza solo. */
export function useSessionEmail(): { email: string | null; ready: boolean } {
  // Sin Supabase configurado no hay nada que esperar: listo desde el inicio
  const [state, setState] = useState<{ email: string | null; ready: boolean }>(() => ({
    email: null,
    ready: !getSupabase(),
  }));
  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setState({ email: data.session?.user.email ?? null, ready: true }));
    const { data } = supabase.auth.onAuthStateChange((_e, session) =>
      setState({ email: session?.user.email ?? null, ready: true }),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  return state;
}
