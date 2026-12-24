import type { SupabaseClient } from "@supabase/supabase-js";
import type { Acceso } from "@/lib/auth/session";
import { esSinSenal, mensajeBase, type ErrorNube } from "./errores";
import { columnasDe, FILAS_POR_PAGINA } from "./pull";
import { getSupabase, PHOTO_BUCKET } from "./supabase-client";
import { aRegistro, type FilaRegistro } from "./solicitud-hacienda";
import { NetworkError, type SyncBackend } from "./sync-engine";

/** Distingue "no hay red" de un error real (validación, permisos...). */
function wrap(error: ErrorNube | null) {
  if (!error) return;
  if (esSinSenal(error)) throw new NetworkError(error.message);
  throw new Error(mensajeBase(error));
}

// La marca de descarga va dentro del filtro de texto de .or(): solo se acepta
// si tiene la forma esperada (fecha ISO y uuid), para que no cambie el filtro.
const FECHA = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}(:?\d{2})?)$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const marcaValida = (m: { hora: string; id: string }) => FECHA.test(m.hora) && UUID.test(m.id);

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
      if (!data.session) return null;
      // El teléfono guarda la sesión: se le pregunta a la nube si todavía vale (pudo cerrarse desde otro teléfono)
      const { data: actual, error: e } = await supabase.auth.getUser();
      if (e && (e.name === "AuthSessionMissingError" || e.code === "session_not_found" || e.code === "user_not_found")) return null;
      wrap(e);
      return actual.user?.id ?? null;
    },
    async miAcceso() {
      const { data, error } = await supabase.rpc("mi_acceso");
      wrap(error);
      return (data as Acceso[] | null)?.[0] ?? null;
    },
    async haciendaEliminada(id) {
      const { data, error } = await supabase.rpc("hacienda_eliminada", { p_hacienda: id });
      if (error && esSinSenal(error)) throw new NetworkError(error.message);
      return !error && data === true; // ante la duda no se le dice a nadie que perdió su hacienda
    },
    async miRegistro() {
      const { data, error } = await supabase.rpc("mi_registro");
      wrap(error);
      return aRegistro((data as FilaRegistro[] | null)?.[0]);
    },
    async descargar(table, desde) {
      const { hora, id } = columnasDe(table);
      let q = supabase.from(table).select("*").order(hora).order(id).limit(FILAS_POR_PAGINA);
      if (desde && !marcaValida(desde)) throw new Error("La marca de descarga no es válida.");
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
    async leer(table, id) {
      const { data, error } = await supabase.from(table).select("*").eq("id", id).limit(1);
      wrap(error);
      return ((data ?? [])[0] as Record<string, unknown> | undefined) ?? null;
    },
    async actualizarSi(table, id, cambios, serverAt) {
      // Solo entra si nadie cambió la fila desde que se leyó
      const { data, error } = await supabase
        .from(table)
        .update(paraSubir(table, cambios))
        .eq("id", id)
        .eq("server_updated_at", serverAt)
        .select("*");
      wrap(error);
      return ((data ?? [])[0] as Record<string, unknown> | undefined) ?? null;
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
    async fotosSinUso() {
      const { data, error } = await supabase.rpc("fotos_sin_uso");
      wrap(error);
      return (data ?? []) as string[];
    },
    async borrarFotos(rutas) {
      const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(rutas);
      wrap(error);
    },
  };
}
