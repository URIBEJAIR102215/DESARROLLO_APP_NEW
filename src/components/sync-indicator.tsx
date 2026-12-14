"use client";

import Link from "next/link";
import { CloudCheck, CloudOff, CloudUpload, RefreshCw, TriangleAlert } from "lucide-react";
import { useSync } from "./sync-provider";

/**
 * Indicador discreto de conexión para la parte superior:
 * "En línea", "Sin señal" o "X pendientes por subir".
 * Tocarlo abre la pantalla de Respaldo (estado e inicio de sesión).
 */
export function SyncIndicator() {
  const { online, syncing, pending, lastResult } = useSync();

  let Icon = CloudCheck;
  let label = "En línea";
  let tone = "bg-pasto-100 text-pasto-900 border-pasto-700";

  if (!online) {
    Icon = CloudOff;
    // El ícono de nube tachada ya dice "sin señal": el texto queda corto para no tapar el título
    label = pending.total ? `${pending.total} por subir` : "Sin señal";
    tone = "bg-tierra-100 text-tierra-900 border-tierra-700";
  } else if (syncing) {
    Icon = RefreshCw;
    label = "Subiendo…";
  } else if (pending.errors > 0) {
    Icon = TriangleAlert;
    label = `${pending.errors} con error`;
    tone = "bg-alerta-100 text-alerta-900 border-alerta-700";
  } else if (lastResult?.state === "sin_sesion" || lastResult?.state === "sin_configurar") {
    Icon = CloudOff;
    label = "Sin respaldo";
    tone = "bg-sol-100 text-sol-900 border-sol-700";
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
    <Link
      href="/cuenta"
      title={hint ?? "Ver el respaldo"}
      aria-live="polite"
      aria-label={`${online ? "" : "Sin señal, "}${label}`}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-3 text-base font-bold ${tone} shrink-0`}
    >
      <Icon aria-hidden className={`size-5 ${syncing ? "animate-spin" : ""}`} strokeWidth={2.5} />
      <span className="whitespace-nowrap">{label}</span>
    </Link>
  );
}
