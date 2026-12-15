"use client";

import { Baby, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { AlertLevel, FarmAlert } from "@/lib/alerts/alerts";
import { daysBetween, formatDateEC, todayISO } from "@/lib/dates/dates";

const STYLE: Record<AlertLevel, { box: string; dot: string; word: string }> = {
  rojo: { box: "border-alerta-700 bg-alerta-100 text-alerta-900", dot: "bg-alerta-500", word: "URGENTE" },
  amarillo: { box: "border-sol-700 bg-sol-100 text-sol-900", dot: "bg-sol-500", word: "PRÓXIMO" },
  verde: { box: "border-pasto-700 bg-pasto-100 text-pasto-900", dot: "bg-pasto-500", word: "AL DÍA" },
};

/**
 * Una alerta: "Luna - URGENTE - Desparasitación - 13/12/2026".
 * Las de salud abren Salud con el animal y la categoría ya elegidos (1 toque);
 * las de parto abren la ficha.
 */
function AlertRow({ a, today }: { a: FarmAlert; today: string }) {
  const s = STYLE[a.level];
  const href =
    a.kind === "salud" ? `/salud?animal=${a.animal_id}&categoria=${a.category}` : `/ganado/ficha?id=${a.animal_id}`;
  if (a.priority) {
    // Vaca por parir: máxima prioridad, se ve distinta a todo lo demás
    const d = daysBetween(today, a.date);
    const when = d > 1 ? `faltan ${d} días` : d === 1 ? "falta 1 día" : d === 0 ? "es hoy" : `pasó hace ${-d} ${d === -1 ? "día" : "días"}`;
    return (
      <li>
        <Link
          href={href}
          className="flex min-h-20 items-center gap-3 rounded-2xl border-4 border-alerta-900 bg-alerta-700 px-3 py-3 text-white shadow-lg active:scale-[0.98]"
        >
          <Baby aria-hidden className="size-9 shrink-0" strokeWidth={2.5} />
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-bold">
              {a.animal_name}: ¡POR PARIR!
            </span>
            <span className="block text-base font-bold">
              Vigílala. Parto estimado {formatDateEC(a.date)} ({when}).
            </span>
          </span>
          <ChevronRight aria-hidden className="size-7 shrink-0" strokeWidth={2.5} />
        </Link>
      </li>
    );
  }
  return (
    <li>
      <Link
        href={href}
        className={`flex min-h-16 items-center gap-3 rounded-2xl border-2 px-3 py-2 active:scale-[0.98] ${s.box}`}
      >
        <span className={`size-5 shrink-0 rounded-full ${s.dot}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-bold">
            {a.animal_name}, {a.label}
          </span>
          <span className="block text-base">
            {s.word}, {formatDateEC(a.date)}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-6 shrink-0" strokeWidth={2.5} />
      </Link>
    </li>
  );
}

/** Semáforo: rojos y amarillos siempre visibles; los verdes se despliegan. */
export function AlertsList({ alerts }: { alerts: FarmAlert[] }) {
  const [showGreen, setShowGreen] = useState(false);
  const today = todayISO();
  const hot = alerts.filter((a) => a.level !== "verde");
  const green = alerts.filter((a) => a.level === "verde");
  const red = hot.filter((a) => a.level === "rojo").length;

  return (
    <section aria-labelledby="alertas" className="flex flex-col gap-3">
      <h2 id="alertas" className="text-xl font-bold">
        Alertas
      </h2>
      <div className="grid grid-cols-3 gap-2 text-center" aria-label="Resumen del semáforo">
        {(["rojo", "amarillo", "verde"] as const).map((l) => (
          <div key={l} className={`rounded-xl border-2 px-1 py-2 ${STYLE[l].box}`}>
            <p className="text-2xl font-bold tabular-nums">{alerts.filter((a) => a.level === l).length}</p>
            <p className="text-sm font-bold">{l === "rojo" ? "Urgentes" : l === "amarillo" ? "Próximos" : "Al día"}</p>
          </div>
        ))}
      </div>
      {alerts.length === 0 ? (
        <p className="rounded-2xl bg-white p-4 text-lg">
          Sin controles pendientes. Aparecen aquí cuando registras un próximo control en Salud o un parto estimado.
        </p>
      ) : (
        <>
          {hot.length > 0 ? (
            <ul className="flex flex-col gap-2">{hot.map((a) => <AlertRow key={a.id} a={a} today={today} />)}</ul>
          ) : (
            <p className="rounded-2xl bg-pasto-100 p-3 text-lg font-bold text-pasto-900">Nada urgente esta semana.</p>
          )}
          {green.length > 0 && (
            <button
              type="button"
              onClick={() => setShowGreen((v) => !v)}
              aria-expanded={showGreen}
              className="min-h-12 rounded-xl bg-white text-lg font-bold text-pasto-900 active:scale-[0.98]"
            >
              {showGreen ? "Ocultar los que están al día" : `Ver ${green.length} al día`}
            </button>
          )}
          {showGreen && <ul className="flex flex-col gap-2">{green.map((a) => <AlertRow key={a.id} a={a} today={today} />)}</ul>}
        </>
      )}
      {red > 0 && <span className="sr-only">{red} alertas urgentes</span>}
    </section>
  );
}
