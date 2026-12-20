"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Camera, FileText, RotateCcw, Trash2 } from "lucide-react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { describeQueue, resetErrors } from "@/lib/sync/queue-view";

const MAX_VISIBLE = 30;

const RESULT_TEXT = {
  sin_internet: "No hay señal. Se sube solo cuando vuelva.",
  sin_configurar: "La nube no está conectada todavía.",
  sin_sesion: "Entra con tu correo (abajo) para poder subir.",
  sin_acceso: "El dueño desactivó tu acceso. No se sube ni se baja nada.",
} as const;

/** Lista de lo que falta subir, con el motivo si algo falló. */
export function SyncPanel() {
  const { online, syncing, syncNow, lastResult } = useSync();
  const rows = useLiveQuery(() => describeQueue(), [], null);
  if (!rows) return null;

  const errors = rows.filter((r) => r.status === "error").length;
  const note =
    lastResult?.state === "error"
      ? `La nube respondió con un error: ${lastResult.message}`
      : lastResult && lastResult.state !== "ok"
      ? RESULT_TEXT[lastResult.state]
      : lastResult?.state === "ok" && lastResult.waiting > 0
        ? `${lastResult.waiting} registros esperan a que suban sus fotos.`
        : null;

  return (
    <section aria-labelledby="pendientes" className="flex flex-col gap-3 tarjeta p-4">
      <h2 id="pendientes" className="text-lg font-bold">
        Qué falta subir
      </h2>
      {note && <p className="rounded-xl bg-sol-100 p-3 text-base">{note}</p>}
      {rows.length === 0 ? (
        <p className="text-base">Nada. Todo está respaldado.</p>
      ) : (
        <>
          <ul className="flex flex-col divide-y divide-linea">
            {rows.slice(0, MAX_VISIBLE).map((r) => {
              const Icon = r.kind === "foto" ? Camera : r.kind === "borrado" ? Trash2 : FileText;
              return (
                <li key={r.seq} className="flex items-start gap-3 py-2">
                  <Icon aria-hidden className="mt-1 size-6 shrink-0" strokeWidth={2.5} />
                  <div className="min-w-0 flex-1">
                    <p className="text-base">
                      <strong>
                        {r.kind === "foto" ? "Foto de " : r.kind === "borrado" ? "Borrar " : ""}
                        {r.kind === "registro" ? r.what : r.what.toLowerCase()}
                      </strong>
                      {r.animal && <>, {r.animal}</>}
                    </p>
                    {r.status === "error" ? (
                      <p className="text-base font-bold text-alerta-700">
                        Falló {r.attempts} {r.attempts === 1 ? "vez" : "veces"}: {r.error ?? "sin detalle"}
                      </p>
                    ) : (
                      <p className="text-base text-tenue">Pendiente</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {rows.length > MAX_VISIBLE && <p className="text-base">…y {rows.length - MAX_VISIBLE} más.</p>}
          {errors > 0 && (
            <Button
              variant="secundario"
              Icon={RotateCcw}
              disabled={!online || syncing}
              onClick={async () => {
                await resetErrors();
                await syncNow();
              }}
            >
              Reintentar lo que falló ({errors})
            </Button>
          )}
        </>
      )}
    </section>
  );
}
