"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { HeartPulse, Milk, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { activeWithdrawals, classifyDue, HEALTH_LABELS } from "@/lib/alerts/alerts";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { useRol } from "@/lib/auth/session";
import { getDB } from "@/lib/db/dexie";
import { patchRecord } from "@/lib/db/repository";
import { useGuardar } from "@/lib/use-guardar";
import { money } from "./expenses";
import { Empty, Section } from "./section";

const LEVEL_TEXT = { rojo: "text-alerta-700", amarillo: "text-sol-700", verde: "text-pasto-700" } as const;

/** Historial sanitario y avisos de retiro de leche/carne vigentes. */
export function HealthSection({ animalId }: { animalId: string }) {
  const rows = useLiveQuery(
    () => getDB().health_records.where("animal_id").equals(animalId).reverse().sortBy("event_date"),
    [animalId],
    [],
  );
  const dueno = useRol() === "dueno";
  // Costo congelado de cada aplicación (solo el dueño los tiene en su teléfono)
  const costos = useLiveQuery(
    async () => (dueno ? new Map((await getDB().costos_salud.bulkGet(rows.map((h) => h.id))).filter((c) => !!c).map((c) => [c!.health_record_id, c!.costo_total])) : new Map<string, number>()),
    [rows, dueno],
    new Map<string, number>(),
  );
  const [error, setError] = useState<string | null>(null);
  const { correr } = useGuardar(setError);
  const today = todayISO();
  const withdrawals = activeWithdrawals(rows, today);

  return (
    <Section
      title="Salud"
      Icon={HeartPulse}
      action={
        <Link
          href={`/salud?animal=${animalId}`}
          className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-pasto-100 px-3.5 text-sm font-semibold text-pasto-900 active:scale-[0.97]"
        >
          <Plus aria-hidden className="size-5" strokeWidth={2.75} />
          Registrar
        </Link>
      }
    >
      {withdrawals.map(({ record, milkUntil, meatUntil }) => (
        <div key={record.id} role="alert" className="flex gap-3 rounded-xl bg-alerta-100 p-3 text-alerta-900">
          <TriangleAlert aria-hidden className="size-7 shrink-0" strokeWidth={2.5} />
          <div className="text-base">
            <p className="text-base font-semibold">Retiro activo: {record.product_name}</p>
            {milkUntil && (
              <p className="flex items-center gap-1">
                <Milk aria-hidden className="size-5" /> No usar la leche hasta el {formatDateEC(milkUntil)}
              </p>
            )}
            {meatUntil && <p>No vender para carne hasta el {formatDateEC(meatUntil)}</p>}
          </div>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-base font-semibold text-alerta-700">
          {error}
        </p>
      )}
      {rows.length === 0 ? (
        <Empty>Sin registros de salud.</Empty>
      ) : (
        <ul className="divide-y divide-linea">
          {rows.map((h) => (
            <li key={h.id} className="flex items-start justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-base font-semibold">{HEALTH_LABELS[h.category]}</p>
                <p className="text-sm text-tenue">
                  {h.product_name}
                  {h.dosis_ml ? `, ${String(h.dosis_ml).replace(".", ",")} ml` : ""}
                  {h.batch_lot ? `, lote ${h.batch_lot}` : ""}
                </p>
                {dueno && h.producto_id && (
                  <p className="text-sm font-semibold tabular-nums">
                    {costos.has(h.id) ? `Costo: ${money.format(costos.get(h.id)!)}` : "Pendiente de precio"}
                  </p>
                )}
                {h.next_due_date && !h.completed_at && (
                  <p className={`text-sm font-semibold ${LEVEL_TEXT[classifyDue(h.next_due_date, today)]}`}>
                    Próximo: {formatDateEC(h.next_due_date)}
                  </p>
                )}
                {h.next_due_date && !h.completed_at && (
                  <button
                    type="button"
                    onClick={() => void correr(async () => void (await patchRecord("health_records", h.id, { completed_at: new Date().toISOString() })))}
                    className="min-h-11 text-base font-semibold text-pasto-700 underline"
                  >
                    Ya no hace falta este control
                  </button>
                )}
              </div>
              <p className="shrink-0 text-sm tabular-nums text-tenue">{formatDateEC(h.event_date)}</p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
