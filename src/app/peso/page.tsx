"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, CircleCheck, Ruler, Save, Scale } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { LiveCamera } from "@/components/peso/live-camera";
import { MarkPoints, type SegmentSpec } from "@/components/peso/mark-points";
import { WeightChart } from "@/components/peso/weight-chart";
import { WeightsSection } from "@/components/ficha/weights";
import { QuickAddAnimal } from "@/components/salud/quick-add-animal";
import { SelectAnimals } from "@/components/salud/select-animals";
import { Button, ButtonLink } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { getDB } from "@/lib/db/dexie";
import { saveEstimate } from "@/lib/db/weights";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { formatWeight } from "@/lib/units/weight";
import {
  calibrationFactor, checkMeasures, estimateFromPhotos, estimateFromTape, type Segment, type WeightEstimate,
} from "@/lib/weight/zoometry";

/** 189.8 → "189,8 cm" */
const cm = (n: number) => `${n.toLocaleString("es-EC", { maximumFractionDigits: 1 })} cm`;

const SIDE_SPECS: SegmentSpec[] = [
  { key: "reference", label: "Vara", hint: "Toca un extremo de la vara y luego el otro.", color: "#e0a800" },
  { key: "length", label: "Largo del cuerpo", hint: "De la punta del hombro a la punta de la nalga (isquion).", color: "#2a6fb5" },
  { key: "depth", label: "Alto del pecho", hint: "Justo detrás de la pata delantera: de la cruz (arriba) al pecho (abajo).", color: "#c8321e" },
];
const REAR_SPECS: SegmentSpec[] = [
  { key: "reference", label: "Vara", hint: "Toca un extremo de la vara y luego el otro.", color: "#e0a800" },
  { key: "width", label: "Ancho del pecho", hint: "La parte más ancha de las costillas, de un lado al otro.", color: "#9a6b3f" },
];

type Step = "animal" | "referencia" | "fotos" | "lateral" | "trasera" | "resultado";

function PesoIA() {
  const preAnimal = useSearchParams().get("animal");
  const animals = useLiveQuery(() => getDB().animals.where("status").equals("activo").sortBy("name"), [], []);
  const allWeights = useLiveQuery(() => getDB().weight_records.toArray(), [], []);

  const [animalId, setAnimalId] = useState<string | null>(preAnimal);
  const [adding, setAdding] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(preAnimal ? "referencia" : "animal");
  const [mode, setMode] = useState<"fotos" | "cinta">("fotos");
  const [refCm, setRefCm] = useState("100");
  const [girth, setGirth] = useState("");
  const [length, setLength] = useState("");
  const [side, setSide] = useState<ProcessedPhoto | null>(null);
  const [rear, setRear] = useState<ProcessedPhoto | null>(null);
  const [sideMarks, setSideMarks] = useState<{ segs: Record<string, Segment>; w: number } | null>(null);
  const [rearMarks, setRearMarks] = useState<{ segs: Record<string, Segment>; w: number } | null>(null);
  const [estimate, setEstimate] = useState<WeightEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  const animal = animals.find((a) => a.id === animalId) ?? null;
  const records = useMemo(() => allWeights.filter((w) => w.animal_id === animalId), [allWeights, animalId]);
  const calib = useMemo(() => calibrationFactor(allWeights), [allWeights]);

  const onSide = useCallback((segs: Record<string, Segment> | null, w: number) => setSideMarks(segs ? { segs, w } : null), []);
  const onRear = useCallback((segs: Record<string, Segment> | null, w: number) => setRearMarks(segs ? { segs, w } : null), []);

  function calcTape() {
    const g = Number(girth.replace(",", "."));
    const l = Number(length.replace(",", "."));
    const msg = checkMeasures(g, l);
    if (msg) return setError(msg);
    setError(null);
    setEstimate(estimateFromTape(g, l));
    setStep("resultado");
  }

  function calcPhotos() {
    if (!sideMarks || !rearMarks) return;
    try {
      const e = estimateFromPhotos({
        referenceCm: Number(refCm),
        side: { reference: sideMarks.segs.reference, length: sideMarks.segs.length, depth: sideMarks.segs.depth, imageWidth: sideMarks.w },
        rear: { reference: rearMarks.segs.reference, width: rearMarks.segs.width, imageWidth: rearMarks.w },
      });
      const msg = checkMeasures(e.girthCm, e.lengthCm);
      if (msg) return setError(msg);
      setError(null);
      setEstimate(e);
      setStep("resultado");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo calcular.");
    }
  }

  async function save() {
    if (!animalId || !estimate || saving) return;
    setSaving(true);
    try {
      await saveEstimate({
        animalId,
        estimate,
        referenceCm: mode === "fotos" ? Number(refCm) : null,
        side: mode === "fotos" ? side : null,
        rear: mode === "fotos" ? rear : null,
        source: mode,
      });
      setSaved(true);
      // Sube al inicio para que se vea el aviso de "Guardado" con el peso
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? `No se pudo guardar: ${e.message}` : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  function restart() {
    setSide(null);
    setRear(null);
    setSideMarks(null);
    setRearMarks(null);
    setEstimate(null);
    setSaved(false);
    setGirth("");
    setLength("");
    setStep("referencia");
  }

  const back = (to: Step) => (
    <button type="button" onClick={() => setStep(to)} aria-label="Atrás" className="boton-redondo">
      <ArrowLeft aria-hidden className="size-6" strokeWidth={2.25} />
    </button>
  );

  const progress = (n: number) => (
    <div className="flex flex-col gap-2">
      <div aria-hidden className="grid grid-cols-3 gap-1.5">
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-1.5 rounded-full ${i <= n ? "bg-pasto-500" : "bg-linea"}`} />
        ))}
      </div>
      <p className="text-base font-semibold text-pasto-700">
        Paso {n} de 3{animal ? `, ${animal.name}` : ""}
      </p>
    </div>
  );

  if (step === "animal") {
    return (
      <AppShell title="Peso IA">
        <p className="text-base">¿A qué animal vas a pesar?</p>
        <SelectAnimals
          animals={animals}
          multiple={false}
          value={animalId ? [animalId] : []}
          onChange={(ids) => {
            setAnimalId(ids[0] ?? null);
            if (ids[0]) setStep("referencia");
          }}
          onAddNew={(n) => setAdding(n)}
        />
        <QuickAddAnimal
          key={adding ?? "x"}
          open={adding !== null}
          initialName={adding ?? ""}
          onClose={() => setAdding(null)}
          onCreated={(id) => {
            setAnimalId(id);
            setAdding(null);
            setStep("referencia");
          }}
        />
      </AppShell>
    );
  }

  if (step === "referencia") {
    return (
      <AppShell title="Peso IA" action={back("animal")}>
        {progress(1)}
        <Choice<"fotos" | "cinta">
          name="Cómo medir"
          value={mode}
          onChange={setMode}
          columns={2}
          options={[
            { value: "fotos", label: "Con 2 fotos" },
            { value: "cinta", label: "Medí con cinta" },
          ]}
        />
        {mode === "fotos" ? (
          <>
            <div className="flex gap-3 tarjeta p-4 text-base">
              <Ruler aria-hidden className="size-7 shrink-0 text-sol-700" />
              <div>
                <p className="font-bold">Pon una vara de medida conocida junto al animal</p>
                <p>
                  En el suelo, al lado del animal y a la misma distancia de la cámara. Que se vea completa en la foto
                  de lado y en la de atrás. Toma las fotos desde unos 3 a 4 metros, a la altura del lomo.
                </p>
              </div>
            </div>
            <Field label="Largo de la vara (cm)" htmlFor="vara">
              <input id="vara" inputMode="decimal" value={refCm} onChange={(e) => setRefCm(e.target.value)} className={inputClass} />
            </Field>
            <Button onClick={() => (Number(refCm) > 10 ? setStep("fotos") : setError("Escribe el largo de la vara en cm."))}>
              Siguiente: fotos
            </Button>
          </>
        ) : (
          <>
            <p className="text-base">Si tienes cinta métrica, es lo más preciso que hay sin báscula.</p>
            <Field label="Perímetro del pecho (cm)" htmlFor="pt" hint="La vuelta completa justo detrás de las patas delanteras.">
              <input id="pt" inputMode="decimal" value={girth} onChange={(e) => setGirth(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Largo del cuerpo (cm)" htmlFor="lc" hint="De la punta del hombro a la punta de la nalga.">
              <input id="lc" inputMode="decimal" value={length} onChange={(e) => setLength(e.target.value)} className={inputClass} />
            </Field>
            <Button onClick={calcTape}>Calcular peso</Button>
          </>
        )}
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
      </AppShell>
    );
  }

  if (step === "fotos") {
    return (
      <AppShell title="Peso IA" action={back("referencia")}>
        {progress(2)}
        <p className="text-base font-semibold">Foto de lado</p>
        <LiveCamera view="lateral" value={side} onChange={(p) => { setSide(p); setSideMarks(null); }} />
        <p className="text-base font-semibold">Foto de atrás</p>
        <LiveCamera view="trasera" value={rear} onChange={(p) => { setRear(p); setRearMarks(null); }} />
        <Button disabled={!side || !rear} onClick={() => setStep("lateral")}>
          Siguiente: marcar medidas
        </Button>
      </AppShell>
    );
  }

  if (step === "lateral" && side) {
    return (
      <AppShell title="Peso IA" action={back("fotos")}>
        {progress(3)}
        <MarkPoints key={side.originalSize} blob={side.blob} specs={SIDE_SPECS} onChange={onSide} />
        <Button disabled={!sideMarks} onClick={() => setStep("trasera")}>
          Siguiente: foto de atrás
        </Button>
      </AppShell>
    );
  }

  if (step === "trasera" && rear) {
    return (
      <AppShell title="Peso IA" action={back("lateral")}>
        {progress(3)}
        <MarkPoints key={rear.originalSize} blob={rear.blob} specs={REAR_SPECS} onChange={onRear} />
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
        <Button disabled={!rearMarks} onClick={calcPhotos} Icon={Scale}>
          Calcular peso
        </Button>
      </AppShell>
    );
  }

  // Resultado
  return (
    <AppShell title="Peso IA" action={!saved ? back(mode === "fotos" ? "trasera" : "referencia") : undefined}>
      {saved && estimate && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl bg-pasto-100 p-4 text-pasto-900">
          <CircleCheck aria-hidden className="mt-0.5 size-8 shrink-0" strokeWidth={2.5} />
          <p className="text-base">
            <strong>Guardado.</strong> {animal?.name} pesa aprox. <strong>{formatWeight(estimate.weightKg)}</strong> (± {formatWeight(estimate.marginKg)}).
          </p>
        </div>
      )}
      {estimate && (
        <section className="flex flex-col gap-2 tarjeta p-5" aria-live="polite">
          <p className="text-base">Peso estimado de {animal?.name}</p>
          <p className="text-2xl font-extrabold leading-tight tabular-nums">{formatWeight(estimate.weightKg)}</p>
          <p className="text-base font-semibold text-tierra-700">
            ± {formatWeight(estimate.marginKg)} (± {estimate.marginPct} %)
          </p>
          <p className="text-base">
            Entre {formatWeight(estimate.weightKg - estimate.marginKg)} y {formatWeight(estimate.weightKg + estimate.marginKg)}.
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-base">
            <dt>Perímetro del pecho</dt>
            <dd className="text-right font-bold tabular-nums">{cm(estimate.girthCm)}</dd>
            <dt>Largo del cuerpo</dt>
            <dd className="text-right font-bold tabular-nums">{cm(estimate.lengthCm)}</dd>
            <dt>Fórmula de Quetelet</dt>
            <dd className="text-right font-bold tabular-nums">{formatWeight(estimate.queteletKg)}</dd>
          </dl>
          {calib && (
            <p className="mt-2 rounded-xl bg-sol-100 p-3 text-base">
              Según {calib.pairs} {calib.pairs === 1 ? "comparación" : "comparaciones"} con báscula, tus estimaciones salen{" "}
              {calib.factor >= 1 ? `${Math.round((calib.factor - 1) * 100)} % abajo` : `${Math.round((1 - calib.factor) * 100)} % arriba`}.
              Ajustado: <strong>{formatWeight(Math.round(estimate.weightKg * calib.factor * 10) / 10)}</strong>
            </p>
          )}
          <p className="mt-2 text-sm text-tenue">
            Es una estimación con la fórmula de Schaeffer. Para vender por peso, usa una báscula.
          </p>
        </section>
      )}
      {saved ? (
        <>
          <Button variant="secundario" onClick={restart}>Pesar otra vez</Button>
          {animal && <ButtonLink href={`/ganado/ficha?id=${animal.id}`} variant="suave">Ver ficha de {animal.name}</ButtonLink>}
        </>
      ) : (
        <>
          {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
          <Button Icon={Save} onClick={save} disabled={saving}>{saving ? "Guardando…" : "Guardar estimación"}</Button>
        </>
      )}

      {animal && (
        <>
          <section className="flex flex-col gap-2 tarjeta p-4">
            <h2 className="text-lg font-bold">Evolución del peso</h2>
            <WeightChart records={records} />
          </section>
          <WeightsSection animalId={animal.id} chart={false} />
        </>
      )}
      <Link href="/peso" onClick={() => { restart(); setStep("animal"); }} className="inline-flex min-h-12 items-center justify-center text-base font-semibold text-pasto-700">
        Pesar otro animal
      </Link>
    </AppShell>
  );
}

export default function PesoPage() {
  return (
    <Suspense>
      <PesoIA />
    </Suspense>
  );
}
