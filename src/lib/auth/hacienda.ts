/** Nombre de la hacienda: lo pone y lo cambia solo el dueño (en la nube lo exige RLS). */
import { mensajeBase } from "@/lib/sync/errores";
import { getSupabase } from "@/lib/sync/supabase-client";
import { detenerSync } from "@/lib/sync/sync-engine";
import { getCuenta, guardarCuenta, type Cuenta } from "./session";

const MAX = 60;
const limpio = (t: string) => t.trim().replace(/\s+/g, " ");
/** Textos de ejemplo que quedaron al crear la cuenta en el SQL Editor: no son un nombre. */
const DE_EJEMPLO = ["nombre de tu hacienda", "nombre de la hacienda"];

/** Nombre para mostrar, o null si todavía no tiene uno de verdad. */
export function nombreHacienda(nombre: string | null | undefined): string | null {
  const n = limpio(nombre ?? "");
  return n && !DE_EJEMPLO.includes(n.toLocaleLowerCase("es")) ? n : null;
}

/** Hay que preguntarle al dueño cómo se llama su hacienda. */
export const faltaNombre = (c: Cuenta | null) => !!c && c.activo && c.rol === "dueno" && !nombreHacienda(c.hacienda);

export function validarNombre(texto: string): string {
  const n = nombreHacienda(texto);
  if (!n || n.length < 2) throw new Error("Escribe el nombre de tu hacienda.");
  if (n.length > MAX) throw new Error(`El nombre es muy largo: máximo ${MAX} letras.`);
  return n;
}

async function enviarANube(haciendaId: string, nombre: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase no está configurado");
  const { data, error } = await supabase.from("haciendas").update({ nombre }).eq("id", haciendaId).select("id");
  if (error) throw new Error(mensajeBase(error));
  // Sin permiso, RLS no da error: simplemente no cambia ninguna fila
  if (!data?.length) throw new Error("La nube no dio permiso para cambiar el nombre.");
}

/** Guarda el nombre en la nube y en este teléfono. Los empleados lo ven en su próxima sincronización. */
export async function guardarNombreHacienda(texto: string, enviar = enviarANube): Promise<string> {
  const nombre = validarNombre(texto);
  const cuenta = getCuenta();
  if (cuenta?.rol !== "dueno") throw new Error("Solo el dueño puede cambiar el nombre.");
  // Una sincronización a medias podría volver a poner el nombre anterior
  const reanudar = await detenerSync();
  try {
    await enviar(cuenta.hacienda_id, nombre);
    const actual = getCuenta();
    if (actual?.user_id === cuenta.user_id) guardarCuenta({ ...actual, hacienda: nombre });
  } finally {
    reanudar();
  }
  return nombre;
}
