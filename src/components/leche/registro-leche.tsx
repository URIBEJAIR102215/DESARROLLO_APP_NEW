"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Save } from "lucide-react";
import { useRef, useState } from "react";
import { PhotoPicker } from "@/components/photo-picker";
import { AvisoGuardado } from "@/components/ui/aviso-guardado";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { textoError } from "@/lib/db/error-guardar";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { litros, milkForDate, paraCampo, saveMilk } from "@/lib/db/milk";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { parseDecimal } from "@/lib/units/numero";

/** Leche del día: la anota el empleado. Sin precio, sin totales y sin resumen del mes. */
export function RegistroLeche() {
  const today = todayISO();
  const [date, setDate] = useState(today);
  const existing = useLiveQuery(async () => (date ? ((await milkForDate(date)) ?? null) : null), [date], null);
  const [liters, setLiters] = useState("");
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  // null = no se han tocado: si el día ya tenía notas, se conservan
  const [notes, setNotes] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  /** Carga en el formulario lo que ya hay de ese día (para corregirlo). */
  const pedido = useRef("");
  async function loadDay(d: string) {
    pedido.current = d;
    setDate(d);
    setSaved(null);
    setError(null);
    setPhoto(null);
    setLiters("");
    setNotes(null);
    const r = d ? await milkForDate(d) : undefined;
    if (pedido.current !== d) return; // ya eligió otro día mientras se leía este
    // En un teléfono lento la persona pudo escribir mientras se leía: lo suyo no se pisa
    setLiters((v) => v || paraCampo(r?.liters));
    setNotes((v) => v ?? r?.notes ?? null);
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const r = await saveMilk({ record_date: date, liters: parseDecimal(liters) ?? NaN, photo, notes: notes ?? undefined });
      setSaved(`${formatDateEC(r.record_date)}: ${litros(r.liters)} litros${r.photo_url ? ", con foto." : "."}`);
      setLiters("");
      setNotes(null);
      setPhoto(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(textoError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AvisoGuardado texto={saved} onClose={() => setSaved(null)} />

      <section aria-labelledby="registrar" className="flex flex-col gap-4">
        <h2 id="registrar" className="text-lg font-bold">
          Leche del día
        </h2>
        <Field label="Día" htmlFor="fleche">
          <input id="fleche" type="date" max={today} value={date} onChange={(e) => void loadDay(e.target.value)} className={inputClass} />
        </Field>
        {existing && !liters && (
          <p className="rounded-xl bg-sol-100 px-4 py-3 text-base text-sol-900">
            Este día ya tiene <strong>{litros(existing.liters)} litros</strong>.{" "}
            <button type="button" onClick={() => void loadDay(date)} className="-my-2 inline-flex min-h-11 items-center font-bold underline">
              Corregirlo
            </button>
          </p>
        )}
        <Field label="Litros" htmlFor="litros">
          <input id="litros" inputMode="decimal" value={liters} onChange={(e) => setLiters(e.target.value)} className={`${inputClass} text-2xl font-bold`} autoComplete="off" />
        </Field>
        <PhotoPicker value={photo} onChange={setPhoto} label="Foto de evidencia (báscula o marca del tacho)" />
        {existing?.photo_url && !photo && <p className="-mt-2 text-base">Este día ya tiene foto. Toma otra solo si quieres cambiarla.</p>}
        <Field label="Notas (opcional)" htmlFor="nleche">
          <input id="nleche" value={notes ?? existing?.notes ?? ""} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {error && (
          <p role="alert" className="rounded-xl bg-alerta-100 px-4 py-3 text-base font-semibold text-alerta-900">
            {error}
          </p>
        )}
        <Button Icon={Save} onClick={() => void save()} disabled={saving}>
          {saving ? "Guardando…" : existing ? "Guardar (reemplaza el del día)" : "Guardar leche"}
        </Button>
      </section>
    </>
  );
}
