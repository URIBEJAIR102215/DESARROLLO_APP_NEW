"use client";

import { Check, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { Animal } from "@/lib/db/types";
import { AnimalPhoto } from "./animal-photo";
import { inputClass } from "./ui/field";

/** Lista con foto para elegir un animal (p. ej. la madre). */
export function AnimalPicker({
  animals,
  value,
  onChange,
  emptyText,
}: {
  animals: Animal[];
  value: string | null;
  onChange: (id: string | null) => void;
  emptyText: string;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLocaleLowerCase("es");
    return animals.filter((a) => !t || a.name.toLocaleLowerCase("es").includes(t));
  }, [animals, q]);

  if (animals.length === 0) return <p className="rounded-2xl bg-white p-3 text-base">{emptyText}</p>;

  return (
    <div className="flex flex-col gap-2">
      {animals.length > 6 && (
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-tinta/60" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre"
            aria-label="Buscar por nombre"
            className={`${inputClass} pl-12`}
          />
        </div>
      )}
      <ul className="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto p-0.5">
        {list.map((a) => {
          const on = value === a.id;
          return (
            <li key={a.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onChange(on ? null : a.id)}
                className={`relative w-full overflow-hidden rounded-xl border-2 bg-white text-left active:scale-[0.97] ${
                  on ? "border-pasto-700 ring-4 ring-pasto-500" : "border-pasto-900/40"
                }`}
              >
                <AnimalPhoto animal={a} className="aspect-square w-full" />
                {on && (
                  <span className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-pasto-700 text-white">
                    <Check aria-hidden className="size-5" strokeWidth={3} />
                  </span>
                )}
                <span className="block truncate px-2 py-1 text-base font-bold">{a.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
