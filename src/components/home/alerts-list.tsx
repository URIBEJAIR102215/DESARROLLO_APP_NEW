"use client";

import { Baby, ChevronRight, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { AlertLevel, FarmAlert } from "@/lib/alerts/alerts";
import { daysBetween, formatDateEC, todayISO } from "@/lib/dates/dates";

/** El color va en el punto, el número y la palabra; la tarjeta se queda blanca. */
const STYLE: Record<AlertLevel, { text: string; dot: string; word: string }> = {
  rojo: { text: "text-alerta-700", dot: "bg-alerta-500", word: "URGENTE" },
  amarillo: { text: "text-sol-700", dot: "bg-sol-500", word: "PRÓXIMO" },
  verde: { text: "text-pasto-500", dot: "bg-pasto-500", word: "AL DÍA" },
};

/**
 * Una alerta: "Luna - URGENTE - Desparasitación - 13/12/2026".
 * Las de salud abren Salud con el animal y la categoría ya elegidos (1 toque);
 * las de parto abren la ficha.
 */
function AlertRow({ a, today }: { a: FarmAlert; today: string }) {
  const s = STYLE[a.level];
  const href =
    a.kind === "salud"
      ? `/salud?animal=${a.animal_id}&categoria=${a.category}${a.product ? `&producto=${encodeURIComponent(a.product)}` : ""}`
      : `/ganado/ficha?id=${a.animal_id}`;
  if (a.priority) {
    // Vaca por parir: máxima prioridad, se ve distinta a todo lo demás
    const d = daysBetween(today, a.date);
    const when = d > 1 ? `faltan ${d} días` : d === 1 ? "falta 1 día" : d === 0 ? "es hoy" : `pasó hace ${-d} ${d === -1 ? "día" : "días"}`;
    return (
      <li>
        <Link
          href={href}
          className="flex min-h-18 items-center gap-3 bg-alerta-700 px-4 py-3 text-white transition-colors active:bg-alerta-900"
        >
          <Baby aria-hidden className="size-7 shrink-0" strokeWidth={2.25} />
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold leading-snug">
              {a.animal_name}: ¡POR PARIR!
            </span>
            <span className="block text-sm">
              Vigílala. Parto estimado {formatDateEC(a.date)} ({when}).
            </span>
          </span>
          <ChevronRight aria-hidden className="size-5 shrink-0" strokeWidth={2.25} />
        </Link>
      </li>
    );
  }
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-16 items-center gap-3 px-4 py-2.5 transition-colors active:bg-cal"
      >
        <span className={`size-3 shrink-0 rounded-full ${s.dot}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold leading-snug">
            {a.animal_name}, {a.label}
          </span>
          <span className="block text-sm tabular-nums text-tenue">
            <strong className={s.text}>{s.word}</strong>, {formatDateEC(a.date)}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-tenue" />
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
      <h2 id="alertas" className="text-lg font-bold">
        Alertas
      </h2>
      <div className="overflow-hidden tarjeta">
        <div className="grid grid-cols-3 divide-x divide-linea py-3" aria-label="Resumen del semáforo">
          {(["rojo", "amarillo", "verde"] as const).map((l) => {
            const n = alerts.filter((a) => a.level === l).length;
            return (
              <div key={l} className="px-4">
                <p className={`text-2xl font-bold leading-tight tabular-nums ${n > 0 ? STYLE[l].text : "text-tenue"}`}>{n}</p>
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${STYLE[l].dot}`} />
                  {l === "rojo" ? "Urgentes" : l === "amarillo" ? "Próximos" : "Al día"}
                </p>
              </div>
            );
          })}
        </div>
        {hot.length > 0 ? (
          <ul className="divide-y divide-linea border-t border-linea">{hot.map((a) => <AlertRow key={a.id} a={a} today={today} />)}</ul>
        ) : (
          <p className="flex items-center gap-2.5 border-t border-linea px-4 py-3 text-base">
            <CircleCheck aria-hidden className="size-5.5 shrink-0 text-pasto-500" />
            {alerts.length === 0 ? "Sin controles pendientes." : "Nada urgente esta semana."}
          </p>
        )}
        {green.length > 0 && (
          <button
            type="button"
            onClick={() => setShowGreen((v) => !v)}
            aria-expanded={showGreen}
            className="min-h-12 w-full border-t border-linea text-base font-semibold text-pasto-700 active:bg-cal"
          >
            {showGreen ? "Ocultar los que están al día" : `Ver ${green.length} al día`}
          </button>
        )}
        {showGreen && (
          <ul className="divide-y divide-linea border-t border-linea">{green.map((a) => <AlertRow key={a.id} a={a} today={today} />)}</ul>
        )}
      </div>
      {red > 0 && <span className="sr-only">{red} alertas urgentes</span>}
    </section>
  );
}
