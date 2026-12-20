"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { formatDateEC, todayISO, toLocalISODate } from "@/lib/dates/dates";
import type { ISODate } from "@/lib/db/types";

export interface CalendarEvent {
  date: ISODate;
  kind: "salud" | "nacimiento" | "reproductivo";
  text: string;
  animal_id: string;
}

const KIND_DOT: Record<CalendarEvent["kind"], string> = {
  salud: "bg-alerta-500",
  nacimiento: "bg-sol-500",
  reproductivo: "bg-tierra-500",
};
const KIND_LABEL: Record<CalendarEvent["kind"], string> = {
  salud: "Control sanitario",
  nacimiento: "Nacimiento",
  reproductivo: "Reproductivo",
};
const WEEK = ["L", "M", "M", "J", "V", "S", "D"];
const monthName = new Intl.DateTimeFormat("es-EC", { month: "long", year: "numeric" });

/** Calendario mensual: puntos de color en los días con eventos; tocar un día los lista. */
export function FarmCalendar({ events }: { events: CalendarEvent[] }) {
  const today = todayISO();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selected, setSelected] = useState<ISODate>(today);

  const byDay = useMemo(() => {
    const m = new Map<ISODate, CalendarEvent[]>();
    for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]);
    return m;
  }, [events]);

  const days = useMemo(() => {
    const first = new Date(cursor);
    const offset = (first.getDay() + 6) % 7; // semana empieza el lunes
    const total = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
    const cells: (ISODate | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= total; d++) cells.push(toLocalISODate(new Date(cursor.getFullYear(), cursor.getMonth(), d)));
    return cells;
  }, [cursor]);

  const move = (n: number) => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + n, 1));
  const list = byDay.get(selected) ?? [];

  return (
    <section aria-labelledby="calendario" className="flex flex-col gap-3 tarjeta px-3 py-4">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => move(-1)} aria-label="Mes anterior" className="grid size-12 place-items-center rounded-full text-pasto-700 active:bg-cal">
          <ChevronLeft aria-hidden className="size-6" strokeWidth={2.25} />
        </button>
        <h2 id="calendario" className="text-lg font-bold first-letter:uppercase">
          {monthName.format(cursor)}
        </h2>
        <button type="button" onClick={() => move(1)} aria-label="Mes siguiente" className="grid size-12 place-items-center rounded-full text-pasto-700 active:bg-cal">
          <ChevronRight aria-hidden className="size-6" strokeWidth={2.25} />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center" role="grid">
        {WEEK.map((w, i) => (
          <div key={i} className="text-sm font-medium text-tenue" aria-hidden>
            {w}
          </div>
        ))}
        {days.map((d, i) => {
          if (!d) return <div key={`x${i}`} />;
          const evs = byDay.get(d) ?? [];
          const kinds = [...new Set(evs.map((e) => e.kind))];
          const isSel = d === selected;
          return (
            <button
              key={d}
              type="button"
              onClick={() => setSelected(d)}
              aria-label={`${formatDateEC(d)}${evs.length ? `, ${evs.length} eventos` : ""}`}
              aria-pressed={isSel}
              className={`flex aspect-square flex-col items-center justify-center rounded-xl text-base tabular-nums ${
                isSel ? "bg-pasto-700 font-bold text-white" : d === today ? "bg-pasto-100 font-bold text-pasto-900" : ""
              }`}
            >
              {Number(d.slice(8))}
              <span className="flex h-2 gap-0.5">
                {kinds.map((k) => (
                  <span key={k} className={`size-2 rounded-full ${KIND_DOT[k]} ${isSel ? "ring-1 ring-white" : ""}`} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-tenue">
        {(Object.keys(KIND_DOT) as CalendarEvent["kind"][]).map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-full ${KIND_DOT[k]}`} aria-hidden />
            {KIND_LABEL[k]}
          </span>
        ))}
      </div>
      <div className="border-t border-linea pt-3">
        <p className="text-base font-semibold tabular-nums">{formatDateEC(selected)}</p>
        {list.length === 0 ? (
          <p className="text-sm text-tenue">Nada este día.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {list.map((e, i) => (
              <li key={i}>
                <Link href={`/ganado/ficha?id=${e.animal_id}`} className="flex min-h-12 items-center gap-2 text-base underline-offset-4 hover:underline">
                  <span className={`size-3 shrink-0 rounded-full ${KIND_DOT[e.kind]}`} aria-hidden />
                  {e.text}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
