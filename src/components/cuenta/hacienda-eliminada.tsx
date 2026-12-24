"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cerrarSesion } from "@/lib/auth/access";
import { nombreHacienda } from "@/lib/auth/hacienda";
import { useCuenta } from "@/lib/auth/session";
import { useAccion } from "./access-panel";

/** Lo que ve un teléfono cuya hacienda borró el superadmin. Nada se borra de aquí hasta que la persona toque el botón. */
export function HaciendaEliminada() {
  const cuenta = useCuenta();
  const { run, busy, error } = useAccion();
  return (
    <section className="flex flex-col gap-4 tarjeta p-4">
      <p className="rounded-xl bg-alerta-100 p-3 text-base font-semibold text-alerta-900">
        El administrador eliminó {nombreHacienda(cuenta?.hacienda) ?? "tu hacienda"}.
      </p>
      <p className="text-base">
        Sus datos ya no están en la nube y lo que quedó en este teléfono no se puede subir. Al salir se borra también de aquí.
      </p>
      <p className="text-base">Si quieres volver a usar la app, entra otra vez con tu correo como la primera vez.</p>
      {error}
      <Button
        variant="peligro"
        Icon={LogOut}
        disabled={busy}
        onClick={() =>
          run(async () => {
            await cerrarSesion({ perderPendientes: true });
            window.location.reload();
          })
        }
      >
        {busy ? "Borrando…" : "Borrar y salir"}
      </Button>
    </section>
  );
}
