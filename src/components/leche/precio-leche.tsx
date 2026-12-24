"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Save } from "lucide-react";
import { useState } from "react";
import { AvisoGuardado } from "@/components/ui/aviso-guardado";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { textoError } from "@/lib/db/error-guardar";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { guardarPrecioLeche, lastMilkPrice, paraCampo, usd, vigenteDesde } from "@/lib/db/milk";
import { parseDecimal } from "@/lib/units/numero";

/** Precio por litro, solo para el dueño: los litros los anota el empleado. */
export function PrecioLeche() {
  const today = todayISO();
  const actual = useLiveQuery(() => lastMilkPrice(), [], null);
  const rige = useLiveQuery(() => vigenteDesde(today), [today], null);
  /** null = sin tocar: muestra el último precio */
  const [price, setPrice] = useState<string | null>(null);
  const [desde, setDesde] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const p = await guardarPrecioLeche(desde, parseDecimal(price ?? paraCampo(actual), { miles: false }) ?? NaN);
      setSaved(`${usd(p)} por litro desde el ${formatDateEC(desde)}.`);
      setPrice(null);
      setDesde(today);
    } catch (e) {
      setError(textoError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="precio-titulo" className="flex flex-col gap-4">
      <h2 id="precio-titulo" className="text-lg font-bold">
        Precio por litro
      </h2>
      <div className="grid grid-cols-[2fr_3fr] gap-3">
        <Field label="Precio (USD)" htmlFor="precio">
          <input id="precio" inputMode="decimal" value={price ?? paraCampo(actual)} onChange={(e) => setPrice(e.target.value)} className={inputClass} autoComplete="off" />
        </Field>
        <Field label="Desde el día" htmlFor="precio-desde">
          <input id="precio-desde" type="date" max={today} value={desde} onChange={(e) => setDesde(e.target.value)} className={inputClass} />
        </Field>
      </div>
      <p className="-mt-2 text-sm text-tenue">
        {rige ? `El de ahora rige desde el ${formatDateEC(rige)}. Cámbialo solo cuando cambie.` : "Si ya hay días anotados, elige el primero para que todos tengan precio."}
      </p>
      <AvisoGuardado texto={saved} onClose={() => setSaved(null)} />
      {error && (
        <p role="alert" className="rounded-xl bg-alerta-100 px-4 py-3 text-base font-semibold text-alerta-900">
          {error}
        </p>
      )}
      <Button Icon={Save} onClick={() => void save()} disabled={saving || (price === null && desde === today)}>
        {saving ? "Guardando…" : "Guardar precio"}
      </Button>
    </section>
  );
}
