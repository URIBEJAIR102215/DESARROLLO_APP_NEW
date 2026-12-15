"use client";

import { Heart, Plus } from "lucide-react";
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
    <section aria-labelledby="prenadas" className="flex flex-col gap-2 rounded-2xl bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="prenadas" className="flex items-center gap-2 text-xl font-bold">
          <Heart aria-hidden className="size-6 text-pasto-700" /> Vacas preñadas ({births.length})
        </h2>
        <Link
          href="/salud?categoria=prenez"
          className="inline-flex min-h-12 items-center gap-1 rounded-xl bg-pasto-700 px-3 text-lg font-bold text-white active:scale-[0.97]"
        >
          <Plus aria-hidden className="size-6" strokeWidth={2.75} /> Preñez
        </Link>
      </div>
      {births.length === 0 ? (
        <p className="text-base">Toca &quot;Preñez&quot; para anotar el toro y la fecha de monta; el parto se calcula solo.</p>
      ) : (
        <ul className="divide-y-2 divide-pasto-900/10">
          {births.map((a) => {
            const d = daysBetween(today, a.date);
            return (
              <li key={a.id}>
                <Link href={`/ganado/ficha?id=${a.animal_id}`} className="flex min-h-12 items-center justify-between gap-2 py-1">
                  <span className={`text-lg font-bold ${a.priority ? "text-alerta-700" : ""}`}>
                    {a.priority ? "⚠ " : ""}
                    {a.animal_name}
                  </span>
                  <span className="text-right text-base tabular-nums">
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
