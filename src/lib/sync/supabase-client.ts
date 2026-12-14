import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Nombre del bucket de Storage creado en supabase/schema.sql */
export const PHOTO_BUCKET = "fotos";

let client: SupabaseClient | null | undefined;

/**
 * Llave pública del proyecto. Supabase cambió el nombre: ahora es la
 * "publishable key" (sb_publishable_...) y la vieja "anon key" se retira
 * en 2027. Se acepta cualquiera de las dos para no romper .env antiguos.
 * Ojo: Next solo incrusta variables NEXT_PUBLIC_ escritas literalmente.
 */
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Cliente de Supabase para el navegador. Devuelve null si faltan las
 * variables de entorno: la app sigue funcionando 100% local y la cola
 * simplemente espera hasta que se configure.
 */
export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client;
  client = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
  return client;
}

export const isSupabaseConfigured = () => Boolean(SUPABASE_URL && SUPABASE_KEY);
