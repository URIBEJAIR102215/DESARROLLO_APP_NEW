"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus, Scale } from "lucide-react";
import Link from "next/link";
import { WeightChart } from "@/components/peso/weight-chart";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { formatDateEC, todayISO, toLocalISODate } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { saveRecord } from "@/lib/db/repository";
import { methodLabel } from "@/lib/db/weights";
import { formatWeight, isValidWeightKg, lbToKg } from "@/lib/units/weight";
import { Empty, Section, SectionButton } from "./section";


/** Historial de pesos (kg y lb) y registro rápido de peso de báscula. */
export function WeightsSection({ animalId }: { animalId: string }) {
  const rows = useLiveQuery(
    () => getDB().weight_records.where("animal_id").equals(animalId).reverse().sortBy("recorded_at"),
    [animalId],
    [],
  );
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<"kg" | "lb">("kg");
  const [date, setDate] = useState(todayISO());
  const [error, setError] = useState<string | null>(null);

  const num = Number(value.replace(",", "."));
  const kg = unit === "kg" ? num : lbToKg(num);

  // Un doble toque no debe guardar dos veces: el ref frena el segundo antes de que React pinte
  const guardando = useRef(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (guardando.current) return;
    guardando.current = true;
    setSaving(true);
    try {
      await guardar();
    } finally {
      guardando.current = false;
      setSaving(false);
    }
  }

  async function guardar() {
    if (!isValidWeightKg(kg)) return setError("Escribe un peso válido.");
    // Mediodía local para que la fecha no cambie por la zona horaria
    const [y, m, d] = date.split("-").map(Number);
    await saveRecord("weight_records", {
      animal_id: animalId,
      weight_kg: Math.round(kg * 100) / 100,
      method: "bascula",
      recorded_at: new Date(y, m - 1, d, 12).toISOString(),
      notes: null,
    });
    setOpen(false);
    setValue("");
    setError(null);
  }

  return (
    <Section title="Pesos" Icon={Scale} action={<SectionButton Icon={Plus} onClick={() => setOpen(true)}>Báscula</SectionButton>}>
      {rows.length > 0 && <WeightChart records={rows} />}
      <Link
        href="/peso"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-white text-base font-semibold ring-1 ring-inset ring-tinta/15 active:scale-[0.98]"
      >
        <Scale aria-hidden className="size-6" /> Calcular Peso Animal
      </Link>
      {rows.length === 0 ? (
        <Empty>Sin pesos registrados.</Empty>
      ) : (
        <ul className="divide-y divide-linea">
          {rows.map((w) => (
            <li key={w.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <p className="text-base font-semibold tabular-nums">{formatWeight(w.weight_kg)}</p>
                <p className="text-sm text-tenue">
                  {methodLabel(w)}
                  {w.error_margin_kg ? `, margen ± ${formatWeight(w.error_margin_kg)}` : ""}
                </p>
              </div>
              <p className="text-sm text-tenue">{formatDateEC(toLocalISODate(new Date(w.recorded_at)))}</p>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} title="Peso de báscula" onClose={() => setOpen(false)}>
        <Field label="Peso" htmlFor="peso">
          <input id="peso" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} />
        </Field>
        <Choice<"kg" | "lb"> name="Unidad" value={unit} onChange={setUnit} columns={2} options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} />
        {isValidWeightKg(kg) && <p className="text-base font-semibold tabular-nums">{formatWeight(kg)}</p>}
        <Field label="Fecha" htmlFor="fpeso">
          <input id="fpeso" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
        <Button onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Guardar peso"}
        </Button>
      </Sheet>
    </Section>
  );
}
