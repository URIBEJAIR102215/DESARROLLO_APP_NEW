"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { CircleX, HandCoins, Skull } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { crearSolicitud, ESTADO_LABEL, listarSolicitudes, MOTIVO_LABEL } from "@/lib/db/solicitudes";
import type { Animal, MotivoBaja } from "@/lib/db/types";

const ACTIONS = [
  { motivo: "venta", label: "Venta", Icon: HandCoins },
  { motivo: "fallecimiento", label: "Murió", Icon: Skull },
  { motivo: "error_registro", label: "Error", Icon: CircleX },
] as const;

/** Para el empleado: en vez de dar de baja, le pide la baja al dueño. Funciona sin señal. */
export function BajaRequest({ animal }: { animal: Animal }) {
  const last = useLiveQuery(async () => (await listarSolicitudes(animal.id))[0] ?? null, [animal.id], null);
  const [pick, setPick] = useState<MotivoBaja | null>(null);
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!pick) return;
    setError(null);
    try {
      await crearSolicitud({ animalId: animal.id, motivo: pick, fecha: date, nota: notes });
      setPick(null);
      setNotes("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    }
  }

  return (
    <>
      {last && (
        <div className="rounded-2xl bg-tierra-100 p-4 text-base">
          <p>
            Solicitud de baja ({MOTIVO_LABEL[last.motivo].toLowerCase()}, {formatDateEC(last.fecha)}): <strong>{ESTADO_LABEL[last.estadoVisible]}</strong>
          </p>
          {last.nota_dueno && <p>El dueño respondió: {last.nota_dueno}</p>}
          {last.error && <p className="font-bold text-alerta-700">No se pudo subir: {last.error}</p>}
        </div>
      )}
      {last?.estado !== "pendiente" && (
        <div className="grid grid-cols-3 gap-2">
          {ACTIONS.map(({ motivo, label, Icon }) => (
            <Button key={motivo} variant="secundario" Icon={Icon} onClick={() => setPick(motivo)} className="min-h-12 px-2 text-sm">
              {label}
            </Button>
          ))}
        </div>
      )}
      <Sheet open={pick !== null} title={pick ? `Pedir la baja: ${MOTIVO_LABEL[pick].toLowerCase()}` : ""} onClose={() => setPick(null)}>
        <p className="text-base">
          <strong>{animal.name}</strong> sigue en el ganado activo hasta que el dueño apruebe la solicitud.
        </p>
        <Field label="Fecha" htmlFor="fsolicitud">
          <input id="fsolicitud" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Nota (opcional)" htmlFor="nsolicitud">
          <input id="nsolicitud" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
        <Button onClick={() => void send()}>Enviar solicitud</Button>
      </Sheet>
    </>
  );
}
