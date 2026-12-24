"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Camera, ChevronLeft, ChevronRight, FileSpreadsheet } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { listMilk, litros, milkTotal, usd, type MilkDay } from "@/lib/db/milk";
import { downloadExcel } from "@/lib/export/excel";
import { buildMilkSheets, milkFileName, monthLabel, summarizeMonth } from "@/lib/export/milk-excel";
import { usePhotoUrl } from "@/lib/images/photo-url";

function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Resumen del mes, detalle de cada día y Excel. Solo para el dueño: aquí mira, no registra. */
export function MesLeche() {
  const today = todayISO();
  const all = useLiveQuery(() => listMilk(), [], [] as MilkDay[]);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [verId, setVerId] = useState<string | null>(null);
  const [excelMsg, setExcelMsg] = useState<string | null>(null);

  const monthRows = useMemo(() => all.filter((r) => r.record_date.startsWith(month)).reverse(), [all, month]);
  const summary = useMemo(() => summarizeMonth(monthRows), [monthRows]);
  const ver = all.find((r) => r.id === verId) ?? null;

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
          <p className="truncate text-xl font-bold leading-tight tabular-nums">{litros(summary.liters)}</p>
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
        <p className="tarjeta px-4 py-3 text-base">Sin registros este mes. Los litros los anota tu colaborador.</p>
      ) : (
        <ul className="divide-y divide-linea tarjeta px-4" aria-label="Días del mes">
          {monthRows.map((r) => {
            const t = milkTotal(r);
            return (
              <li key={r.id}>
                <button type="button" onClick={() => setVerId(r.id)} className="flex min-h-14 w-full items-center justify-between gap-2 py-2 text-left">
                  <span className="text-base font-semibold tabular-nums">
                    {formatDateEC(r.record_date)}
                    {r.photo_url && <Camera aria-label="con foto" className="ml-2 inline size-5 text-pasto-700" />}
                  </span>
                  <span className="text-right text-sm tabular-nums text-tenue">
                    <strong className="text-base text-tinta">{litros(r.liters)} L</strong>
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

      <Sheet open={ver !== null} title={ver ? formatDateEC(ver.record_date) : "Leche"} onClose={() => setVerId(null)}>
        {ver && <Dia dia={ver} />}
      </Sheet>
    </section>
  );
}

function Dia({ dia }: { dia: MilkDay }) {
  const foto = usePhotoUrl(dia.photo_url);
  const total = milkTotal(dia);
  return (
    <>
      <p className="text-base">
        <strong className="text-2xl">{litros(dia.liters)} litros</strong>
        <br />
        {total != null ? `${usd(dia.price_per_liter!)} por litro = ${usd(total)}` : "Sin precio. Ponlo en Precio por litro."}
      </p>
      {dia.notes && <p className="text-base">Notas: {dia.notes}</p>}
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob local o URL firmada
        <img src={foto} alt="Foto de evidencia" className="max-h-[60dvh] w-full rounded-2xl bg-white object-contain" />
      ) : (
        <p className="text-base text-tenue">{dia.photo_url ? "La foto se ve cuando haya señal." : "Sin foto de evidencia."}</p>
      )}
    </>
  );
}
