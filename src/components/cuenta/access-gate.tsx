"use client";

import { RefreshCw } from "lucide-react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { useAcceso } from "@/lib/auth/session";
import { AccessPanel } from "./access-panel";
import { PedirNombreHacienda } from "./nombre-hacienda";
import { SessionPanel } from "./session-panel";

/**
 * Lo primero que se ve cuando la nube está conectada y nadie ha entrado en
 * este teléfono. Sin Supabase nunca aparece, y con sesión iniciada la app abre
 * directo aunque no haya señal.
 */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const acceso = useAcceso();
  const { online, syncing, syncNow } = useSync();
  if (acceso === "abierto")
    return (
      <>
        {children}
        <PedirNombreHacienda />
      </>
    );

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 bg-cal px-4 pb-8 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <h1 className="text-3xl font-extrabold">Mi Ganado</h1>
      {acceso === "desactivado" ? (
        <>
          <p className="rounded-2xl bg-alerta-100 p-4 text-base font-semibold text-alerta-900">
            Tu acceso a la hacienda está desactivado. Habla con el dueño para que lo active.
          </p>
          <Button Icon={RefreshCw} disabled={!online || syncing} onClick={() => void syncNow()}>
            {syncing ? "Comprobando…" : "Volver a comprobar"}
          </Button>
          <SessionPanel />
        </>
      ) : (
        <AccessPanel />
      )}
    </main>
  );
}
