/**
 * Historial de cambios de la hacienda. Lo escribe la nube y solo lo lee el
 * dueño; nadie puede cambiarlo desde la app.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatDateEC, toLocalISODate } from "@/lib/dates/dates";
import { usd } from "@/lib/db/milk";
import { formatWeight } from "@/lib/units/weight";
import { nube, revisar } from "./empleados";
import { nombresCampos } from "./juntar";

type Valores = Record<string, unknown>;

export interface Cambio {
  id: number;
  tabla: string;
  /** Animal, producto o fecha, como se llamaba en ese momento */
  nombre: string | null;
  accion: "creo" | "cambio" | "borro";
  antes: Valores | null;
  despues: Valores | null;
  user_id: string | null;
  hecho_at: string;
}

export const CAMBIOS_POR_PAGINA = 30;

export async function leerHistorial({ animalId, antesDe }: { animalId?: string | null; antesDe?: number } = {}, cliente?: SupabaseClient): Promise<Cambio[]> {
  let q = nube(cliente)
    .from("historial")
    .select("id,tabla,nombre,accion,antes,despues,user_id,hecho_at")
    .order("id", { ascending: false })
    .limit(CAMBIOS_POR_PAGINA);
  if (animalId) q = q.eq("animal_id", animalId);
  if (antesDe) q = q.lt("id", antesDe);
  const { data, error } = await q;
  revisar(error);
  return (data ?? []) as Cambio[];
}

/** Nombre de cada persona de la hacienda, aunque esté desactivada. */
export async function leerPersonas(cliente?: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await nube(cliente).from("perfiles").select("user_id,nombre,rol");
  revisar(error);
  const filas = (data ?? []) as { user_id: string; nombre: string | null; rol: string }[];
  return new Map(filas.map((p) => [p.user_id, p.nombre ?? (p.rol === "dueno" ? "El dueño" : "Un colaborador")]));
}

const TABLA: Record<string, string> = {
  animals: "Animal", weight_records: "Peso", health_records: "Salud", reproductive_events: "Preñez", registros_leche: "Leche", expenses: "Gasto",
  precios_leche: "Precio de la leche", productos_salud: "Producto", precios_productos_salud: "Precio del producto",
};
const DINERO = ["amount", "precio_litro", "precio_frasco"];
/** De estos no se muestra el valor: es un código o la ruta de una foto. */
const SIN_VALOR = /(_id|_url)$/;

function valor(campo: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "vacío";
  if (typeof v === "boolean") return v ? "sí" : "no";
  if (DINERO.includes(campo)) return usd(Number(v));
  if (campo === "weight_kg") return formatWeight(Number(v));
  if (typeof v === "number") return v.toLocaleString("es-EC");
  const t = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return formatDateEC(t);
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) return formatDateEC(toLocalISODate(new Date(t)));
  return t.replaceAll("_", " ");
}

/** Título y detalle de un cambio, para leerlo sin saber de tablas. */
export function describir(c: Cambio): { titulo: string; detalle: string[] } {
  const fecha = c.nombre && /^\d{4}-\d{2}-\d{2}$/.test(c.nombre) ? formatDateEC(c.nombre) : c.nombre;
  const titulo = [TABLA[c.tabla] ?? "Registro", fecha].filter(Boolean).join(": ");
  if (c.accion !== "cambio") return { titulo, detalle: [] };
  const detalle = Object.keys(c.despues ?? {}).map((k) => {
    const nombre = nombresCampos([k]);
    // bull_name_or_id es texto que escribió la persona, no un código
    if (SIN_VALOR.test(k) && k !== "bull_name_or_id") return `Cambió: ${nombre}`;
    return `${nombre[0].toUpperCase()}${nombre.slice(1)}: ${valor(k, c.antes?.[k])} → ${valor(k, c.despues?.[k])}`;
  });
  return { titulo, detalle: [...new Set(detalle)] };
}
