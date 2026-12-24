"use client";

import { ArrowLeft, CloudUpload, History, Scale } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { AvisosRespaldo } from "@/components/avisos-respaldo";
import { EmpleadosPanel } from "@/components/cuenta/empleados-panel";
import { SessionPanel } from "@/components/cuenta/session-panel";
import { SyncPanel } from "@/components/sync-panel";
import { useSync } from "@/components/sync-provider";
import { Button, ButtonLink } from "@/components/ui/button";
import { useCuenta } from "@/lib/auth/session";

/** Respaldo en la nube: estado de la sincronización y sesión. Al final, el acceso a Peso IA. */
export default function CuentaPage() {
  const { online, pending, syncing, syncNow, lastSyncAt } = useSync();
  const cuenta = useCuenta();

  return (
    <AppShell
      title="Respaldo"
      action={
        <Link href="/" aria-label="Volver" className="boton-redondo">
          <ArrowLeft aria-hidden className="size-6" strokeWidth={2.25} />
        </Link>
      }
    >
      <section className="flex flex-col gap-2 tarjeta p-4 text-base">
        <p>
          Señal: <strong>{online ? "con internet" : "sin internet"}</strong>
        </p>
        <p>
          Por subir: <strong>{pending.records}</strong> registros y <strong>{pending.photos}</strong> fotos
          {pending.errors > 0 && <span className="font-bold text-alerta-700"> ({pending.errors} con error)</span>}
        </p>
        {lastSyncAt && <p>Última subida: {lastSyncAt.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })}</p>}
        <Button Icon={CloudUpload} onClick={() => void syncNow()} disabled={!online || syncing || !cuenta}>
          {syncing ? "Subiendo…" : "Subir ahora"}
        </Button>
      </section>

      <AvisosRespaldo />
      <SyncPanel />
      {cuenta?.rol === "dueno" && <EmpleadosPanel />}
      {cuenta?.rol === "dueno" && (
        <ButtonLink href="/historial" variant="secundario" Icon={History} className="w-full">
          Historial de cambios
        </ButtonLink>
      )}
      <SessionPanel />
      <ButtonLink href="/peso" variant="secundario" Icon={Scale} className="w-full">
        Peso IA
      </ButtonLink>
    </AppShell>
  );
}
