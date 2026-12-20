"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Camera, ChevronLeft, ChevronRight, CircleCheck, FileSpreadsheet, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { PhotoPicker } from "@/components/photo-picker";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { useRol } from "@/lib/auth/session";
import { lastMilkPrice, listMilk, vigenteDesde, milkForDate, milkTotal, parseDecimal, saveMilk, type MilkDay } from "@/lib/db/milk";
import { downloadExcel } from "@/lib/export/excel";
import { buildMilkSheets, milkFileName, monthLabel, summarizeMonth } from "@/lib/export/milk-excel";
import type { ProcessedPhoto } from "@/lib/images/compress";

/** 6.75 → "$6,75" */
const usd = (n: number) => n.toLocaleString("es-EC", { style: "currency", currency: "USD" });
/** 15.5 → "15,5" */
const num = (n: number) => n.toLocaleString("es-EC", { maximumFractionDigits: 2 });
const toInput = (n: number | null | undefined) => (n == null ? "" : String(n).replace(".", ","));

function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function LechePage() {
  const today = todayISO();
  // El precio y el dinero son solo del dueño
  const dueno = useRol() === "dueno";
  const all = useLiveQuery(() => listMilk(), [dueno], [] as MilkDay[]);
  const lastPrice = useLiveQuery(() => lastMilkPrice(), [dueno], null);

  const [date, setDate] = useState(today);
  const desde = useLiveQuery(() => vigenteDesde(date), [dueno, date], null);
  const [liters, setLiters] = useState("");
  const [price, setPrice] = useState("");
  const [priceTouched, setPriceTouched] = useState(false);
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [excelMsg, setExcelMsg] = useState<string | null>(null);

  // El precio se llena solo con el último usado, hasta que el usuario lo cambie
  const priceText = priceTouched ? price : toInput(lastPrice);
  const existing = all.find((r) => r.record_date === date) ?? null;

  const litersN = parseDecimal(liters);
  const priceN = parseDecimal(priceText);
  const preview =
    litersN && litersN > 0 && priceN != null && Number.isFinite(priceN) ? milkTotal({ liters: litersN, price_per_liter: priceN }) : null;

  const monthRows = useMemo(() => all.filter((r) => r.record_date.startsWith(month)).reverse(), [all, month]);
  const summary = useMemo(() => summarizeMonth(monthRows), [monthRows]);

  /** Carga en el formulario lo que ya hay de ese día (para corregirlo). */
  async function loadDay(d: string) {
    setDate(d);
    setSaved(null);
    setError(null);
    setPhoto(null);
    const r = d ? await milkForDate(d) : undefined;
    setLiters(toInput(r?.liters));
    setNotes(r?.notes ?? "");
    if (r) {
      setPrice(toInput(r.price_per_liter));
      setPriceTouched(true);
    } else {
      setPrice("");
      setPriceTouched(false);
    }
  }

  async function save() {
    setError(null);
    setSaving(true);
    try {
      const r = await saveMilk({
        record_date: date,
        liters: litersN ?? NaN,
        price_per_liter: dueno ? priceN : null,
        photo,
        notes,
      });
      const total = milkTotal(r);
      setSaved(
        `${formatDateEC(r.record_date)}: ${num(r.liters)} litros` +
          (!dueno ? "" : r.price_per_liter != null ? ` × ${usd(r.price_per_liter)} = ${usd(total!)}` : " (sin precio)") +
          (r.photo_url ? ", con foto." : "."),
      );
      setMonth(r.record_date.slice(0, 7));
      setLiters("");
      setNotes("");
      setPhoto(null);
      // El precio se queda como estaba: casi siempre es el mismo toda la semana
      setPrice(toInput(r.price_per_liter));
      setPriceTouched(r.price_per_liter != null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  async function excel() {
    setExcelMsg(null);
    try {
      if (all.length === 0) return setExcelMsg("Todavía no hay leche registrada.");
      await downloadExcel(buildMilkSheets(all), milkFileName(today));
      setExcelMsg("Listo. Revisa tus descargas: una hoja por mes.");
    } catch (e) {
      setExcelMsg(e instanceof Error ? `No se pudo crear el Excel: ${e.message}` : "No se pudo crear el Excel");
    }
  }

  return (
    <AppShell title="Leche">
      {saved && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl bg-pasto-100 p-4 text-pasto-900">
          <CircleCheck aria-hidden className="mt-0.5 size-8 shrink-0" strokeWidth={2.5} />
          <p className="text-base">
            <strong>Guardado.</strong> {saved}
          </p>
        </div>
      )}

      <section aria-labelledby="registrar" className="flex flex-col gap-4 tarjeta p-4">
        <h2 id="registrar" className="text-lg font-bold">
          Leche del día
        </h2>
        <Field label="Día" htmlFor="fleche">
          <input id="fleche" type="date" max={today} value={date} onChange={(e) => void loadDay(e.target.value)} className={inputClass} />
        </Field>
        {existing && !liters && (
          <p className="rounded-xl bg-sol-100 px-4 py-3 text-base text-sol-900">
            Este día ya tiene <strong>{num(existing.liters)} litros</strong>.{" "}
            <button type="button" onClick={() => void loadDay(date)} className="-my-2 inline-flex min-h-11 items-center font-bold underline">
              Corregirlo
            </button>
          </p>
        )}
        <Field label="Litros" htmlFor="litros">
          <input id="litros" inputMode="decimal" value={liters} onChange={(e) => setLiters(e.target.value)} className={`${inputClass} text-2xl font-bold`} autoComplete="off" />
        </Field>
        {dueno && (
          <Field label="Precio por litro (USD)" htmlFor="precio" hint={`Se llena solo con el último precio. Cámbialo cuando cambie.${desde ? ` El de este día rige desde el ${formatDateEC(desde)}.` : ""}`}>
            <input
              id="precio"
              inputMode="decimal"
              value={priceText}
              onChange={(e) => {
                setPrice(e.target.value);
                setPriceTouched(true);
              }}
              className={inputClass}
              autoComplete="off"
            />
          </Field>
        )}
        {dueno && preview != null && (
          <p className="rounded-xl bg-pasto-100 p-3 text-base" aria-live="polite">
            Total del día: <strong>{usd(preview)}</strong>
          </p>
        )}
        <PhotoPicker value={photo} onChange={setPhoto} label="Foto de evidencia (báscula o marca del tacho)" />
        {existing?.photo_url && !photo && <p className="-mt-2 text-base">Este día ya tiene foto. Toma otra solo si quieres cambiarla.</p>}
        <Field label="Notas (opcional)" htmlFor="nleche">
          <input id="nleche" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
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

      {/* El empleado solo registra: sin resumen del mes ni Excel */}
      {dueno && (
        <section aria-labelledby="mes" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Mes anterior" className="boton-redondo">
              <ChevronLeft aria-hidden className="size-6" strokeWidth={2.25} />
            </button>
            <h2 id="mes" className="text-lg font-bold">
              {monthLabel(month)}
            </h2>
            <button type="button" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Mes siguiente" className="boton-redondo">
              <ChevronRight aria-hidden className="size-6" strokeWidth={2.25} />
            </button>
          </div>
          <div className="grid grid-cols-3 divide-x divide-linea tarjeta py-3" aria-label="Resumen del mes">
            <div className="min-w-0 px-3">
              <p className="truncate text-xl font-bold leading-tight tabular-nums">{num(summary.liters)}</p>
              <p className="text-sm font-medium text-tenue">Litros</p>
            </div>
            <div className="min-w-0 px-3">
              <p className="truncate text-xl font-bold leading-tight tabular-nums">{usd(summary.money)}</p>
              <p className="text-sm font-medium text-tenue">Dinero</p>
            </div>
            <div className="min-w-0 px-3">
              <p className="truncate text-xl font-bold leading-tight tabular-nums">{summary.days}</p>
              <p className="text-sm font-medium text-tenue">Días</p>
            </div>
          </div>
          {monthRows.length === 0 ? (
            <p className="tarjeta px-4 py-3 text-base">Sin registros este mes.</p>
          ) : (
            <ul className="divide-y divide-linea tarjeta px-4" aria-label="Días del mes">
              {monthRows.map((r) => {
                const t = milkTotal(r);
                return (
                  <li key={r.id}>
                    <button type="button" onClick={() => void loadDay(r.record_date)} className="flex min-h-14 w-full items-center justify-between gap-2 py-2 text-left">
                      <span className="text-base font-semibold tabular-nums">
                        {formatDateEC(r.record_date)}
                        {r.photo_url && <Camera aria-label="con foto" className="ml-2 inline size-5 text-pasto-700" />}
                      </span>
                      <span className="text-right text-sm tabular-nums text-tenue">
                        <strong className="text-base text-tinta">{num(r.liters)} L</strong>
                        <br />
                        {t != null ? `${usd(r.price_per_liter!)} c/u = ${usd(t)}` : "sin precio"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <Button variant="secundario" className="w-full" Icon={FileSpreadsheet} onClick={() => void excel()}>
            Descargar Excel de leche
          </Button>
          {excelMsg && (
            <p role="status" className="text-base">
              {excelMsg}
            </p>
          )}
        </section>
      )}
    </AppShell>
  );
}
