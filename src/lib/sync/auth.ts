"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "./supabase-client";

/**
 * Inicio de sesión con código de 6 dígitos al correo (sin contraseña).
 * Se usa código y no "enlace mágico" porque en iPhone el enlace abre
 * Safari y no la app instalada.
 */
export async function sendLoginCode(email: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw new Error(error.message);
}

export async function verifyLoginCode(email: string, code: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
  if (error) throw new Error(error.message);
}

/** Cierra la sesión de ESTE teléfono. "local" la borra aquí aunque no haya señal. */
export async function signOut() {
  await getSupabase()?.auth.signOut({ scope: "local" });
}

/** Une la cuenta a la hacienda que la invitó. El servidor siempre le da el rol de empleado. */
export async function aceptarInvitacion(codigo: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { error } = await supabase.rpc("aceptar_invitacion", { p_codigo: codigo });
  if (error) throw new Error(error.message);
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
