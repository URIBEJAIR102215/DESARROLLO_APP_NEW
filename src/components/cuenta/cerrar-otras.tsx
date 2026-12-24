"use client";

import { Smartphone } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cerrarOtrasSesiones } from "@/lib/sync/auth";
import { useAccion } from "./access-panel";

/** Para un teléfono perdido o prestado: cierra la sesión de esta cuenta en los demás. */
export function CerrarOtras({ children }: { children: React.ReactNode }) {
  const { online } = useSync();
  const { run, busy, error } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [hecho, setHecho] = useState(false);
  return (
    <>
      {hecho && (
        <p role="status" className="rounded-xl bg-pasto-100 p-3 text-base">
          Listo: tu cuenta quedó abierta solo en este teléfono.
        </p>
      )}
      <Button variant="secundario" Icon={Smartphone} disabled={!online || busy} onClick={() => setAbierto(true)}>
        Perdí un teléfono
      </Button>
      <Sheet open={abierto} title="Cerrar sesión en los demás teléfonos" onClose={() => !busy && setAbierto(false)}>
        {children}
        {error}
        <Button
          variant="peligro"
          disabled={!online || busy}
          onClick={() =>
            run(async () => {
              await cerrarOtrasSesiones();
              setHecho(true);
              setAbierto(false);
            })
          }
        >
          {busy ? "Cerrando…" : "Cerrar en los demás"}
        </Button>
        <Button variant="secundario" disabled={busy} onClick={() => setAbierto(false)}>
          Cancelar
        </Button>
      </Sheet>
    </>
  );
}
