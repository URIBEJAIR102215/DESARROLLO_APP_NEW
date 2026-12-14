"use client";

import { Check, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { AnimalPhoto } from "@/components/animal-photo";
import { inputClass } from "@/components/ui/field";
import type { Animal } from "@/lib/db/types";

/**
 * Elegir uno (individual) o varios animales (grupo) por nombre y foto.
 * Si el animal buscado no existe, ofrece registrarlo sin salir.
 */
export function SelectAnimals({
  animals,
  multiple,
  value,
  onChange,
  onAddNew,
}: {
  animals: Animal[];
  multiple: boolean;
  value: string[];
  onChange: (ids: string[]) => void;
  onAddNew: (name: string) => void;
}) {
  const [q, setQ] = useState("");
  const term = q.trim().toLocaleLowerCase("es");
  const list = useMemo(
    () => animals.filter((a) => !term || a.name.toLocaleLowerCase("es").includes(term)),
    [animals, term],
  );
  const exact = animals.some((a) => a.name.toLocaleLowerCase("es") === term);

  function toggle(id: string) {
    if (!multiple) return onChange(value[0] === id ? [] : [id]);
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }
  const allVisible = list.length > 0 && list.every((a) => value.includes(a.id));

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-6 -translate-y-1/2 text-tinta/60" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre"
          aria-label="Buscar animal por nombre"
          className={`${inputClass} pl-12`}
        />
      </div>

      {multiple && list.length > 1 && (
        <button
          type="button"
          onClick={() =>
            onChange(allVisible ? value.filter((v) => !list.some((a) => a.id === v)) : [...new Set([...value, ...list.map((a) => a.id)])])
          }
          className="min-h-12 rounded-xl bg-pasto-100 text-lg font-bold text-pasto-900 active:scale-[0.98]"
        >
          {allVisible ? "Quitar todos" : `Elegir los ${list.length}${term ? " encontrados" : ""}`}
        </button>
      )}

      {list.length > 0 && (
        <ul className="grid max-h-96 grid-cols-3 gap-2 overflow-y-auto p-0.5">
          {list.map((a) => {
            const on = value.includes(a.id);
            return (
              <li key={a.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(a.id)}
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
      )}

      {(list.length === 0 || (term && !exact)) && (
        <button
          type="button"
          onClick={() => {
            onAddNew(q.trim());
            setQ(""); // al volver, se ve la lista completa con el nuevo ya elegido
          }}
          className="flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-pasto-900 bg-white text-lg font-bold active:scale-[0.98]"
        >
          <Plus aria-hidden className="size-6" strokeWidth={2.75} />
          {term ? `Registrar "${q.trim()}"` : "Registrar un animal"}
        </button>
      )}
    </div>
  );
}
