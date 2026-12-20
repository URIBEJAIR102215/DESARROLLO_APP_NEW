"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Search, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimalCard } from "@/components/animal-card";
import { AppShell } from "@/components/app-shell";
import { AlertsList } from "@/components/home/alerts-list";
import { FarmCalendar, type CalendarEvent } from "@/components/home/calendar";
import { PregnantCows } from "@/components/home/pregnant";
import { SolicitudesBandeja } from "@/components/home/solicitudes-bandeja";
import { VisualSearch } from "@/components/home/visual-search";
import { Choice } from "@/components/ui/field";
import { useRol } from "@/lib/auth/session";
import { buildAlerts, worstLevelByAnimal, type AlertLevel } from "@/lib/alerts/alerts";
import { daysBetween, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { ANIMAL_CATEGORIES, type AnimalCategory } from "@/lib/db/types";
import { REPRO_LABEL } from "@/components/ficha/reproduction";

const LABELS: Record<AnimalCategory, string> = { vaca: "Vacas", toro: "Toros", ternero: "Terneros" };
type Urg = "todas" | AlertLevel;
type Edad = "todas" | "menos1" | "1a3" | "mas3";
type Orden = "nombre" | "jovenes" | "viejos" | "recientes";

export default function Inicio() {
  const today = todayISO();
  const dueno = useRol() === "dueno";
  const data = useLiveQuery(async () => {
    const db = getDB();
    const [animals, health, repro] = await Promise.all([
      db.animals.toArray(),
      db.health_records.toArray(),
      db.reproductive_events.toArray(),
    ]);
    return { animals, health, repro };
  }, []);

  const [q, setQ] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [urg, setUrg] = useState<Urg>("todas");
  const [edad, setEdad] = useState<Edad>("todas");
  const [orden, setOrden] = useState<Orden>("nombre");

  const active = useMemo(() => (data?.animals ?? []).filter((a) => a.status === "activo"), [data]);
  const alerts = useMemo(
    () => (data ? buildAlerts(data.animals, data.health, data.repro, today) : []),
    [data, today],
  );
  const levels = useMemo(() => worstLevelByAnimal(alerts), [alerts]);

  const events = useMemo<CalendarEvent[]>(() => {
    if (!data) return [];
    const names = new Map(data.animals.map((a) => [a.id, a.name]));
    const ev: CalendarEvent[] = alerts.map((a) => ({
      date: a.date,
      kind: a.kind === "parto" ? "reproductivo" : "salud",
      text: `${a.animal_name}: ${a.label}`,
      animal_id: a.animal_id,
    }));
    for (const a of data.animals) {
      if (a.birth_date) ev.push({ date: a.birth_date, kind: "nacimiento", text: `Nació ${a.name}`, animal_id: a.id });
    }
    for (const r of data.repro) {
      if (r.event_type === "parto") continue; // el parto ya aparece como nacimiento de la cría
      ev.push({ date: r.event_date, kind: "reproductivo", text: `${names.get(r.animal_id) ?? "?"}: ${REPRO_LABEL[r.event_type]}`, animal_id: r.animal_id });
    }
    return ev;
  }, [data, alerts]);

  const filtering = q.trim() !== "" || urg !== "todas" || edad !== "todas" || orden !== "nombre";
  const results = useMemo(() => {
    if (!filtering) return [];
    const term = q.trim().toLocaleLowerCase("es");
    const ageDays = (b?: string | null) => (b ? daysBetween(b, today) : null);
    const list = active.filter((a) => {
      if (term && !a.name.toLocaleLowerCase("es").includes(term)) return false;
      if (urg !== "todas" && levels.get(a.id) !== urg) return false;
      if (edad !== "todas") {
        const d = ageDays(a.birth_date);
        if (d === null) return false;
        if (edad === "menos1" && d >= 365) return false;
        if (edad === "1a3" && (d < 365 || d > 3 * 365)) return false;
        if (edad === "mas3" && d <= 3 * 365) return false;
      }
      return true;
    });
    const byBirth = (a?: string | null) => a ?? "";
    return list.sort((a, b) => {
      if (orden === "jovenes") return byBirth(b.birth_date).localeCompare(byBirth(a.birth_date));
      if (orden === "viejos") return (byBirth(a.birth_date) || "9").localeCompare(byBirth(b.birth_date) || "9");
      if (orden === "recientes") return b.created_at.localeCompare(a.created_at);
      return a.name.localeCompare(b.name, "es");
    });
  }, [filtering, q, urg, edad, orden, active, levels, today]);

  const counts = Object.fromEntries(
    ANIMAL_CATEGORIES.map((c) => [c, active.filter((a) => a.category === c).length]),
  ) as Record<AnimalCategory, number>;

  return (
    <AppShell title="Mi Ganado">
      <section aria-label="Ganado activo" className="overflow-hidden rounded-[1.25rem] bg-pasto-700 text-white shadow-sm">
        <p className="px-4 pt-3.5 text-sm font-medium text-pasto-100">Ganado activo</p>
        <div className="grid grid-cols-3 divide-x divide-white/15 pb-1.5">
          {ANIMAL_CATEGORIES.map((c) => (
            <Link key={c} href="/ganado" className="px-4 pb-2.5 pt-1 transition-colors active:bg-pasto-900">
              <p className="text-4xl font-bold leading-tight tabular-nums">{data ? counts[c] : "…"}</p>
              <p className="text-sm font-medium text-pasto-100">{LABELS[c]}</p>
            </Link>
          ))}
        </div>
      </section>

      {dueno && <SolicitudesBandeja />}

      <section aria-label="Buscar" className="flex flex-col gap-1.5">
        {/* Un solo campo: buscar por nombre, filtros y foto van juntos */}
        <div className="flex min-h-14 items-center tarjeta pr-1.5 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-pasto-500">
          <Search aria-hidden className="ml-4 size-5 shrink-0 text-tenue" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre"
            aria-label="Buscar por nombre"
            className="min-h-13 min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-tenue"
          />
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-label="Filtros"
            className={`grid size-11 shrink-0 place-items-center rounded-xl transition-transform active:scale-[0.95] ${
              showFilters ? "bg-pasto-700 text-white" : "bg-pasto-100 text-pasto-900"
            }`}
          >
            <SlidersHorizontal aria-hidden className="size-5.5" strokeWidth={2.25} />
          </button>
        </div>

        {showFilters && (
          <div className="flex flex-col gap-3 tarjeta p-4">
            <p className="text-base font-semibold">Urgencia</p>
            <Choice<Urg>
              name="Urgencia"
              value={urg}
              onChange={setUrg}
              columns={4}
              options={[
                { value: "todas", label: "Todas" },
                { value: "rojo", label: "Rojo" },
                { value: "amarillo", label: "Amarillo" },
                { value: "verde", label: "Verde" },
              ]}
            />
            <p className="text-base font-semibold">Edad</p>
            <Choice<Edad>
              name="Edad"
              value={edad}
              onChange={setEdad}
              columns={4}
              options={[
                { value: "todas", label: "Todas" },
                { value: "menos1", label: "< 1 año" },
                { value: "1a3", label: "1 a 3" },
                { value: "mas3", label: "> 3" },
              ]}
            />
            <p className="text-base font-semibold">Ordenar por fecha</p>
            <Choice<Orden>
              name="Orden"
              value={orden}
              onChange={setOrden}
              columns={2}
              options={[
                { value: "nombre", label: "Nombre" },
                { value: "jovenes", label: "Más jóvenes" },
                { value: "viejos", label: "Más viejos" },
                { value: "recientes", label: "Registro reciente" },
              ]}
            />
          </div>
        )}

        <VisualSearch />

        {filtering &&
          (results.length === 0 ? (
            <p className="tarjeta px-4 py-3 text-base text-tenue">Ningún animal activo coincide.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3" aria-label="Resultados">
              {results.map((a) => (
                <li key={a.id}>
                  <AnimalCard animal={a} level={levels.get(a.id)} />
                </li>
              ))}
            </ul>
          ))}
      </section>

      <AlertsList alerts={alerts} />
      <PregnantCows alerts={alerts} today={today} />
      <FarmCalendar events={events} />
    </AppShell>
  );
}
