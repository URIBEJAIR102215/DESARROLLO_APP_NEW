/**
 * Quiénes aparecen en Preñez.
 * Si hay fecha de nacimiento (exacta o aproximada) manda la edad; si no, la
 * categoría: una "vaca" o un "toro" registrado sin fecha se toma como adulto.
 */
import { parseLocalISODate, todayISO } from "@/lib/dates/dates";
import type { Animal, ISODate } from "@/lib/db/types";

/** Edad mínima de una hembra para registrarle una monta. Cámbiala aquí. */
export const EDAD_MIN_HEMBRA_MESES = 15;
/** Edad mínima de un toro para la monta natural. Cámbiala aquí. */
export const EDAD_MIN_TORO_MESES = 14;

/** Meses cumplidos entre la fecha de nacimiento y hoy. */
export function mesesCumplidos(birth: ISODate, today: ISODate = todayISO()): number {
  const b = parseLocalISODate(birth);
  const t = parseLocalISODate(today);
  let m = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
  if (t.getDate() < b.getDate()) m -= 1;
  return m;
}

type Datos = Pick<Animal, "status" | "sex" | "category" | "birth_date">;

const esHembra = (a: Datos) => a.sex === "hembra" || a.category === "vaca";
const esMacho = (a: Datos) => a.sex === "macho" || a.category === "toro";

export function hembraReproductiva(a: Datos, today: ISODate = todayISO()): boolean {
  if (a.status !== "activo" || !esHembra(a)) return false;
  if (a.birth_date) return mesesCumplidos(a.birth_date, today) >= EDAD_MIN_HEMBRA_MESES;
  return a.category === "vaca";
}

export function toroElegible(a: Datos, today: ISODate = todayISO()): boolean {
  if (a.status !== "activo" || !esMacho(a)) return false;
  if (a.birth_date) return mesesCumplidos(a.birth_date, today) >= EDAD_MIN_TORO_MESES;
  return a.category === "toro";
}
