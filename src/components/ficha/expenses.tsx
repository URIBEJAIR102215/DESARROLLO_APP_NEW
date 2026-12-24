"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Wallet } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { saveRecord } from "@/lib/db/repository";
import type { ExpenseCategory } from "@/lib/db/types";
import { parseDecimal } from "@/lib/units/numero";
import { useGuardar } from "@/lib/use-guardar";
import { Empty, Section, SectionButton } from "./section";

export const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" });
const LABEL: Record<ExpenseCategory, string> = { salud: "Salud", alimentacion: "Alimentación", otro: "Otro" };

/** Gastos del animal y su total (cuánto cuesta mantenerlo). */
export function ExpensesSection({ animalId }: { animalId: string }) {
  const rows = useLiveQuery(
    () => getDB().expenses.where("animal_id").equals(animalId).reverse().sortBy("expense_date"),
    [animalId],
    [],
  );
  // Lo que costaron sus desparasitaciones y vitaminas (calculado por ml)
  const salud = useLiveQuery(
    async () => {
      const aplicaciones = await getDB().health_records.where("animal_id").equals(animalId).filter((h) => !!h.producto_id).toArray();
      const costos = await getDB().costos_salud.bulkGet(aplicaciones.map((h) => h.id));
      return aplicaciones.map((h, i) => ({ h, costo: costos[i]?.costo_total ?? null }));
    },
    [animalId],
    [],
  );
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState<ExpenseCategory | null>(null);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const pendientes = salud.filter((x) => x.costo == null).length;
  const total = rows.reduce((s, e) => s + Number(e.amount), 0) + salud.reduce((s, x) => s + (x.costo ?? 0), 0);

  const { guardando: saving, correr } = useGuardar(setError);
  const save = () => correr(guardar);

  async function guardar() {
    const value = parseDecimal(amount) ?? NaN;
    if (!cat) return setError("Elige el tipo de gasto.");
    if (!Number.isFinite(value) || value < 0.01) return setError("Escribe el valor en dólares.");
    if (value > 1_000_000) return setError("Revisa el valor: el número es demasiado grande.");
    if (!date) return setError("Elige la fecha.");
    if (date > todayISO()) return setError("La fecha no puede ser futura.");
    await saveRecord("expenses", {
      animal_id: animalId,
      health_record_id: null,
      category: cat,
      amount: Math.round(value * 100) / 100,
      expense_date: date,
      notes: notes.trim() || null,
    });
    setOpen(false);
    setAmount("");
    setNotes("");
    setCat(null);
    setError(null);
  }

  return (
    <Section title="Gastos" Icon={Wallet} action={<SectionButton Icon={Plus} onClick={() => setOpen(true)}>Gasto</SectionButton>}>
      <p className="text-sm text-tenue">
        Total: <strong className="text-2xl tabular-nums">{money.format(total)}</strong>
      </p>
      {pendientes > 0 && (
        <p className="text-sm text-tenue">
          {pendientes === 1 ? "1 aplicación de salud está" : `${pendientes} aplicaciones de salud están`} pendiente de precio y no
          suma{pendientes === 1 ? "" : "n"} al total.
        </p>
      )}
      {salud.filter((x) => x.costo != null).length > 0 && (
        <ul className="divide-y divide-linea">
          {salud
            .filter((x) => x.costo != null)
            .sort((a, b) => b.h.event_date.localeCompare(a.h.event_date))
            .map(({ h, costo }) => (
              <li key={h.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="text-base font-semibold">Salud</p>
                  <p className="truncate text-sm text-tenue">{h.product_name}</p>
                </div>
                <div className="text-right">
                  <p className="text-base font-semibold tabular-nums">{money.format(costo!)}</p>
                  <p className="text-sm text-tenue">{formatDateEC(h.event_date)}</p>
                </div>
              </li>
            ))}
        </ul>
      )}
      {rows.length === 0 && salud.length === 0 ? (
        <Empty>Sin gastos registrados.</Empty>
      ) : (
        <ul className="divide-y divide-linea">
          {rows.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-base font-semibold">{LABEL[e.category]}</p>
                {e.notes && <p className="truncate text-sm text-tenue">{e.notes}</p>}
              </div>
              <div className="text-right">
                <p className="text-base font-semibold tabular-nums">{money.format(Number(e.amount))}</p>
                <p className="text-sm text-tenue">{formatDateEC(e.expense_date)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} title="Nuevo gasto" onClose={() => setOpen(false)}>
        <Choice<ExpenseCategory>
          name="Tipo de gasto"
          value={cat}
          onChange={setCat}
          options={[
            { value: "salud", label: "Salud" },
            { value: "alimentacion", label: "Comida" },
            { value: "otro", label: "Otro" },
          ]}
        />
        <Field label="Valor (USD)" htmlFor="valor">
          <input id="valor" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Fecha" htmlFor="fgasto">
          <input id="fgasto" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Detalle (opcional)" htmlFor="dgasto">
          <input id="dgasto" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
        <Button onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Guardar gasto"}
        </Button>
      </Sheet>
    </Section>
  );
}
