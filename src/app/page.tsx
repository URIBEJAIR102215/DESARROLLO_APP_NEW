"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Beef } from "lucide-react";
import { SyncIndicator } from "@/components/sync-indicator";
import { useSync } from "@/components/sync-provider";
import { getDB } from "@/lib/db/dexie";
import { ANIMAL_CATEGORIES, type AnimalCategory } from "@/lib/db/types";

const LABELS: Record<AnimalCategory, string> = { vaca: "Vacas", toro: "Toros", ternero: "Terneros" };

/**
 * Pantalla temporal de la Fase 1: muestra datos REALES de la base local
 * (conteo de animales activos y cola de sincronización). En la Fase 2
 * se reemplaza por la pestaña Inicio completa.
 */
export default function Home() {
  const { pending } = useSync();
  const counts = useLiveQuery(
    async () => {
      const db = getDB();
      const entries = await Promise.all(
        ANIMAL_CATEGORIES.map(
          async (c) => [c, await db.animals.where("[status+category]").equals(["activo", c]).count()] as const,
        ),
      );
      return Object.fromEntries(entries) as Record<AnimalCategory, number>;
    },
    [],
    null,
  );

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-6 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Beef aria-hidden className="size-9 text-pasto-700" strokeWidth={2.5} />
          <h1 className="whitespace-nowrap text-2xl font-bold">Mi Ganado</h1>
        </div>
        <SyncIndicator />
      </header>

      <section aria-labelledby="conteo" className="flex flex-col gap-3">
        <h2 id="conteo" className="text-xl font-bold">
          Ganado activo
        </h2>
        <div className="grid grid-cols-3 gap-3">
          {ANIMAL_CATEGORIES.map((c) => (
            <div key={c} className="rounded-2xl border-2 border-pasto-700 bg-white p-3 text-center">
              <p className="text-4xl font-bold tabular-nums">{counts ? counts[c] : "…"}</p>
              <p className="text-lg">{LABELS[c]}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border-2 border-tierra-700 bg-tierra-100 p-4 text-lg">
        <p className="font-bold">Base lista (Fase 1)</p>
        <p>
          Los datos se guardan en este teléfono y se suben a la nube cuando hay señal. Pendientes por subir:{" "}
          <strong>{pending.records}</strong> registros y <strong>{pending.photos}</strong> fotos.
        </p>
      </section>
    </main>
  );
}
