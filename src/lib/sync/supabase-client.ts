import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Nombre del bucket de Storage creado en supabase/schema.sql */
export const PHOTO_BUCKET = "fotos";

let client: SupabaseClient | null | undefined;

/**
 * Cliente de Supabase para el navegador. Devuelve null si faltan las
 * variables de entorno: la app sigue funcionando 100% local y la cola
 * simplemente espera hasta que se configure.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  client = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
  return client;
}

export const isSupabaseConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
