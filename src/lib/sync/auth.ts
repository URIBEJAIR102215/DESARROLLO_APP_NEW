"use client";

import { useEffect, useState } from "react";
import { mensajeAuth, mensajeBase } from "./errores";
import { getSupabase } from "./supabase-client";

/** Cloudflare Turnstile es opcional: solo se usa si está esta variable. */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

/**
 * Inicio de sesión con código de 6 dígitos al correo (sin contraseña).
 * Se usa código y no "enlace mágico" porque en iPhone el enlace abre
 * Safari y no la app instalada.
 */
export async function sendLoginCode(email: string, captchaToken?: string | null) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  if (TURNSTILE_SITE_KEY && !captchaToken) throw new Error("Marca la casilla de verificación antes de pedir el código.");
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
