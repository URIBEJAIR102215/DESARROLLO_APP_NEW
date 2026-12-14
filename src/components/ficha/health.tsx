"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { HeartPulse, Milk, TriangleAlert } from "lucide-react";
import { activeWithdrawals, classifyDue, HEALTH_LABELS } from "@/lib/alerts/alerts";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { Empty, Section } from "./section";

const LEVEL_TEXT = { rojo: "text-alerta-700", amarillo: "text-sol-700", verde: "text-pasto-700" } as const;

/** Historial sanitario y avisos de retiro de leche/carne vigentes. */
export function HealthSection({ animalId }: { animalId: string }) {
  const rows = useLiveQuery(
    () => getDB().health_records.where("animal_id").equals(animalId).reverse().sortBy("event_date"),
    [animalId],
    [],
  );
  const today = todayISO();
  const withdrawals = activeWithdrawals(rows, today);

  return (
    <Section title="Salud" Icon={HeartPulse}>
      {withdrawals.map(({ record, milkUntil, meatUntil }) => (
        <div key={record.id} role="alert" className="flex gap-3 rounded-xl border-2 border-alerta-700 bg-alerta-100 p-3 text-alerta-900">
          <TriangleAlert aria-hidden className="size-7 shrink-0" strokeWidth={2.5} />
          <div className="text-base">
            <p className="text-lg font-bold">Retiro activo: {record.product_name}</p>
            {milkUntil && (
              <p className="flex items-center gap-1">
                <Milk aria-hidden className="size-5" /> No usar la leche hasta el {formatDateEC(milkUntil)}
              </p>
            )}
            {meatUntil && <p>No vender para carne hasta el {formatDateEC(meatUntil)}</p>}
          </div>
        </div>
      ))}
      {rows.length === 0 ? (
        <Empty>Sin registros de salud. Se registran desde la pestaña Salud (llega en la Fase 3).</Empty>
      ) : (
        <ul className="divide-y-2 divide-pasto-900/10">
          {rows.map((h) => (
            <li key={h.id} className="flex items-start justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-lg font-bold">{HEALTH_LABELS[h.category]}</p>
                <p className="text-base">{h.product_name}{h.batch_lot ? `, lote ${h.batch_lot}` : ""}</p>
                {h.next_due_date && !h.completed_at && (
                  <p className={`text-base font-bold ${LEVEL_TEXT[classifyDue(h.next_due_date, today)]}`}>
                    Próximo: {formatDateEC(h.next_due_date)}
                  </p>
                )}
              </div>
              <p className="shrink-0 text-base">{formatDateEC(h.event_date)}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
