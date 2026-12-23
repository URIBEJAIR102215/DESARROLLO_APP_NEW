"use client";

import { ArrowLeft, RotateCcw, Scale } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { LiveCamera } from "@/components/peso/live-camera";
import { MarkPoints, type SegmentSpec } from "@/components/peso/mark-points";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { kgToLb } from "@/lib/units/weight";
import { edadPorPeso, textoEdad } from "@/lib/weight/edad";
import {
  checkMeasures, estimateFromPhotos, estimateFromTape, type Segment, type WeightEstimate,
} from "@/lib/weight/zoometry";

/** 189.8 → "189,8 cm" */
const cm = (n: number) => `${n.toLocaleString("es-EC", { maximumFractionDigits: 1 })} cm`;
const numero = (texto: string) => Number(texto.replace(",", "."));
const entero = (n: number) => Math.round(n).toLocaleString("es-EC");

const GUIA = [
  "Pon al animal de perfil, quieto y que se vea completo.",
  "Busca un terreno plano.",
  "Deja en el suelo, junto a él, una vara que hayas medido.",
  "Aléjate 3 o 4 metros, con la cámara a la altura del costado.",
  "Que haya buena luz y nada lo tape.",
  "Toma una foto de lado y otra de atrás.",
];

const SIDE_SPECS: SegmentSpec[] = [
  { key: "reference", label: "Vara", hint: "Toca un extremo de la vara y luego el otro.", color: "#e0a800" },
  { key: "length", label: "Largo del cuerpo", hint: "De la punta del hombro a la punta de la nalga (isquion).", color: "#2a6fb5" },
  { key: "depth", label: "Alto del pecho", hint: "Justo detrás de la pata delantera: de la cruz (arriba) al pecho (abajo).", color: "#c8321e" },
];
const REAR_SPECS: SegmentSpec[] = [
  { key: "reference", label: "Vara", hint: "Toca un extremo de la vara y luego el otro.", color: "#e0a800" },
  { key: "width", label: "Ancho del pecho", hint: "La parte más ancha de las costillas, de un lado al otro.", color: "#9a6b3f" },
];

type Step = "referencia" | "fotos" | "lateral" | "trasera" | "resultado";

/** Calculadora de peso al momento. No guarda nada: ni las fotos ni el resultado. */
export default function PesoIA() {
  const [step, setPaso] = useState<Step>("referencia");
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

  /** Cambia de paso sin arrastrar el error del anterior. */
  function setStep(s: Step) {
    setError(null);
    setPaso(s);
    window.scrollTo({ top: 0 });
  }

  const onSide = useCallback((segs: Record<string, Segment> | null, w: number) => setSideMarks(segs ? { segs, w } : null), []);
  const onRear = useCallback((segs: Record<string, Segment> | null, w: number) => setRearMarks(segs ? { segs, w } : null), []);

  function calcTape() {
    const g = numero(girth);
    const l = numero(length);
    const msg = checkMeasures(g, l);
    if (msg) return setError(msg);
    setEstimate(estimateFromTape(g, l));
    setStep("resultado");
  }

  function calcPhotos() {
    if (!sideMarks || !rearMarks) return;
    try {
      const e = estimateFromPhotos({
        referenceCm: numero(refCm),
        side: { reference: sideMarks.segs.reference, length: sideMarks.segs.length, depth: sideMarks.segs.depth, imageWidth: sideMarks.w },
        rear: { reference: rearMarks.segs.reference, width: rearMarks.segs.width, imageWidth: rearMarks.w },
      });
      const msg = checkMeasures(e.girthCm, e.lengthCm);
      if (msg) return setError(msg);
      setEstimate(e);
      setStep("resultado");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo calcular.");
    }
  }

  function restart() {
    setSide(null);
    setRear(null);
    setSideMarks(null);
    setRearMarks(null);
    setEstimate(null);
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
        Paso {n} de 3
      </p>
    </div>
  );

  if (step === "referencia") {
    return (
      <AppShell
        title="Peso IA"
        action={
          <Link href="/cuenta" aria-label="Volver" className="boton-redondo">
            <ArrowLeft aria-hidden className="size-6" strokeWidth={2.25} />
          </Link>
        }
      >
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
            <section aria-labelledby="guia" className="flex flex-col gap-3 tarjeta p-4">
              <h2 id="guia" className="text-lg font-bold">Antes de tomar las fotos</h2>
              <ol className="flex flex-col gap-2.5">
                {GUIA.map((texto, i) => (
                  <li key={texto} className="flex items-start gap-3 text-base">
                    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-pasto-100 text-sm font-bold text-pasto-900">
                      {i + 1}
                    </span>
                    {texto}
                  </li>
                ))}
              </ol>
            </section>
            <Field label="Largo de la vara (cm)" htmlFor="vara">
              <input id="vara" inputMode="decimal" value={refCm} onChange={(e) => setRefCm(e.target.value)} className={inputClass} />
            </Field>
            <Button onClick={() => (numero(refCm) > 10 ? setStep("fotos") : setError("Escribe el largo de la vara en cm."))}>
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
            <Button onClick={calcTape} Icon={Scale}>Calcular Peso Animal</Button>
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
          Calcular Peso Animal
        </Button>
      </AppShell>
    );
  }

  if (!estimate) return null;
  const edad = edadPorPeso(estimate.weightKg, estimate.marginKg);
  return (
    <AppShell title="Peso IA" action={back(mode === "fotos" ? "trasera" : "referencia")}>
      <section className="flex flex-col gap-3 tarjeta p-5" aria-live="polite" aria-label="Resultado">
        <p className="text-base">Peso estimado</p>
        <div className="grid grid-cols-2 divide-x divide-linea">
          <p className="text-4xl font-extrabold leading-tight tabular-nums">
            {entero(kgToLb(estimate.weightKg))} <span className="text-xl font-bold">lb</span>
          </p>
          <p className="pl-4 text-4xl font-extrabold leading-tight tabular-nums">
            {entero(estimate.weightKg)} <span className="text-xl font-bold">kg</span>
          </p>
        </div>
        <p className="text-base font-semibold text-tierra-700">
          ± {entero(kgToLb(estimate.marginKg))} lb / {entero(estimate.marginKg)} kg (± {estimate.marginPct} %)
        </p>
        <div className="border-t border-linea pt-3">
          <p className="text-base">Edad estimada</p>
          <p className="text-2xl font-bold leading-tight">{textoEdad(edad)}</p>
          <p className="text-base font-semibold">{edad.etapa}</p>
          <p className="mt-1 text-sm text-tenue">
            Es una etapa aproximada según el peso, no la edad exacta. En pastoreo suelen crecer más lento, así que puede tener más edad.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-linea pt-3 text-base">
          <dt>Perímetro del pecho</dt>
          <dd className="text-right font-bold tabular-nums">{cm(estimate.girthCm)}</dd>
          <dt>Largo del cuerpo</dt>
          <dd className="text-right font-bold tabular-nums">{cm(estimate.lengthCm)}</dd>
        </dl>
        <p className="text-sm text-tenue">
          Es una estimación con la fórmula de Schaeffer y no se guarda. Para vender por peso, usa una báscula.
        </p>
      </section>
      <Button variant="secundario" Icon={RotateCcw} onClick={restart}>Calcular otro</Button>
    </AppShell>
  );
}
