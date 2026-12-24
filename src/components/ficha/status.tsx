"use client";

import { DoorOpen, HandCoins, RotateCcw, Skull } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useRol } from "@/lib/auth/session";
import { changeStatus, STATUS_LABEL } from "@/lib/db/animals";
import type { Animal, AnimalStatus } from "@/lib/db/types";
import { formatDateEC, todayISO } from "@/lib/dates/dates";
import { useGuardar } from "@/lib/use-guardar";
import { BajaRequest } from "./baja-request";

const ACTIONS = [
  { status: "vendido", label: "Venta", Icon: HandCoins },
  { status: "fallecido", label: "Murió", Icon: Skull },
  { status: "salida", label: "Salida", Icon: DoorOpen },
] as const;

/** Bajas: venta, fallecimiento o salida. Al guardar, el conteo de Inicio baja solo. */
export function StatusBlock({ animal }: { animal: Animal }) {
  const dueno = useRol() === "dueno";
  const [pick, setPick] = useState<Exclude<AnimalStatus, "activo"> | null>(null);
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { guardando, correr } = useGuardar(setError);
  const aviso = error && (
    <p role="alert" className="text-base font-semibold text-alerta-700">
      {error}
    </p>
  );

  async function confirm() {
    if (!pick) return;
    await changeStatus(animal.id, pick, date, notes);
    setPick(null);
    setNotes("");
  }

  if (animal.status !== "activo") {
    return (
      <div className="flex flex-col gap-3 rounded-2xl bg-tierra-100 p-4">
        <p className="text-base">
          <strong>{STATUS_LABEL[animal.status]}</strong>
          {animal.status_date ? ` el ${formatDateEC(animal.status_date)}` : ""}. Ya no cuenta en el ganado activo.
        </p>
        {dueno && (
          <Button
            variant="secundario"
            Icon={RotateCcw}
            disabled={guardando}
            onClick={() => correr(async () => void (await changeStatus(animal.id, "activo", null)))}
          >
            Fue un error, volver a activo
          </Button>
        )}
        {aviso}
      </div>
    );
  }

  if (!dueno) return <BajaRequest animal={animal} />;

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {ACTIONS.map(({ status, label, Icon }) => (
          <Button key={status} variant="secundario" Icon={Icon} onClick={() => setPick(status)} className="min-h-12 px-2 text-sm">
            {label}
          </Button>
        ))}
      </div>
      <Sheet open={pick !== null} title={pick ? `Registrar ${ACTIONS.find((a) => a.status === pick)!.label.toLowerCase()}` : ""} onClose={() => setPick(null)}>
        <p className="text-base">
          <strong>{animal.name}</strong> dejará de contar en el ganado activo. Su historial se conserva.
        </p>
        <Field label="Fecha" htmlFor="fbaja">
          <input id="fbaja" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Detalle (opcional)" htmlFor="nbaja" hint={pick === "vendido" ? "Ej.: comprador. Tus colaboradores también ven este texto." : undefined}>
          <input id="nbaja" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        {aviso}
        <Button variant="peligro" onClick={() => correr(confirm)} disabled={guardando}>
          Confirmar
        </Button>
      </Sheet>
    </>
  );
}
