"use client";

import { CloudCheck, CloudOff, CloudUpload, RefreshCw, TriangleAlert } from "lucide-react";
import { useSync } from "./sync-provider";

/**
 * Indicador discreto de conexión para la parte superior:
 * "En línea", "Sin internet" o "X pendientes por subir".
 * Tocarlo fuerza una sincronización.
 */
export function SyncIndicator() {
  const { online, syncing, pending, lastResult, syncNow } = useSync();

  let Icon = CloudCheck;
  let label = "En línea";
  let tone = "bg-pasto-100 text-pasto-900 border-pasto-700";

  if (!online) {
    Icon = CloudOff;
    label = pending.total ? `Sin internet · ${pending.total} por subir` : "Sin internet";
    tone = "bg-tierra-100 text-tierra-900 border-tierra-700";
  } else if (syncing) {
    Icon = RefreshCw;
    label = "Subiendo…";
  } else if (pending.errors > 0) {
    Icon = TriangleAlert;
    label = `${pending.errors} con error`;
    tone = "bg-alerta-100 text-alerta-900 border-alerta-700";
  } else if (pending.total > 0) {
    Icon = CloudUpload;
    label = `${pending.total} por subir`;
    tone = "bg-sol-100 text-sol-900 border-sol-700";
  }

  const hint =
    lastResult?.state === "sin_configurar"
      ? "Falta conectar Supabase: los datos se guardan solo en este teléfono"
      : lastResult?.state === "sin_sesion"
        ? "Inicia sesión para respaldar en la nube"
        : undefined;

  return (
    <button
      type="button"
      onClick={() => void syncNow()}
      disabled={!online || syncing}
      title={hint ?? "Tocar para sincronizar ahora"}
      aria-live="polite"
      className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-base font-bold ${tone} disabled:opacity-90`}
    >
      <Icon aria-hidden className={`size-5 ${syncing ? "animate-spin" : ""}`} strokeWidth={2.5} />
      <span className="whitespace-nowrap">{label}</span>
    </button>
  );
}
