"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Baby, ClipboardList, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { AnimalCard } from "@/components/animal-card";
import { AppShell } from "@/components/app-shell";
import { ExcelButton } from "@/components/export/excel-button";
import { ButtonLink } from "@/components/ui/button";
import { Choice, inputClass } from "@/components/ui/field";
import { getDB } from "@/lib/db/dexie";

type Filtro = "activos" | "bajas" | "todos";

export default function GanadoPage() {
  const [q, setQ] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const animals = useLiveQuery(() => getDB().animals.orderBy("name").toArray(), [], null);

  const visible = useMemo(() => {
    const term = q.trim().toLocaleLowerCase("es");
    return (animals ?? []).filter(
      (a) =>
        (filtro === "todos" || (filtro === "activos" ? a.status === "activo" : a.status !== "activo")) &&
        (!term || a.name.toLocaleLowerCase("es").includes(term)),
    );
  }, [animals, q, filtro]);

  return (
    <AppShell title="Ganado">
      <div className="grid grid-cols-2 gap-3">
        <ButtonLink href="/ganado/nuevo?modo=nacimiento" Icon={Baby} className="min-h-20 flex-col gap-1 text-center">
          Nuevo nacimiento
        </ButtonLink>
        <ButtonLink
          href="/ganado/nuevo?modo=inventario"
          variant="secundario"
          Icon={ClipboardList}
          className="min-h-20 flex-col gap-1 text-center"
        >
          Inventario inicial
        </ButtonLink>
      </div>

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

      <Choice<Filtro>
        name="Mostrar"
        value={filtro}
        onChange={setFiltro}
        options={[
          { value: "activos", label: "Activos" },
          { value: "bajas", label: "Bajas" },
          { value: "todos", label: "Todos" },
        ]}
      />

      {animals === null ? null : visible.length === 0 ? (
        <p className="rounded-2xl bg-white p-4 text-lg">
          {animals.length === 0
            ? "Todavía no hay animales. Empieza con Inventario inicial para registrar los que ya tienes en la finca."
            : "Ningún animal coincide con la búsqueda."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {visible.map((a) => (
            <li key={a.id}>
              <AnimalCard animal={a} />
            </li>
          ))}
        </ul>
      )}

      {animals && animals.length > 0 && <ExcelButton />}
    </AppShell>
  );
}
