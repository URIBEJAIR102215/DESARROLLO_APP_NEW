"use client";

import { RefreshCw, Send } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { solicitarHacienda, type Solicitud } from "@/lib/sync/solicitud-hacienda";
import { useAccion } from "./access-panel";

/** Pedir una hacienda y ver cómo va el pedido. `onCambio` vuelve a preguntar a la nube. */
export function SolicitudHacienda({ solicitud, onCambio }: { solicitud: Solicitud | null; onCambio: () => Promise<void> }) {
  const { online } = useSync();
  const { run, busy, error } = useAccion();
  const [nombre, setNombre] = useState(solicitud?.nombre ?? "");
  const [hacienda, setHacienda] = useState(solicitud?.hacienda ?? "");
  const [telefono, setTelefono] = useState(solicitud?.telefono ?? "");

  if (solicitud?.estado === "pendiente")
    return (
      <>
        <div role="status" className="rounded-xl bg-sol-100 p-3 text-base">
          <p className="font-bold">Tu solicitud está en revisión</p>
          <p>
            Pediste la hacienda <strong>{solicitud.hacienda}</strong> el {new Date(solicitud.enviada_at).toLocaleDateString("es-EC")}. Vuelve a abrir
            la app más tarde y toca Comprobar.
          </p>
        </div>
        {error}
        <Button Icon={RefreshCw} disabled={busy || !online} onClick={() => run(onCambio)}>
          {busy ? "Comprobando…" : "Comprobar"}
        </Button>
      </>
    );

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await solicitarHacienda({ nombre, hacienda, telefono });
          await onCambio();
        });
      }}
    >
      {solicitud?.estado === "rechazada" && (
        <div role="status" className="rounded-xl bg-alerta-100 p-3 text-base text-alerta-900">
          <p className="font-bold">No se aceptó tu solicitud</p>
          <p>Motivo: {solicitud.motivo}</p>
          <p>Puedes corregir los datos y enviarla otra vez.</p>
        </div>
      )}
      <p className="text-base">Para ser dueño, envía estos datos. Cuando acepten tu solicitud, tu hacienda queda creada.</p>
      <Field label="Tu nombre" htmlFor="sol-nombre">
        <input id="sol-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} autoComplete="name" className={inputClass} />
      </Field>
      <Field label="Nombre de la hacienda" htmlFor="sol-hacienda">
        <input
          id="sol-hacienda"
          value={hacienda}
          onChange={(e) => setHacienda(e.target.value)}
          maxLength={60}
          autoComplete="organization"
          placeholder="Ej.: La Esperanza"
          className={inputClass}
        />
      </Field>
      <Field label="Teléfono" htmlFor="sol-telefono" hint="Para llamarte si hay alguna duda.">
        <input
          id="sol-telefono"
          type="tel"
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
          maxLength={25}
          autoComplete="tel"
          placeholder="0991234567"
          className={inputClass}
        />
      </Field>
      {error}
      <Button type="submit" Icon={Send} disabled={busy || !online || !nombre.trim() || !hacienda.trim() || !telefono.trim()}>
        {busy ? "Enviando…" : "Enviar solicitud"}
      </Button>
    </form>
  );
}
