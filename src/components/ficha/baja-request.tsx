"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Send } from "lucide-react";
import { useState } from "react";
import { PhotoPicker } from "@/components/photo-picker";
import { EstadoSolicitudView } from "@/components/solicitud";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { textoError } from "@/lib/db/error-guardar";
import { todayISO } from "@/lib/dates/dates";
import { crearSolicitud, listarSolicitudes, MOTIVO_LABEL } from "@/lib/db/solicitudes";
import { MOTIVOS_BAJA, type Animal, type MotivoBaja } from "@/lib/db/types";
import type { ProcessedPhoto } from "@/lib/images/compress";

/** Para el empleado: en vez de dar de baja, le pide la baja al dueño. Funciona sin señal. */
export function BajaRequest({ animal }: { animal: Animal }) {
  const last = useLiveQuery(async () => (await listarSolicitudes(animal.id))[0] ?? null, [animal.id], undefined);
  const [open, setOpen] = useState(false);
  const [motivo, setMotivo] = useState<MotivoBaja | null>(null);
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function start() {
    setMotivo(null);
    setDate(todayISO());
    setNotes("");
    setPhoto(null);
    setError(null);
    setOpen(true);
  }

  async function send() {
    if (!motivo) return setError("Elige el motivo.");
    setError(null);
    setBusy(true);
    try {
      await crearSolicitud({ animalId: animal.id, motivo, fecha: date, nota: notes, photo });
      setOpen(false);
    } catch (e) {
      setError(textoError(e));
    } finally {
      setBusy(false);
    }
  }

  if (last === undefined) return null;
  return (
    <>
      {last && (
        <div className="tarjeta p-4">
          <EstadoSolicitudView s={last} />
        </div>
      )}
      {last?.estado !== "pendiente" && (
        <Button variant="secundario" Icon={Send} onClick={start}>
          Solicitar baja
        </Button>
      )}
      <Sheet open={open} title="Solicitar baja" onClose={() => setOpen(false)}>
        <p className="text-base">
          <strong>{animal.name}</strong> sigue en el ganado activo hasta que el dueño apruebe la solicitud.
        </p>
        <div className="flex flex-col gap-1.5">
          <p className="text-base font-semibold">Motivo</p>
          <Choice<MotivoBaja>
            name="Motivo"
            value={motivo}
            onChange={setMotivo}
            options={MOTIVOS_BAJA.map((m) => ({ value: m, label: MOTIVO_LABEL[m] }))}
          />
        </div>
        <Field label="Fecha" htmlFor="fsolicitud">
          <input id="fsolicitud" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Nota (opcional)" htmlFor="nsolicitud">
          <input id="nsolicitud" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </Field>
        <PhotoPicker value={photo} onChange={setPhoto} label="Foto (opcional)" />
        {error && (
          <p role="alert" className="text-base font-semibold text-alerta-700">
            {error}
          </p>
        )}
        <Button disabled={busy} onClick={() => void send()}>
          Enviar solicitud
        </Button>
      </Sheet>
    </>
  );
}
