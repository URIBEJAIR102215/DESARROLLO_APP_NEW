"use client";

import { RefreshCw } from "lucide-react";
import Image from "next/image";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { nombreHacienda } from "@/lib/auth/hacienda";
import { useAcceso, useCuenta } from "@/lib/auth/session";
import { AccessPanel } from "./access-panel";
import { AdminPanel } from "./admin-panel";
import { HaciendaEliminada } from "./hacienda-eliminada";
import { PedirNombreHacienda } from "./nombre-hacienda";
import { SegundoFactor } from "./segundo-factor";
import { SessionPanel } from "./session-panel";

/**
 * Lo primero que se ve cuando la nube está conectada y nadie ha entrado en
 * este teléfono. Sin Supabase nunca aparece, y con sesión iniciada la app abre
 * directo aunque no haya señal.
 */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const acceso = useAcceso();
  const cuenta = useCuenta();
  const { online, syncing, syncNow } = useSync();
  if (acceso === "abierto")
    return (
      <>
        {children}
        <PedirNombreHacienda />
      </>
    );

  // El superadmin no tiene hacienda: en cualquier ruta ve solo su panel, después del segundo factor
  if (acceso === "superadmin")
    return (
      <SegundoFactor>
        <AdminPanel />
      </SegundoFactor>
    );

  return (
    <main className="acceso mx-auto flex w-full max-w-md flex-1 flex-col gap-5 bg-cal px-4 pb-8 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <div className="flex items-center gap-3">
        <Image src="/icons/icon-192.png" alt="" width={56} height={56} unoptimized priority className="size-14 rounded-2xl shadow-sm" />
        <h1 className="text-3xl font-extrabold">Mi Ganado</h1>
      </div>
      {acceso === "eliminada" ? (
        <HaciendaEliminada />
      ) : acceso === "desactivado" || acceso === "suspendida" ? (
        <>
          <p className="rounded-2xl bg-alerta-100 p-4 text-base font-semibold text-alerta-900">
            {acceso === "suspendida"
              ? `${nombreHacienda(cuenta?.hacienda) ?? "Tu hacienda"} está suspendida. Los datos no se borraron: siguen guardados y vuelven cuando se reactive.`
              : "Tu acceso a la hacienda está desactivado. Habla con el dueño para que lo active."}
          </p>
          <Button Icon={RefreshCw} disabled={!online || syncing} onClick={() => void syncNow()}>
            {syncing ? "Comprobando…" : "Volver a comprobar"}
          </Button>
          <SessionPanel />
        </>
      ) : acceso === "cerrada" ? (
        <SessionPanel />
      ) : (
        <AccessPanel />
      )}
    </main>
  );
}
