"use client";

import { AppShell } from "@/components/app-shell";
import { MesLeche } from "@/components/leche/mes-leche";
import { PrecioLeche } from "@/components/leche/precio-leche";
import { RegistroLeche } from "@/components/leche/registro-leche";
import { useRol } from "@/lib/auth/session";

/** El empleado anota los litros; el dueño pone el precio y ve el mes. */
export default function LechePage() {
  const dueno = useRol() === "dueno";
  return (
    <AppShell title="Leche">
      {dueno ? (
        <>
          <MesLeche />
          <PrecioLeche />
        </>
      ) : (
        <RegistroLeche />
      )}
    </AppShell>
  );
}
