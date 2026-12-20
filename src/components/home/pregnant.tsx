"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import type { FarmAlert } from "@/lib/alerts/alerts";
import { daysBetween, formatDateEC } from "@/lib/dates/dates";

/**
 * Acceso rápido a reproducción desde Inicio: botón para registrar una
 * preñez (1 toque) y la lista de vacas preñadas con su parto estimado.
 */
export function PregnantCows({ alerts, today }: { alerts: FarmAlert[]; today: string }) {
  const births = alerts.filter((a) => a.kind === "parto").sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section aria-labelledby="prenadas" className="flex flex-col gap-2 tarjeta p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="prenadas" className="text-lg font-bold">
          Vacas preñadas ({births.length})
        </h2>
        <Link
          href="/salud?categoria=prenez"
          className="inline-flex min-h-12 items-center gap-1 shrink-0 rounded-xl bg-pasto-100 px-3.5 text-sm font-semibold text-pasto-900 transition-transform active:scale-[0.97]"
        >
          <Plus aria-hidden className="size-5" strokeWidth={2.5} /> Preñez
        </Link>
      </div>
      {births.length === 0 ? (
        <p className="text-sm text-tenue">Anota la monta y el parto se calcula solo.</p>
      ) : (
        <ul className="divide-y divide-linea">
          {births.map((a) => {
            const d = daysBetween(today, a.date);
            return (
              <li key={a.id}>
                <Link href={`/ganado/ficha?id=${a.animal_id}`} className="flex min-h-12 items-center justify-between gap-2 py-1">
                  <span className={`text-base font-semibold ${a.priority ? "text-alerta-700" : ""}`}>
                    {a.priority ? "⚠ " : ""}
                    {a.animal_name}
                  </span>
                  <span className="text-right text-sm tabular-nums text-tenue">
                    Parto {formatDateEC(a.date)}
                    <br />
                    {d > 0 ? `faltan ${d} días` : d === 0 ? "es hoy" : `pasó hace ${-d} días`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
