"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Baby, Bug, CalendarDays, CircleCheck, Heart, Save, Syringe, User, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PhotoPicker } from "@/components/photo-picker";
import { QuickAddAnimal } from "@/components/salud/quick-add-animal";
import { SelectAnimals } from "@/components/salud/select-animals";
import { Button, ButtonLink } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { useRol } from "@/lib/auth/session";
import { addToISODate, daysBetween, defaultEventDate, formatDateEC, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { NEXT_DUE_PRESETS, registerDeworm, registerHealth, type DewormMode } from "@/lib/db/health";
import { BIRTH_SPREAD_DAYS, estimateBirth, GESTATION_DAYS, registerMating } from "@/lib/db/repro";
import type { ProcessedPhoto } from "@/lib/images/compress";

/**
 * 3 apartados:
 *  - Desparasitación y vitaminas (juntas, en 2 dosis o solo una)
 *  - Vacunación
 *  - Preñez: toro + fecha de monta → parto estimado automático
 */
type Apartado = "despvit" | "vacunacion" | "prenez";

const SECOND_DOSE_PRESETS = [7, 14] as const;

/** Lo que llega en ?categoria= (desde una alerta) → apartado y modo. */
function fromParam(c: string | null): { cat: Apartado | null; mode: DewormMode } {
  if (c === "desparasitacion") return { cat: "despvit", mode: "solo_desp" };
  if (c === "vitaminas") return { cat: "despvit", mode: "solo_vit" };
  if (c === "vacunacion" || c === "prenez") return { cat: c, mode: "juntas" };
  return { cat: null, mode: "juntas" };
}

const moneyOrNull = (s: string) => (s.trim() === "" ? null : Number(s.replace(",", ".")));

function SaludForm() {
  const params = useSearchParams();
  const preAnimal = params.get("animal");
  const pre = fromParam(params.get("categoria"));

  const allAnimals = useLiveQuery(() => getDB().animals.where("status").equals("activo").sortBy("name"), [], []);

  const [group, setGroup] = useState(false);
  const [selected, setSelected] = useState<string[]>(preAnimal ? [preAnimal] : []);
  const [category, setCategory] = useState<Apartado | null>(pre.cat);
  const [mode, setMode] = useState<DewormMode>(pre.mode);
  const [product, setProduct] = useState("");
  const [vitamin, setVitamin] = useState("");
  const [lot, setLot] = useState("");
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [date, setDate] = useState(todayISO());
  const [dateTouched, setDateTouched] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);
  const [nextDue, setNextDue] = useState("");
  const [secondDays, setSecondDays] = useState<number | null>(7);
  const [secondDate, setSecondDate] = useState(addToISODate(todayISO(), { days: 7 }));
  const [bull, setBull] = useState("");
  const [matingDate, setMatingDate] = useState("");
  const [responsible, setResponsible] = useState("");
  const [cost, setCost] = useState("");
  const dueno = useRol() === "dueno"; // los costos son solo del dueño
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  // Para preñez solo se muestran las hembras
  const animals = useMemo(
    () => (category === "prenez" ? allAnimals.filter((a) => a.category === "vaca" || a.sex === "hembra") : allAnimals),
    [allAnimals, category],
  );
  const selectedNames = useMemo(
    () => allAnimals.filter((a) => selected.includes(a.id)).map((a) => a.name),
    [allAnimals, selected],
  );
  const who = selected.length === 1 ? selectedNames[0] : `${selected.length} animales`;

  function onPhoto(p: ProcessedPhoto | null) {
    setPhoto(p);
    if (p?.takenAt && !dateTouched) changeDate(defaultEventDate(p.takenAt), false);
  }

  function pickPreset(key: string) {
    const p = NEXT_DUE_PRESETS.find((x) => x.key === key)!;
    setPreset(key);
    setNextDue(addToISODate(date, p.amount));
  }

  function changeDate(v: string, touched = true) {
    setDate(v);
    if (touched) setDateTouched(true);
    if (!v) return;
    // Los botones rápidos se recalculan desde la nueva fecha
    const p = NEXT_DUE_PRESETS.find((x) => x.key === preset);
    if (p) setNextDue(addToISODate(v, p.amount));
    if (secondDays) setSecondDate(addToISODate(v, { days: secondDays }));
  }

  async function save() {
    setError(null);
    if (!category) return setError("Elige qué vas a registrar: desparasitación y vitaminas, vacuna o preñez.");
    setSaving(true);
    try {
      if (category === "prenez") {
        await registerMating({ animalIds: selected, bull, mating_date: matingDate, notes });
        setDone(`Preñez registrada en ${who}. Parto estimado: ${formatDateEC(estimateBirth(matingDate))}.`);
        return;
      }
      if (date > todayISO()) throw new Error("La fecha de aplicación no puede ser futura.");
      const common = {
        animalIds: selected,
        batch_lot: lot,
        responsible,
        event_date: date,
        next_due_date: nextDue || null,
        notes,
        photo,
        cost_per_animal: dueno ? moneyOrNull(cost) : null,
      };
      if (category === "vacunacion") {
        await registerHealth({ ...common, category: "vacunacion", product_name: product });
        setDone(`Vacunación registrada en ${who}.${nextDue ? ` Próximo control: ${formatDateEC(nextDue)}.` : " Sin próximo control."}`);
        return;
      }
      await registerDeworm({ ...common, mode, dewormer: product, vitamin, second_dose_date: mode === "dosis" ? secondDate : null });
      const what = {
        juntas: "Desparasitación y vitamina registradas",
        dosis: "Desparasitación registrada",
        solo_desp: "Desparasitación registrada",
        solo_vit: "Vitamina registrada",
      }[mode];
      const next =
        mode === "dosis"
          ? ` La vitamina toca el ${formatDateEC(secondDate)}: te aparecerá en las alertas.`
          : nextDue
            ? ` Próximo control: ${formatDateEC(nextDue)}.`
            : " Sin próximo control.";
      setDone(`${what} en ${who}.${next}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  function reset() {
    setSelected([]);
    setProduct("");
    setVitamin("");
    setLot("");
    setPhoto(null);
    setDate(todayISO());
    setDateTouched(false);
    setPreset(null);
    setNextDue("");
    setSecondDays(7);
    setSecondDate(addToISODate(todayISO(), { days: 7 }));
    setBull("");
    setMatingDate("");
    setCost("");
    setNotes("");
    setDone(null);
  }

  if (done) {
    return (
      <AppShell title="Salud">
        <div role="alert" className="flex flex-col items-center gap-3 rounded-3xl bg-pasto-100 p-6 text-center">
          <CircleCheck aria-hidden className="size-14 text-pasto-700" strokeWidth={2.25} />
          <p className="text-2xl font-bold">Guardado</p>
          <p className="text-base">{done}</p>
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

  const birth = matingDate ? estimateBirth(matingDate) : null;
  const daysLeft = birth ? daysBetween(todayISO(), birth) : null;

  return (
    <AppShell title="Salud">
      <Field label="Qué vas a registrar">
        <Choice<Apartado>
          name="Categoría"
          value={category}
          onChange={setCategory}
          columns={1}
          options={[
            { value: "despvit", label: "Desparasitación y vitaminas", icon: <Bug aria-hidden className="size-7" /> },
            { value: "vacunacion", label: "Vacunación", icon: <Syringe aria-hidden className="size-7" /> },
            { value: "prenez", label: "Preñez", icon: <Heart aria-hidden className="size-7" /> },
          ]}
        />
      </Field>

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

      <Field label={group ? `Animales (${selected.length} ${selected.length === 1 ? "elegido" : "elegidos"})` : selectedNames[0] ? `Animal: ${selectedNames[0]}` : category === "prenez" ? "Vaca" : "Animal"}>
        <SelectAnimals animals={animals} multiple={group} value={selected} onChange={setSelected} onAddNew={(name) => setAdding(name)} />
      </Field>

      {category === "prenez" ? (
        <>
          <Field label="Nombre del toro" htmlFor="toro">
            <input id="toro" value={bull} onChange={(e) => setBull(e.target.value)} className={inputClass} autoComplete="off" />
          </Field>
          <Field label="Fecha en que la vaca fue cubierta" htmlFor="fmonta">
            <input id="fmonta" type="date" max={todayISO()} value={matingDate} onChange={(e) => setMatingDate(e.target.value)} className={inputClass} />
          </Field>
          {birth && (
            <div aria-live="polite" className="flex gap-3 tarjeta p-4">
              <Baby aria-hidden className="size-10 shrink-0 text-pasto-700" />
              <div>
                <p className="text-base">Parto estimado</p>
                <p className="text-2xl font-bold tabular-nums">{formatDateEC(birth)}</p>
                <p className="text-base font-semibold">
                  {daysLeft! > 0 ? `Faltan ${daysLeft} días` : daysLeft === 0 ? "Es hoy" : `Pasó hace ${-daysLeft!} días`}
                </p>
                <p className="mt-1 text-sm text-tenue">
                  Se calcula con {GESTATION_DAYS} días de gestación (promedio de la vaca). Puede adelantarse o atrasarse
                  unos {BIRTH_SPREAD_DAYS} días. Confirma la preñez con tu veterinario.
                </p>
              </div>
            </div>
          )}
          <Field label="Notas (opcional)" htmlFor="nprenez">
            <input id="nprenez" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </Field>
        </>
      ) : (
        <>
          {category === "despvit" && (
            <Field label="Cómo se aplicó">
              <Choice<DewormMode>
                name="Cómo se aplicó"
                value={mode}
                onChange={setMode}
                columns={2}
                options={[
                  { value: "juntas", label: "Juntas (el mismo día)" },
                  { value: "dosis", label: "En 2 dosis" },
                  { value: "solo_desp", label: "Solo desparasitante" },
                  { value: "solo_vit", label: "Solo vitamina" },
                ]}
              />
            </Field>
          )}

          {(category !== "despvit" || mode !== "solo_vit") && (
            <Field label={category === "despvit" ? "Desparasitante" : "Producto"} htmlFor="producto">
              <input id="producto" value={product} onChange={(e) => setProduct(e.target.value)} className={inputClass} autoComplete="off" />
            </Field>
          )}
          {category === "vacunacion" && !product && (
            <button
              type="button"
              onClick={() => setProduct("Carbunco")}
              className="-mt-3 self-start rounded-xl bg-pasto-100 min-h-11 px-4 text-base font-semibold text-pasto-900 active:scale-[0.97]"
            >
              Carbunco
            </button>
          )}
          {category === "despvit" && mode !== "solo_desp" && (
            <Field label={mode === "dosis" ? "Vitamina de la 2.ª dosis (opcional)" : "Vitamina"} htmlFor="vitamina">
              <input id="vitamina" value={vitamin} onChange={(e) => setVitamin(e.target.value)} className={inputClass} autoComplete="off" />
            </Field>
          )}

          <Field label="Lote (recomendado)" htmlFor="lote">
            <input id="lote" value={lot} onChange={(e) => setLot(e.target.value)} className={inputClass} autoComplete="off" />
          </Field>

          <PhotoPicker value={photo} onChange={onPhoto} label="Foto de evidencia (opcional)" />

          <Field
            label={mode === "dosis" && category === "despvit" ? "Fecha del desparasitante" : "Fecha de aplicación"}
            htmlFor="faplic"
            hint={photo?.takenAt && !dateTouched ? "Se tomó de la foto. Puedes cambiarla." : "Puedes registrar algo que hiciste antes."}
          >
            <input id="faplic" type="date" max={todayISO()} value={date} onChange={(e) => changeDate(e.target.value)} className={inputClass} />
          </Field>

          {category === "despvit" && mode === "dosis" ? (
            <Field label="La vitamina va" hint="Te sale en las alertas ese día. El próximo control lo pones cuando registres la vitamina.">
              <div className="grid grid-cols-2 gap-2">
                {SECOND_DOSE_PRESETS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={secondDays === d}
                    onClick={() => {
                      setSecondDays(d);
                      setSecondDate(addToISODate(date, { days: d }));
                    }}
                    className={`min-h-13 rounded-xl px-2 text-base font-semibold leading-tight transition-transform active:scale-[0.97] ${
                      secondDays === d ? "bg-pasto-700 text-white shadow-sm" : "bg-white ring-1 ring-inset ring-tinta/15"
                    }`}
                  >
                    {d === 7 ? "1 semana después" : "2 semanas después"}
                  </button>
                ))}
              </div>
              <input
                type="date"
                aria-label="Fecha de la vitamina"
                min={date}
                value={secondDate}
                onChange={(e) => {
                  setSecondDate(e.target.value);
                  setSecondDays(null);
                }}
                className={inputClass}
              />
            </Field>
          ) : (
            <Field label="Próximo control" hint="Según la etiqueta del producto o tu veterinario.">
              <div className="grid grid-cols-2 gap-2">
                {NEXT_DUE_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={preset === p.key}
                    onClick={() => pickPreset(p.key)}
                    className={`min-h-13 rounded-xl px-2 text-base font-semibold leading-tight transition-transform active:scale-[0.97] ${
                      preset === p.key ? "bg-pasto-700 text-white shadow-sm" : "bg-white ring-1 ring-inset ring-tinta/15"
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
                <button type="button" onClick={() => { setNextDue(""); setPreset(null); }} className="min-h-11 self-start text-base font-semibold text-alerta-700">
                  Quitar próximo control
                </button>
              )}
            </Field>
          )}

          <details className="tarjeta px-4 py-3">
            <summary className="min-h-12 cursor-pointer content-center text-base font-semibold">{dueno ? "Más datos: responsable, costo, notas" : "Más datos: responsable, notas"}</summary>
            <div className="mt-3 flex flex-col gap-4">
              <Field label="Responsable" htmlFor="resp" hint="Quién aplicó el producto.">
                <input id="resp" value={responsible} onChange={(e) => setResponsible(e.target.value)} className={inputClass} />
              </Field>
              {dueno && (
                <Field label={group ? "Costo por animal (USD)" : "Costo (USD)"} htmlFor="costo" hint="Se suma a los gastos de cada animal.">
                  <input id="costo" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className={inputClass} />
                </Field>
              )}
              <Field label="Observaciones" htmlFor="obs">
                <textarea id="obs" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${inputClass} py-3`} />
              </Field>
            </div>
          </details>
        </>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-alerta-100 px-4 py-3 text-base font-semibold text-alerta-900">
          {error}
        </p>
      )}

      <Button Icon={Save} onClick={save} disabled={saving} className="w-full">
        {saving ? "Guardando…" : group && selected.length > 1 ? `Guardar en ${selected.length} animales` : "Guardar"}
      </Button>

      {preAnimal && (
        <Link href={`/ganado/ficha?id=${preAnimal}`} className="inline-flex min-h-12 items-center justify-center text-base font-semibold text-pasto-700">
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
