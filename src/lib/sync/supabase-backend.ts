import type { SupabaseClient } from "@supabase/supabase-js";
import type { Acceso } from "@/lib/auth/session";
import { columnasDe, FILAS_POR_PAGINA } from "./pull";
import { getSupabase, PHOTO_BUCKET } from "./supabase-client";
import { NetworkError, type SyncBackend } from "./sync-engine";

/** Distingue "no hay red" de un error real (validación, permisos...). */
function wrap(error: { message: string; name?: string } | null) {
  if (!error) return;
  if (error.name === "AuthRetryableFetchError" || /fetch|network|timeout/i.test(error.message)) throw new NetworkError(error.message);
  throw new Error(error.message);
}

/** Los llena o los calcula el servidor: se descargan, pero no se mandan. */
const DEL_SERVIDOR = ["hacienda_id", "registrado_por", "actualizado_por", "server_updated_at", "costo_ml"];
/** De una solicitud solo se manda el pedido; el resto lo decide el dueño. */
const DE_LA_RESPUESTA = ["estado", "nota_dueno", "animal_nombre", "creada_por", "resuelta_por", "resuelta_at"];

export function paraSubir(table: string, row: Record<string, unknown>) {
  const fuera = table === "solicitudes_baja" ? [...DEL_SERVIDOR, ...DE_LA_RESPUESTA] : DEL_SERVIDOR;
  return Object.fromEntries(Object.entries(row).filter(([k]) => !fuera.includes(k)));
}

/** Backend real de la sincronización, sobre Supabase. */
export function createSupabaseBackend(supabase: SupabaseClient | null = getSupabase()): SyncBackend | null {
  if (!supabase) return null;
  return {
    async getUserId() {
      const { data, error } = await supabase.auth.getSession();
      if (!data.session) wrap(error?.name === "AuthRetryableFetchError" ? error : null); // sin señal no es "sin sesión"
      return data.session?.user.id ?? null;
    },
    async miAcceso() {
      const { data, error } = await supabase.rpc("mi_acceso");
      wrap(error);
      return (data as Acceso[] | null)?.[0] ?? null;
    },
    async descargar(table, desde) {
      const { hora, id } = columnasDe(table);
      let q = supabase.from(table).select("*").order(hora).order(id).limit(FILAS_POR_PAGINA);
      if (desde) q = q.or(`${hora}.gt."${desde.hora}",and(${hora}.eq."${desde.hora}",${id}.gt.${desde.id})`);
      const { data, error } = await q;
      wrap(error);
      return (data ?? []) as Record<string, unknown>[];
    },
    async upsert(table, row) {
      // Una solicitud se crea una vez y no se edita: si ya llegó, no pasa nada
      const ignoreDuplicates = table === "solicitudes_baja";
      const { error } = await supabase.from(table).upsert(paraSubir(table, row), { onConflict: "id", ignoreDuplicates });
      wrap(error);
    },
    async remove(table, id) {
      const { error } = await supabase.from(table).delete().eq("id", id);
      wrap(error);
    },
    async uploadPhoto(path, blob) {
      const { error } = await supabase.storage
        .from(PHOTO_BUCKET)
        .upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" });
      wrap(error);
    },
  };
}
