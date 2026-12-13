import { getSupabase, PHOTO_BUCKET } from "./supabase-client";
import { NetworkError, type SyncBackend } from "./sync-engine";

/** Distingue "no hay red" de un error real (validación, permisos...). */
function wrap(error: { message: string } | null) {
  if (!error) return;
  if (/fetch|network|Failed to fetch|timeout/i.test(error.message)) throw new NetworkError(error.message);
  throw new Error(error.message);
}

/** Backend real de la sincronización, sobre Supabase. */
export function createSupabaseBackend(): SyncBackend | null {
  const supabase = getSupabase();
  if (!supabase) return null;
  return {
    async getUserId() {
      const { data } = await supabase.auth.getSession();
      return data.session?.user.id ?? null;
    },
    async upsert(table, row) {
      const { error } = await supabase.from(table).upsert(row, { onConflict: "id" });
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
