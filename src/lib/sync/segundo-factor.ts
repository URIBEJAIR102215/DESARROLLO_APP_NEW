/**
 * Segundo factor del superadmin: el código de 6 números de una app de autenticación
 * (TOTP). Supabase Auth guarda la clave y revisa el código; al acertar, la sesión sube a
 * "aal2". Quien exige ese nivel es la nube (private.exigir_superadmin), no esta pantalla.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { nube } from "./empleados";
import { mensajeAuth, type ErrorNube } from "./errores";

export type EstadoFactor =
  | { paso: "sin_sesion" }
  /** Todavía no tiene app de autenticación: hay que conectarla */
  | { paso: "crear" }
  /** Ya la tiene: falta el código de esta sesión */
  | { paso: "pedir"; id: string }
  | { paso: "listo" };

export interface FactorNuevo {
  id: string;
  /** Imagen (data:) del código QR */
  qr: string;
  /** Lo mismo para escribirlo a mano */
  secreto: string;
  /** Enlace otpauth:// que abre la app de autenticación de este mismo teléfono */
  enlace: string;
}

function revisar(error: ErrorNube | null) {
  if (!error) return;
  if (error.code === "mfa_verification_failed" || error.code === "mfa_challenge_expired")
    throw new Error("El código no es correcto o ya cambió. Escribe el que sale ahora en tu app.");
  throw new Error(mensajeAuth(error));
}

export async function estadoFactor(cliente?: SupabaseClient): Promise<EstadoFactor> {
  const { mfa } = nube(cliente).auth;
  const nivel = await mfa.getAuthenticatorAssuranceLevel();
  revisar(nivel.error);
  if (!nivel.data?.currentLevel) return { paso: "sin_sesion" };
  if (nivel.data.currentLevel === "aal2") return { paso: "listo" };
  // Se le pregunta a la nube: lo guardado en el teléfono puede ser viejo
  const factores = await mfa.listFactors();
  if (factores.error?.code === "session_not_found" || factores.error?.name === "AuthSessionMissingError") return { paso: "sin_sesion" };
  revisar(factores.error);
  const activo = factores.data?.totp[0];
  return activo ? { paso: "pedir", id: activo.id } : { paso: "crear" };
}

/** Empieza a conectar la app de autenticación. No vale hasta escribir el primer código. */
export async function crearFactor(cliente?: SupabaseClient): Promise<FactorNuevo> {
  const { mfa } = nube(cliente).auth;
  const { data: antes, error: alLeer } = await mfa.listFactors();
  revisar(alLeer);
  // Los intentos que quedaron a medias: con el mismo nombre no dejarían crear otro
  for (const f of antes?.all ?? [])
    if (f.factor_type === "totp" && f.status === "unverified") revisar((await mfa.unenroll({ factorId: f.id })).error);
  const { data, error } = await mfa.enroll({ factorType: "totp", friendlyName: "Mi Ganado", issuer: "Mi Ganado" });
  revisar(error);
  if (!data) throw new Error("La nube no devolvió el código QR. Inténtalo otra vez.");
  return { id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret, enlace: data.totp.uri };
}

export async function comprobarFactor(id: string, codigo: string, cliente?: SupabaseClient) {
  if (!/^\d{6}$/.test(codigo)) throw new Error("Escribe los 6 números que salen en tu app de autenticación.");
  const { error } = await nube(cliente).auth.mfa.challengeAndVerify({ factorId: id, code: codigo });
  revisar(error);
}
