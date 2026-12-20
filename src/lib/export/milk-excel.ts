/**
 * Excel de la leche: una hoja por mes ("Diciembre 2026", "Enero 2027"...),
 * con una fila por día y al final los totales del mes.
 */
import { formatDateEC, parseLocalISODate } from "@/lib/dates/dates";
import { milkTotal, type MilkDay } from "@/lib/db/milk";
import type { Sheet } from "./excel";

const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

/** "2026-12" → "Diciembre 2026" */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

const cents = (n: number) => Math.round(n * 100) / 100;

export interface MonthSummary {
  liters: number;
  money: number;
  days: number;
  /** Días con litros pero sin precio (su dinero no se puede sumar) */
  withoutPrice: number;
}

export function summarizeMonth(rows: MilkDay[]): MonthSummary {
  let liters = 0;
  let money = 0;
  let withoutPrice = 0;
  for (const r of rows) {
    liters += r.liters;
    const t = milkTotal(r);
    if (t == null) withoutPrice++;
    else money += t;
  }
  return { liters: cents(liters), money: cents(money), days: rows.length, withoutPrice };
}

/** conDinero = false: para un empleado, sin las columnas de precio ni total. */
export function buildMilkSheets(records: MilkDay[], conDinero = true): Sheet[] {
  const byMonth = new Map<string, MilkDay[]>();
  for (const r of [...records].sort((a, b) => a.record_date.localeCompare(b.record_date))) {
    const ym = r.record_date.slice(0, 7);
    byMonth.set(ym, [...(byMonth.get(ym) ?? []), r]);
  }
  return [...byMonth.entries()].map(([ym, rows]) => {
    const s = summarizeMonth(rows);
    return {
      name: monthLabel(ym),
      rows: [
        ...rows.map((r) => ({
          Fecha: formatDateEC(r.record_date),
          Día: WEEKDAYS[parseLocalISODate(r.record_date).getDay()],
          Litros: r.liters,
          ...(conDinero && { "Precio por litro (USD)": r.price_per_liter ?? null, "Total (USD)": milkTotal(r) }),
          Foto: r.photo_url ? "Sí" : "No",
          Notas: r.notes ?? null,
        })),
        {
          Fecha: "TOTAL DEL MES",
          Día: `${s.days} ${s.days === 1 ? "día" : "días"}`,
          Litros: s.liters,
          ...(conDinero && {
            "Precio por litro (USD)": s.liters > 0 && s.withoutPrice === 0 ? cents(s.money / s.liters) : null,
            "Total (USD)": s.money,
          }),
          Foto: null,
          Notas: conDinero && s.withoutPrice ? `${s.withoutPrice} ${s.withoutPrice === 1 ? "día" : "días"} sin precio` : null,
        },
      ],
    };
  });
}

export const milkFileName = (today: string) => `leche-${today}.xlsx`;
