"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Baby, Bug, CalendarDays, CircleCheck, Heart, Plus, Repeat, Save, Syringe, User, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PhotoPicker } from "@/components/photo-picker";
import { aDatos, PRODUCTO_VACIO, ProductoField, recordar, type FormProducto } from "@/components/salud/producto-field";
import { QuickAddAnimal } from "@/components/salud/quick-add-animal";
import { SelectAnimals } from "@/components/salud/select-animals";
import { Button, ButtonLink } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { useRol } from "@/lib/auth/session";
import { addToISODate, daysBetween, defaultEventDate, formatDateEC, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { NEXT_DUE_PRESETS, registerDeworm, registerHealth, type DewormMode } from "@/lib/db/health";
import { ultimoDeCategoria } from "@/lib/db/productos";
import { BIRTH_SPREAD_DAYS, estimateBirth, GESTATION_DAYS, registerMating } from "@/lib/db/repro";
import type { HealthCategory, MetodoServicio } from "@/lib/db/types";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { EDAD_MIN_HEMBRA_MESES, EDAD_MIN_TORO_MESES, hembraReproductiva, toroElegible } from "@/lib/salud/elegibles";
import { VACUNAS } from "@/lib/salud/vacunas";

/**
 * 3 apartados:
 *  - Desparasitación y vitamina (juntas, en 2 dosis o solo una), con ml y costo por ml
 *  - Vacunación (lista sugerida en src/lib/salud/vacunas.ts)
 *  - Preñez: monta natural (toro) o inseminación (pajilla) → parto estimado automático
 */
type Apartado = "despvit" | "vacunacion" | "prenez";

const APARTADOS: { value: Apartado; corto: string; titulo: string; Icon: typeof Bug }[] = [
  { value: "despvit", corto: "Desparasitar / Vitamina", titulo: "Desparasitación y Vitamina", Icon: Bug },
  { value: "vacunacion", corto: "Vacunación", titulo: "Vacunación", Icon: Syringe },
  { value: "prenez", corto: "Preñez", titulo: "Preñez", Icon: Heart },
];

const clave = (s: string) => s.trim().toLocaleLowerCase("es");

const SECOND_DOSE_PRESETS = [7, 14] as const;

/** Lo que llega en ?categoria= (desde una alerta) → apartado y modo. */
function fromParam(c: string | null): { cat: Apartado | null; mode: DewormMode } {
  if (c === "desparasitacion") return { cat: "despvit", mode: "solo_desp" };
  if (c === "vitaminas") return { cat: "despvit", mode: "solo_vit" };
  if (c === "vacunacion" || c === "prenez") return { cat: c, mode: "juntas" };
  return { cat: null, mode: "juntas" };
}

function SaludForm() {
  const params = useSearchParams();
  const preAnimal = params.get("animal");
  const pre = fromParam(params.get("categoria"));
  const preVacuna = pre.cat === "vacunacion" ? (params.get("producto") ?? "").slice(0, 120) : "";

  const activos = useLiveQuery(() => getDB().animals.where("status").equals("activo").sortBy("name"), []);
  const allAnimals = useMemo(() => activos ?? [], [activos]);

  const [group, setGroup] = useState(false);
  const [selected, setSelected] = useState<string[]>(preAnimal ? [preAnimal] : []);
  const [category, setCategory] = useState<Apartado | null>(pre.cat);
  const [mode, setMode] = useState<DewormMode>(pre.mode);
  const [product, setProduct] = useState(preVacuna);
  const [desp, setDesp] = useState<FormProducto>(PRODUCTO_VACIO);
  const [vit, setVit] = useState<FormProducto>(PRODUCTO_VACIO);
  const [lot, setLot] = useState("");
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [date, setDate] = useState(todayISO());
  const [dateTouched, setDateTouched] = useState(false);
  const [preset, setPreset] = useState<string | null>(null);
  const [nextDue, setNextDue] = useState("");
  const [secondDays, setSecondDays] = useState<number | null>(7);
  const [secondDate, setSecondDate] = useState(addToISODate(todayISO(), { days: 7 }));
  const [metodo, setMetodo] = useState<MetodoServicio>("monta_natural");
  const [bull, setBull] = useState("");
  const [matingDate, setMatingDate] = useState("");
  const [responsible, setResponsible] = useState("");
  const dueno = useRol() === "dueno"; // precios y costos son solo del dueño
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  // Para preñez solo las hembras en edad reproductiva
  const animals = useMemo(
    () => (category === "prenez" ? allAnimals.filter((a) => hembraReproductiva(a)) : allAnimals),
    [allAnimals, category],
  );
  const toros = useMemo(() => allAnimals.filter((a) => toroElegible(a)), [allAnimals]);
  const vacunasUsadas = useLiveQuery(
    async () => [...new Set((await getDB().health_records.where("category").equals("vacunacion").toArray()).map((h) => h.product_name))],
    [],
    [],
  );
  const sugerenciasVacuna = useMemo(
    () => [...VACUNAS, ...vacunasUsadas.filter((v) => !VACUNAS.some((x) => clave(x) === clave(v)))],
    [vacunasUsadas],
  );
  const usaDesp = mode !== "solo_vit";
  const usaVit = mode !== "solo_desp";
  const ultimos = useLiveQuery(
    async () => ({ desp: await ultimoDeCategoria("desparasitacion"), vit: await ultimoDeCategoria("vitaminas") }),
    [],
    { desp: undefined, vit: undefined },
  );
  const hayUltimo = (usaDesp && !!ultimos.desp) || (usaVit && !!ultimos.vit);

  /** "Repetir último producto": el último desparasitante y/o vitamina, con su dosis. */
  async function repetirUltimo() {
    const llenar = async (cat: HealthCategory, h = cat === "vitaminas" ? ultimos.vit : ultimos.desp): Promise<FormProducto | null> => {
      if (!h) return null;
      const r = await recordar(h.product_name, cat, dueno);
      return {
        nombre: r?.nombre ?? h.product_name,
        ml: h.dosis_ml == null ? "" : String(h.dosis_ml).replace(".", ","),
        mlFrasco: r?.mlFrasco ?? "",
        precio: dueno ? (r?.precio ?? "") : "",
      };
    };
    if (usaDesp) setDesp((await llenar("desparasitacion")) ?? desp);
    if (usaVit) setVit((await llenar("vitaminas")) ?? vit);
  }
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

  // El estado "Guardando…" tarda un instante en pintarse: el ref frena un segundo toque antes
  const enCurso = useRef(false);
  async function save() {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      await guardar();
    } finally {
      enCurso.current = false;
    }
  }

  async function guardar() {
    setError(null);
    if (!category) return setError("Elige qué vas a registrar: desparasitación y vitaminas, vacuna o preñez.");
    setSaving(true);
    try {
      if (category === "prenez") {
        if (metodo === "monta_natural" && bull.trim() && !toros.some((t) => clave(t.name) === clave(bull)))
          throw new Error(`Elige un toro de la lista: activo y de ${EDAD_MIN_TORO_MESES} meses o más.`);
        const toro = toros.find((t) => clave(t.name) === clave(bull));
        await registerMating({ animalIds: selected, metodo, bull: toro?.name ?? bull, mating_date: matingDate, notes });
        setDone(`Preñez registrada en ${who}. Parto estimado: ${formatDateEC(estimateBirth(matingDate))}.`);
        return;
      }
      const common = {
        animalIds: selected,
        batch_lot: lot,
        responsible,
        event_date: date,
        next_due_date: nextDue || null,
        notes,
        photo,
      };
      if (category === "vacunacion") {
        await registerHealth({ ...common, category: "vacunacion", product_name: product });
        setDone(`Vacunación registrada en ${who}.${nextDue ? ` Próximo control: ${formatDateEC(nextDue)}.` : " Sin próximo control."}`);
        return;
      }
      await registerDeworm({
        ...common,
        mode,
        dewormer: desp.nombre,
        vitamin: vit.nombre,
        dewormerDatos: aDatos(desp, dueno),
        vitaminDatos: aDatos(vit, dueno),
        second_dose_date: mode === "dosis" ? secondDate : null,
      });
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
    setDesp(PRODUCTO_VACIO);
    setVit(PRODUCTO_VACIO);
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
      <div className="flex flex-col gap-1.5">
        <p className="text-base font-semibold">Qué vas a registrar</p>
        <div role="radiogroup" aria-label="Categoría" className="grid grid-cols-3 gap-2">
          {APARTADOS.map(({ value, corto, titulo, Icon }) => {
            const checked = category === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={checked}
                aria-label={titulo}
                onClick={() => setCategory(value)}
                className={`flex aspect-square min-w-0 flex-col items-center justify-center gap-2 rounded-2xl p-1.5 text-center text-sm font-semibold leading-tight transition-transform active:scale-[0.97] ${
                  checked ? "bg-pasto-700 text-white shadow-sm" : "bg-white text-tinta ring-1 ring-inset ring-tinta/15"
                }`}
              >
                <Icon aria-hidden className="size-9 shrink-0" strokeWidth={2.25} />
                <span className="break-words">{corto}</span>
              </button>
            );
          })}
        </div>
      </div>

      {category && <h2 className="text-2xl font-bold">{APARTADOS.find((a) => a.value === category)!.titulo}</h2>}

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

      <Field
        label={group ? `Animales (${selected.length} ${selected.length === 1 ? "elegido" : "elegidos"})` : selectedNames[0] ? `Animal: ${selectedNames[0]}` : category === "prenez" ? "Hembra" : "Animal"}
        hint={category === "prenez" ? `Solo hembras activas de ${EDAD_MIN_HEMBRA_MESES} meses o más (las vacas sin fecha también).` : undefined}
      >
        <SelectAnimals animals={animals} todos={activos} multiple={group} value={selected} onChange={setSelected} onAddNew={(name) => setAdding(name)} />
      </Field>

      {category === "prenez" ? (
        <>
          <Field label="Cómo fue">
            <Choice<MetodoServicio>
              name="Cómo fue"
              value={metodo}
              onChange={(v) => {
                setMetodo(v);
                setBull("");
              }}
              columns={2}
              options={[
                { value: "monta_natural", label: "Monta natural" },
                { value: "inseminacion", label: "Inseminación artificial (IA)" },
              ]}
            />
          </Field>
          {metodo === "monta_natural" ? (
            toros.length === 0 ? (
              <div role="status" className="flex flex-col gap-3 tarjeta p-4">
                <p className="text-base">
                  No hay toros activos de {EDAD_MIN_TORO_MESES} meses o más. Regístralo primero, o elige inseminación.
                </p>
                <ButtonLink href="/ganado/nuevo" Icon={Plus}>
                  Registrar Animal
                </ButtonLink>
              </div>
            ) : (
              <Field label="Toro" htmlFor="toro" hint={`Toros activos de ${EDAD_MIN_TORO_MESES} meses o más.`}>
                <input id="toro" list="toros" value={bull} onChange={(e) => setBull(e.target.value)} className={inputClass} autoComplete="off" />
                <datalist id="toros">
                  {toros.map((t) => (
                    <option key={t.id} value={t.name} />
                  ))}
                </datalist>
              </Field>
            )
          ) : (
            <Field label="Código o nombre de la pajilla" htmlFor="pajilla">
              <input id="pajilla" value={bull} onChange={(e) => setBull(e.target.value)} className={inputClass} autoComplete="off" />
            </Field>
          )}
          <Field label={metodo === "inseminacion" ? "Fecha de la inseminación" : "Fecha en que la vaca fue cubierta"} htmlFor="fmonta">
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

          {category === "vacunacion" && (
            <Field label="Vacuna" htmlFor="producto" hint="Elige de la lista o escribe otra.">
              <input id="producto" list="vacunas" value={product} onChange={(e) => setProduct(e.target.value)} className={inputClass} autoComplete="off" />
              <datalist id="vacunas">
                {sugerenciasVacuna.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </Field>
          )}

          {category === "despvit" && hayUltimo && (
            <Button variant="secundario" Icon={Repeat} onClick={repetirUltimo}>
              Repetir último producto
            </Button>
          )}
          {category === "despvit" && usaDesp && (
            <ProductoField id="producto" etiqueta="Desparasitante" categoria="desparasitacion" value={desp} onChange={setDesp} dueno={dueno} />
          )}
          {category === "despvit" && mode === "dosis" && (
            <Field label="Vitamina de la 2.ª dosis (opcional)" htmlFor="vitamina" hint="Sus ml se anotan el día que se aplique.">
              <input id="vitamina" value={vit.nombre} onChange={(e) => setVit({ ...vit, nombre: e.target.value })} className={inputClass} autoComplete="off" />
            </Field>
          )}
          {category === "despvit" && usaVit && mode !== "dosis" && (
            <ProductoField id="vitamina" etiqueta="Vitamina" categoria="vitaminas" value={vit} onChange={setVit} dueno={dueno} />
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
            <summary className="min-h-12 cursor-pointer content-center text-base font-semibold">Más datos: responsable, notas</summary>
            <div className="mt-3 flex flex-col gap-4">
              <Field label="Responsable" htmlFor="resp" hint="Quién aplicó el producto.">
                <input id="resp" value={responsible} onChange={(e) => setResponsible(e.target.value)} className={inputClass} />
              </Field>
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
