"use client";

import { Check, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { Animal } from "@/lib/db/types";
import { AnimalPhoto } from "./animal-photo";
import { searchClass } from "./ui/field";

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

  if (animals.length === 0) return <p className="rounded-xl bg-piedra p-3 text-sm text-tenue">{emptyText}</p>;

  return (
    <div className="flex flex-col gap-2">
      {animals.length > 6 && (
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-tenue" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre"
            aria-label="Buscar por nombre"
            className={searchClass}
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
                className={`relative w-full overflow-hidden rounded-xl bg-white text-left shadow-tarjeta active:scale-[0.97] ${
                  on ? "ring-3 ring-pasto-700" : ""
                }`}
              >
                <AnimalPhoto animal={a} className="aspect-square w-full" />
                {on && (
                  <span className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-pasto-700 text-white">
                    <Check aria-hidden className="size-5" strokeWidth={3} />
                  </span>
                )}
                <span className="block truncate px-2 py-1 text-sm font-semibold">{a.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
