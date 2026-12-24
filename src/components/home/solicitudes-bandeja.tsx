"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Check, ChevronRight, ClipboardCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { useCuenta } from "@/lib/auth/session";
import { formatDateEC } from "@/lib/dates/dates";
import { contarHistorial } from "@/lib/db/borrar";
import { getDB } from "@/lib/db/dexie";
import { listarSolicitudes, MOTIVO_LABEL, type SolicitudVista } from "@/lib/db/solicitudes";
import { usePhotoUrl } from "@/lib/images/photo-url";
import { listarEmpleados } from "@/lib/sync/empleados";
import { resolverSolicitud } from "@/lib/sync/resolver";

/** Solo para el dueño: solicitudes de baja que esperan su respuesta. */
export function SolicitudesBandeja() {
  const pendientes = useLiveQuery(async () => (await listarSolicitudes()).filter((s) => s.estado === "pendiente"), [], []);
  const [abierta, setAbierta] = useState<SolicitudVista | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  if (pendientes.length === 0 && !abierta && !aviso) return null;
  return (
    <section aria-labelledby="solicitudes" className="flex flex-col gap-3">
      {pendientes.length > 0 && (
        <>
          <h2 id="solicitudes" className="flex items-center gap-2 text-lg font-bold">
            <ClipboardCheck aria-hidden className="size-5.5 text-sol-700" strokeWidth={2.25} />
            Solicitudes de baja ({pendientes.length})
          </h2>
          <ul className="divide-y divide-linea overflow-hidden tarjeta">
            {pendientes.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => {
                    setAviso(null);
                    setAbierta(s);
                  }}
                  className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-cal"
                >
                  <span aria-hidden className="size-3 shrink-0 rounded-full bg-sol-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-semibold leading-snug">{s.animal_nombre ?? "Animal"}</span>
                    <span className="block text-sm tabular-nums text-tenue">
                      {MOTIVO_LABEL[s.motivo]}, {formatDateEC(s.fecha)}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-5 shrink-0 text-tenue" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {aviso && (
        <p role="status" className="rounded-2xl bg-pasto-100 p-4 text-base text-pasto-900">
          {aviso}
        </p>
      )}
      {abierta && (
        <Responder
          key={abierta.id}
          s={abierta}
          onClose={() => setAbierta(null)}
          onDone={(texto) => {
            setAbierta(null);
            setAviso(texto);
          }}
        />
      )}
    </section>
  );
}

function Responder({ s, onClose, onDone }: { s: SolicitudVista; onClose: () => void; onDone: (aviso: string) => void }) {
  const { online } = useSync();
  const cuenta = useCuenta();
  const foto = usePhotoUrl(s.foto_url);
  const animal = useLiveQuery(async () => (s.animal_id ? ((await getDB().animals.get(s.animal_id)) ?? null) : null), [s.animal_id], undefined);
  const historial = useLiveQuery(() => (s.animal_id ? contarHistorial(s.animal_id) : 0), [s.animal_id], 0);
  const [quien, setQuien] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // El nombre de quien pide está solo en la nube; sin señal simplemente no se muestra
  useEffect(() => {
    if (!cuenta || !s.creada_por) return;
    let vigente = true;
    listarEmpleados()
      .then((l) => vigente && setQuien(l.find((e) => e.user_id === s.creada_por)?.nombre ?? null))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [cuenta, s.creada_por]);

  const nombre = s.animal_nombre ?? "Este animal";
  const borra = s.motivo === "error_registro";
  const sinSenal = cuenta !== null && !online;
  const motivoNo =
    animal === null
      ? "El animal ya no existe en este teléfono. Solo puedes rechazar la solicitud."
      : animal && animal.status !== "activo" && !borra
        ? "El animal ya estaba dado de baja. Solo puedes rechazar la solicitud."
        : null;

  async function responder(aprobar: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await resolverSolicitud(s.id, { aprobar, nota });
      onDone(
        r === "ya_resuelta"
          ? `La solicitud de ${nombre} ya estaba respondida.`
          : !aprobar
            ? `Rechazaste la solicitud de ${nombre}.`
            : borra
              ? `Aprobada: se eliminó a ${nombre}.`
              : `Aprobada: ${nombre} ya no cuenta en el ganado activo.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo responder.");
      setBusy(false);
    }
  }

  return (
    <Sheet open title={`Baja de ${nombre}`} onClose={onClose}>
      <div className="text-base">
        <p>
          <strong>{MOTIVO_LABEL[s.motivo]}</strong>, {formatDateEC(s.fecha)}
        </p>
        {quien && <p>La pidió {quien}.</p>}
        {s.nota && <p className="mt-1 whitespace-pre-line">{s.nota}</p>}
      </div>
      {foto ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob local o URL firmada
        <img src={foto} alt="Foto de la solicitud" className="aspect-[4/3] w-full rounded-2xl object-cover" />
      ) : (
        s.foto_url && sinSenal && <p className="text-base text-tenue">La foto se ve cuando haya señal.</p>
      )}
      {motivoNo && <p className="rounded-xl bg-sol-100 p-3 text-base">{motivoNo}</p>}
      {confirmar ? (
        <>
          <p className="rounded-xl bg-alerta-100 p-3 text-base text-alerta-900">
            Al aprobar un error de registro se borra a <strong>{nombre}</strong>
            {historial > 0 && <> con {historial === 1 ? "1 registro" : `sus ${historial} registros`} de historial</>}. No se puede deshacer.
          </p>
          {error && <Aviso>{error}</Aviso>}
          <Button variant="peligro" disabled={busy || sinSenal} onClick={() => void responder(true)}>
            {busy ? "Borrando…" : "Sí, aprobar y borrar"}
          </Button>
          <Button variant="secundario" disabled={busy} onClick={() => setConfirmar(false)}>
            Volver
          </Button>
        </>
      ) : (
        <>
          <Field label="Nota para el colaborador (opcional)" htmlFor="nrespuesta">
            <input id="nrespuesta" value={nota} onChange={(e) => setNota(e.target.value)} className={inputClass} />
          </Field>
          {sinSenal && <Aviso>Necesitas señal para responder.</Aviso>}
          {error && <Aviso>{error}</Aviso>}
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secundario" Icon={X} disabled={busy || sinSenal} onClick={() => void responder(false)}>
              Rechazar
            </Button>
            <Button
              Icon={Check}
              disabled={busy || sinSenal || !animal || motivoNo !== null}
              onClick={() => (borra ? setConfirmar(true) : void responder(true))}
            >
              Aprobar
            </Button>
          </div>
        </>
      )}
    </Sheet>
  );
}

const Aviso = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="text-base font-semibold text-alerta-700">
    {children}
  </p>
);
