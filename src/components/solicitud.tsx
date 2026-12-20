"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { formatDateEC } from "@/lib/dates/dates";
import { ESTADO_LABEL, listarSolicitudes, MOTIVO_LABEL, type EstadoSolicitud, type SolicitudVista } from "@/lib/db/solicitudes";

const TONO: Record<EstadoSolicitud, string> = {
  por_subir: "bg-piedra text-tinta",
  en_revision: "bg-sol-100 text-sol-900",
  aprobada: "bg-pasto-100 text-pasto-900",
  rechazada: "bg-alerta-100 text-alerta-900",
};

/** Una solicitud con su estado y la respuesta del dueño. */
export function EstadoSolicitudView({ s, conNombre = false }: { s: SolicitudVista; conNombre?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-base font-semibold">{conNombre ? (s.animal_nombre ?? "Animal") : "Solicitud de baja"}</p>
        <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${TONO[s.estadoVisible]}`}>{ESTADO_LABEL[s.estadoVisible]}</span>
      </div>
      <p className="text-sm text-tenue">
        {MOTIVO_LABEL[s.motivo]}, {formatDateEC(s.fecha)}
      </p>
      {s.nota && <p className="text-base">{s.nota}</p>}
      {s.nota_dueno && (
        <p className="text-base">
          <strong>Respuesta del dueño:</strong> {s.nota_dueno}
        </p>
      )}
      {s.error && <p className="text-base font-semibold text-alerta-700">No se pudo subir: {s.error}</p>}
    </div>
  );
}

const VISIBLES = 3;

/** Las solicitudes del empleado. Sigue aquí aunque el animal ya se haya borrado. */
export function MisSolicitudes() {
  const todas = useLiveQuery(() => listarSolicitudes(), [], []);
  const [ver, setVer] = useState(false);
  if (todas.length === 0) return null;
  return (
    <section aria-labelledby="mis-solicitudes" className="flex flex-col gap-3">
      <h2 id="mis-solicitudes" className="text-lg font-bold">
        Mis solicitudes de baja
      </h2>
      <div className="overflow-hidden tarjeta">
        <ul className="divide-y divide-linea">
          {(ver ? todas : todas.slice(0, VISIBLES)).map((s) => (
            <li key={s.id} className="px-4 py-3">
              <EstadoSolicitudView s={s} conNombre />
            </li>
          ))}
        </ul>
        {todas.length > VISIBLES && (
          <button
            type="button"
            onClick={() => setVer((v) => !v)}
            aria-expanded={ver}
            className="min-h-12 w-full border-t border-linea text-base font-semibold text-pasto-700 active:bg-cal"
          >
            {ver ? "Ver menos" : `Ver las ${todas.length}`}
          </button>
        )}
      </div>
    </section>
  );
}
