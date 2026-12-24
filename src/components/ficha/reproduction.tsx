"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Heart, Plus } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { getDB } from "@/lib/db/dexie";
import { saveRecord } from "@/lib/db/repository";
import { estimateBirth } from "@/lib/db/repro";
import type { ReproEventType } from "@/lib/db/types";
import { Empty, Section, SectionButton } from "./section";

export const REPRO_LABEL: Record<ReproEventType, string> = {
  celo: "Celo",
  servicio_inseminacion: "Servicio / inseminación",
  confirmacion_gestacion: "Preñez confirmada",
  parto: "Parto",
};

/**
 * Control reproductivo (separado de las vacunas). En un servicio, si no se
 * escribe la fecha estimada de parto, se calcula con 283 días de gestación.
 * Lo más rápido para registrar una preñez es Salud → Preñez.
 */
export function ReproductionSection({ animalId }: { animalId: string }) {
  const rows = useLiveQuery(
    () => getDB().reproductive_events.where("animal_id").equals(animalId).reverse().sortBy("event_date"),
    [animalId],
    [],
  );
  const calves = useLiveQuery(async () => {
    const ids = rows.map((r) => r.calf_id).filter(Boolean) as string[];
    const list = await getDB().animals.bulkGet(ids);
    return new Map(list.filter(Boolean).map((a) => [a!.id, a!.name]));
  }, [rows], new Map<string, string>());

  const [open, setOpen] = useState(false);
  const [type, setType] = useState<ReproEventType | null>(null);
  const [date, setDate] = useState(todayISO());
  const [bull, setBull] = useState("");
  const [birth, setBirth] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Un doble toque no debe guardar dos veces: el ref frena el segundo antes de que React pinte
  const guardando = useRef(false);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (guardando.current) return;
    guardando.current = true;
    setSaving(true);
    try {
      await guardar();
    } finally {
      guardando.current = false;
      setSaving(false);
    }
  }

  async function guardar() {
    if (!type) return setError("Elige qué pasó.");
    if (birth && birth < date) return setError("La fecha estimada de parto no puede ser antes del evento.");
    await saveRecord("reproductive_events", {
      animal_id: animalId,
      event_type: type,
      event_date: date,
      bull_name_or_id: bull.trim() || null,
      estimated_birth_date: birth || (type === "servicio_inseminacion" ? estimateBirth(date) : null),
      calf_id: null,
      notes: notes.trim() || null,
    });
    setOpen(false);
    setType(null);
    setBull("");
    setBirth("");
    setNotes("");
    setError(null);
  }

  const showBull = type === "servicio_inseminacion";
  const showBirth = type === "servicio_inseminacion" || type === "confirmacion_gestacion";

  return (
    <Section title="Reproducción" Icon={Heart} action={<SectionButton Icon={Plus} onClick={() => setOpen(true)}>Evento</SectionButton>}>
      {rows.length === 0 ? (
        <Empty>Sin eventos reproductivos.</Empty>
      ) : (
        <ul className="divide-y divide-linea">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="text-base font-semibold">{REPRO_LABEL[r.event_type]}</p>
                {r.bull_name_or_id && (
                  <p className="text-sm text-tenue">
                    {r.metodo_servicio === "inseminacion" ? "Pajilla (IA)" : "Toro"}: {r.bull_name_or_id}
                  </p>
                )}
                {r.estimated_birth_date && <p className="text-sm text-tenue">Parto estimado: {formatDateEC(r.estimated_birth_date)}</p>}
                {r.calf_id && calves.get(r.calf_id) && (
                  <Link href={`/ganado/ficha?id=${r.calf_id}`} className="text-base font-bold text-pasto-700 underline">
                    Cría: {calves.get(r.calf_id)}
                  </Link>
                )}
              </div>
              <p className="shrink-0 text-sm tabular-nums text-tenue">{formatDateEC(r.event_date)}</p>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} title="Evento reproductivo" onClose={() => setOpen(false)}>
        <Choice<ReproEventType>
          name="Qué pasó"
          value={type}
          onChange={setType}
          columns={2}
          options={[
            { value: "celo", label: "Celo" },
            { value: "servicio_inseminacion", label: "Servicio" },
            { value: "confirmacion_gestacion", label: "Preñez" },
            { value: "parto", label: "Parto" },
          ]}
        />
        <Field label="Fecha" htmlFor="frepro">
          <input id="frepro" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        {showBull && (
          <Field label="Toro o pajuela (opcional)" htmlFor="toro">
            <input id="toro" value={bull} onChange={(e) => setBull(e.target.value)} className={inputClass} />
          </Field>
        )}
        {showBirth && (
          <Field
            label="Fecha estimada de parto (opcional)"
            htmlFor="fparto"
            hint={type === "servicio_inseminacion" && date ? `Si la dejas vacía se calcula sola: ${formatDateEC(estimateBirth(date))}.` : "La que te indique tu veterinario."}
          >
            <input id="fparto" type="date" min={date} value={birth} onChange={(e) => setBirth(e.target.value)} className={inputClass} />
          </Field>
        )}
        {type === "parto" && (
          <p className="rounded-xl bg-sol-100 p-3 text-base">
            Para registrar la cría con foto, usa <strong>Registrar cría</strong>, arriba en Familia.
          </p>
        )}
        <Field label="Notas (opcional)" htmlFor="nrepro">
          <input id="nrepro" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
        <Button onClick={save} disabled={saving}>
          {saving ? "Guardando…" : "Guardar evento"}
        </Button>
      </Sheet>
    </Section>
  );
}
