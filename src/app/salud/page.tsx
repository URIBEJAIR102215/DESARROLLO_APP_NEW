"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Bug, CalendarDays, CircleCheck, Pill, Save, Stethoscope, Syringe, User, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PhotoPicker } from "@/components/photo-picker";
import { QuickAddAnimal } from "@/components/salud/quick-add-animal";
import { SelectAnimals } from "@/components/salud/select-animals";
import { Button, ButtonLink } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { HEALTH_LABELS } from "@/lib/alerts/alerts";
import { addToISODate, defaultEventDate, formatDateEC, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { NEXT_DUE_PRESETS, registerHealth } from "@/lib/db/health";
import { HEALTH_CATEGORIES, type HealthCategory } from "@/lib/db/types";
import type { ProcessedPhoto } from "@/lib/images/compress";

const CAT_ICON = { desparasitacion: Bug, vacunacion: Syringe, vitaminas: Pill, tratamiento: Stethoscope } as const;

/** Convierte "12" o "" a número o null. */
const intOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
const moneyOrNull = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

function SaludForm() {
  const params = useSearchParams();
  const preAnimal = params.get("animal");
  const preCat = params.get("categoria") as HealthCategory | null;

  const animals = useLiveQuery(() => getDB().animals.where("status").equals("activo").sortBy("name"), [], []);

  const [group, setGroup] = useState(false);
  const [selected, setSelected] = useState<string[]>(preAnimal ? [preAnimal] : []);
  const [category, setCategory] = useState<HealthCategory | null>(
    preCat && HEALTH_CATEGORIES.includes(preCat) ? preCat : null,
  );
  const [product, setProduct] = useState("");
  const [lot, setLot] = useState("");
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [date, setDate] = useState(todayISO());
  const [dateTouched, setDateTouched] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);
  const [nextDue, setNextDue] = useState("");
  const [responsible, setResponsible] = useState("");
  const [milk, setMilk] = useState("");
  const [meat, setMeat] = useState("");
  const [cost, setCost] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ count: number; next: string | null } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  const selectedNames = useMemo(
    () => animals.filter((a) => selected.includes(a.id)).map((a) => a.name),
    [animals, selected],
  );

  function onPhoto(p: ProcessedPhoto | null) {
    setPhoto(p);
    if (p?.takenAt && !dateTouched) setDate(defaultEventDate(p.takenAt));
  }

  function pickPreset(key: string) {
    const p = NEXT_DUE_PRESETS.find((x) => x.key === key)!;
    setPreset(key);
    setNextDue(addToISODate(date, p.amount));
  }

  function changeDate(v: string) {
    setDate(v);
    setDateTouched(true);
    // Si había un botón rápido elegido, el próximo control se recalcula desde la nueva fecha
    const p = NEXT_DUE_PRESETS.find((x) => x.key === preset);
    if (p && v) setNextDue(addToISODate(v, p.amount));
  }

  async function save() {
    setError(null);
    if (!category) return setError("Elige qué se aplicó: desparasitación, vacuna, vitaminas o tratamiento.");
    if (date > todayISO()) return setError("La fecha de aplicación no puede ser futura.");
    setSaving(true);
    try {
      await registerHealth({
        animalIds: selected,
        category,
        product_name: product,
        batch_lot: lot,
        responsible,
        withdrawal_days_milk: intOrNull(milk),
        withdrawal_days_meat: intOrNull(meat),
        event_date: date,
        next_due_date: nextDue || null,
        notes,
        photo,
        cost_per_animal: moneyOrNull(cost),
      });
      setDone({ count: selected.length, next: nextDue || null });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setSelected([]);
    setProduct("");
    setLot("");
    setPhoto(null);
    setDate(todayISO());
    setDateTouched(false);
    setPreset(null);
    setNextDue("");
    setMilk("");
    setMeat("");
    setCost("");
    setNotes("");
    setDone(null);
  }

  if (done) {
    return (
      <AppShell title="Salud">
        <div role="status" className="flex flex-col items-center gap-3 rounded-3xl border-2 border-pasto-700 bg-pasto-100 p-6 text-center">
          <CircleCheck aria-hidden className="size-16 text-pasto-700" strokeWidth={2.25} />
          <p className="text-2xl font-bold">Guardado</p>
          <p className="text-lg">
            {HEALTH_LABELS[category!]} registrada en {done.count === 1 ? selectedNames[0] : `${done.count} animales`}.
            {done.next ? ` Próximo control: ${formatDateEC(done.next)}.` : " Sin próximo control."}
          </p>
        </div>
        <ButtonLink href="/" Icon={CalendarDays}>
          Ver alertas en Inicio
        </ButtonLink>
        <Button variant="secundario" onClick={reset}>
          Registrar otro
        </Button>
      </AppShell>
    );
  }

  return (
    <AppShell title="Salud">
      <Choice<"uno" | "grupo">
        name="Modo"
        value={group ? "grupo" : "uno"}
        onChange={(v) => {
          setGroup(v === "grupo");
          if (v === "uno") setSelected((s) => s.slice(0, 1));
        }}
        columns={2}
        options={[
          { value: "uno", label: "Un animal", icon: <User aria-hidden className="size-6" /> },
          { value: "grupo", label: "En grupo", icon: <Users aria-hidden className="size-6" /> },
        ]}
      />

      <Field label={group ? `Animales (${selected.length} ${selected.length === 1 ? "elegido" : "elegidos"})` : selectedNames[0] ? `Animal: ${selectedNames[0]}` : "Animal"}>
        <SelectAnimals
          animals={animals}
          multiple={group}
          value={selected}
          onChange={setSelected}
          onAddNew={(name) => setAdding(name)}
        />
      </Field>

      <Field label="Qué se aplicó">
        <Choice<HealthCategory>
          name="Categoría"
          value={category}
          onChange={setCategory}
          columns={2}
          options={HEALTH_CATEGORIES.map((c) => {
            const Icon = CAT_ICON[c];
            return { value: c, label: HEALTH_LABELS[c], icon: <Icon aria-hidden className="size-7" /> };
          })}
        />
      </Field>

      <Field label="Producto" htmlFor="producto">
        <input id="producto" value={product} onChange={(e) => setProduct(e.target.value)} className={inputClass} autoComplete="off" />
      </Field>
      {category === "vacunacion" && !product && (
        <button
          type="button"
          onClick={() => setProduct("Carbunco")}
          className="-mt-3 self-start rounded-xl bg-pasto-100 px-4 py-2 text-lg font-bold text-pasto-900 active:scale-[0.97]"
        >
          Carbunco
        </button>
      )}

      <Field label="Lote (recomendado)" htmlFor="lote">
        <input id="lote" value={lot} onChange={(e) => setLot(e.target.value)} className={inputClass} autoComplete="off" />
      </Field>

      <PhotoPicker value={photo} onChange={onPhoto} label="Foto de evidencia (opcional)" />

      <Field
        label="Fecha de aplicación"
        htmlFor="faplic"
        hint={photo?.takenAt && !dateTouched ? "Se tomó de la foto. Puedes cambiarla." : "Puedes registrar algo que hiciste antes."}
      >
        <input id="faplic" type="date" max={todayISO()} value={date} onChange={(e) => changeDate(e.target.value)} className={inputClass} />
      </Field>

      <Field label="Próximo control" hint="Según la etiqueta del producto o tu veterinario.">
        <div className="grid grid-cols-2 gap-2">
          {NEXT_DUE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => pickPreset(p.key)}
              className={`min-h-14 rounded-2xl border-2 text-lg font-bold active:scale-[0.97] ${
                preset === p.key ? "border-pasto-900 bg-pasto-700 text-white" : "border-pasto-900/40 bg-white"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <input
          type="date"
          aria-label="Fecha del próximo control"
          min={date}
          value={nextDue}
          onChange={(e) => {
            setNextDue(e.target.value);
            setPreset(null);
          }}
          className={inputClass}
        />
        {nextDue && (
          <button type="button" onClick={() => { setNextDue(""); setPreset(null); }} className="self-start text-lg font-bold text-alerta-700 underline">
            Quitar próximo control
          </button>
        )}
      </Field>

      <details className="rounded-2xl bg-white p-3">
        <summary className="min-h-12 cursor-pointer content-center text-lg font-bold">Más datos: responsable, retiro, costo</summary>
        <div className="mt-3 flex flex-col gap-4">
          <Field label="Responsable" htmlFor="resp">
            <input id="resp" value={responsible} onChange={(e) => setResponsible(e.target.value)} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Retiro leche (días)" htmlFor="rleche">
              <input id="rleche" inputMode="numeric" value={milk} onChange={(e) => setMilk(e.target.value.replace(/\D/g, ""))} className={inputClass} />
            </Field>
            <Field label="Retiro carne (días)" htmlFor="rcarne">
              <input id="rcarne" inputMode="numeric" value={meat} onChange={(e) => setMeat(e.target.value.replace(/\D/g, ""))} className={inputClass} />
            </Field>
          </div>
          <Field label={group ? "Costo por animal (USD)" : "Costo (USD)"} htmlFor="costo" hint="Se suma a los gastos de cada animal.">
            <input id="costo" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Observaciones" htmlFor="obs">
            <textarea id="obs" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} py-3`} />
          </Field>
        </div>
      </details>

      {error && (
        <p role="alert" className="rounded-2xl bg-alerta-100 p-3 text-lg font-bold text-alerta-900">
          {error}
        </p>
      )}

      <Button Icon={Save} onClick={save} disabled={saving} className="w-full">
        {saving ? "Guardando…" : group && selected.length > 1 ? `Guardar en ${selected.length} animales` : "Guardar"}
      </Button>

      {preAnimal && (
        <Link href={`/ganado/ficha?id=${preAnimal}`} className="text-center text-lg font-bold text-pasto-700 underline">
          Ver la ficha del animal
        </Link>
      )}

      <QuickAddAnimal
        key={adding ?? "cerrado"}
        open={adding !== null}
        initialName={adding ?? ""}
        onClose={() => setAdding(null)}
        onCreated={(id) => {
          setSelected((s) => (group ? [...s, id] : [id]));
          setAdding(null);
        }}
      />
    </AppShell>
  );
}

export default function SaludPage() {
  return (
    <Suspense>
      <SaludForm />
    </Suspense>
  );
}
