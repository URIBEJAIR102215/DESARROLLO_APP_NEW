"use client";

import { Check, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { AnimalPhoto } from "@/components/animal-photo";
import { searchClass } from "@/components/ui/field";
import type { Animal } from "@/lib/db/types";

/**
 * Elegir uno (individual) o varios animales (grupo) por nombre y foto.
 * Registrar uno nuevo se ofrece solo si no hay ninguno o si el nombre buscado
 * no existe en la finca.
 */
export function SelectAnimals({
  animals,
  todos,
  multiple,
  value,
  onChange,
  onAddNew,
}: {
  /** Los que se pueden elegir aquí */
  animals: Animal[];
  /** Todos los activos de la finca (undefined = todavía cargando) */
  todos: Animal[] | undefined;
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
  // Puede existir y no estar en la lista: por ejemplo, un toro cuando se busca una hembra
  const existe = !todos || todos.some((a) => a.name.toLocaleLowerCase("es").includes(term));

  function toggle(id: string) {
    if (!multiple) return onChange(value[0] === id ? [] : [id]);
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }
  const allVisible = list.length > 0 && list.every((a) => value.includes(a.id));

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-tenue" />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar por nombre"
          aria-label="Buscar animal por nombre"
          className={searchClass}
        />
      </div>

      {multiple && list.length > 1 && (
        <button
          type="button"
          onClick={() =>
            onChange(allVisible ? value.filter((v) => !list.some((a) => a.id === v)) : [...new Set([...value, ...list.map((a) => a.id)])])
          }
          className="min-h-12 rounded-xl bg-pasto-100 text-base font-semibold text-pasto-900 active:scale-[0.98]"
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
      )}

      {list.length === 0 && todos && existe && (
        <p className="rounded-xl bg-sol-100 px-4 py-3 text-base">
          {term ? "Ese animal ya está registrado, pero no se puede elegir aquí." : "Ninguno de tus animales registrados se puede elegir aquí."}
        </p>
      )}
      {list.length === 0 && !existe && (
        <button
          type="button"
          onClick={() => {
            onAddNew(q.trim());
            setQ(""); // al volver, se ve la lista completa con el nuevo ya elegido
          }}
          className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-pasto-100 px-4 text-base font-semibold text-pasto-900 transition-transform active:scale-[0.98]"
        >
          <Plus aria-hidden className="size-6" strokeWidth={2.75} />
          {term ? `Registrar "${q.trim()}"` : "Registrar un animal"}
        </button>
      )}
    </div>
  );
}
