/**
 * Utilidades de fechas. Regla de las 3 fechas:
 *  - event_date     → cuándo pasó de verdad (editable, puede ser pasada)
 *  - created_at     → cuándo se registró en la app (automática)
 *  - photo_taken_at → fecha EXIF de la foto, si la trae
 *
 * Las fechas "YYYY-MM-DD" se manejan en hora LOCAL del teléfono para
 * que un evento de las 22:00 no aparezca al día siguiente por UTC.
 */
import type { ISODate } from "@/lib/db/types";

const pad = (n: number) => String(n).padStart(2, "0");

/** Date → "YYYY-MM-DD" en hora local. */
export function toLocalISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM-DD" → Date a medianoche local. */
export function parseLocalISODate(s: ISODate): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export const todayISO = (): ISODate => toLocalISODate(new Date());

/**
 * Fecha por defecto del formulario: la de la foto (EXIF) si existe,
 * si no, hoy. El usuario siempre puede cambiarla.
 */
export function defaultEventDate(photoTakenAt?: Date | string | null): ISODate {
  if (photoTakenAt) {
    const d = typeof photoTakenAt === "string" ? new Date(photoTakenAt) : photoTakenAt;
    if (!Number.isNaN(d.getTime()) && d.getTime() <= Date.now()) return toLocalISODate(d);
  }
  return todayISO();
}

/** Suma días/meses/años a una fecha "YYYY-MM-DD". Para los botones rápidos del próximo control. */
export function addToISODate(date: ISODate, amount: { days?: number; months?: number; years?: number }): ISODate {
  const d = parseLocalISODate(date);
  const targetDay = d.getDate();
  if (amount.years || amount.months) {
    d.setDate(1);
    d.setFullYear(d.getFullYear() + (amount.years ?? 0));
    d.setMonth(d.getMonth() + (amount.months ?? 0));
    // Evita que 31/01 + 1 mes salte a marzo: se queda en el último día del mes
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(targetDay, lastDay));
  }
  if (amount.days) d.setDate(d.getDate() + amount.days);
  return toLocalISODate(d);
}

/** Días enteros entre dos fechas "YYYY-MM-DD" (b - a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = parseLocalISODate(b).getTime() - parseLocalISODate(a).getTime();
  return Math.round(ms / 86_400_000);
}

/** "13/12/2026" */
export function formatDateEC(date: ISODate | null | undefined): string {
  if (!date) return "—";
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

/** Edad legible a partir de la fecha de nacimiento: "2 años 3 meses", "5 meses", "12 días". */
export function formatAge(birthDate: ISODate | null | undefined, today: ISODate = todayISO()): string {
  if (!birthDate) return "Edad desconocida";
  const b = parseLocalISODate(birthDate);
  const t = parseLocalISODate(today);
  if (b > t) return "Fecha futura";
  let months = (t.getFullYear() - b.getFullYear()) * 12 + (t.getMonth() - b.getMonth());
  if (t.getDate() < b.getDate()) months--;
  if (months < 1) {
    const days = daysBetween(birthDate, today);
    return `${days} ${days === 1 ? "día" : "días"}`;
  }
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const y = years ? `${years} ${years === 1 ? "año" : "años"}` : "";
  const m = rest ? `${rest} ${rest === 1 ? "mes" : "meses"}` : "";
  return [y, m].filter(Boolean).join(" ");
}
