"use client";

import { Pencil, Save } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { faltaNombre, guardarNombreHacienda, nombreHacienda } from "@/lib/auth/hacienda";
import { useCuenta } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/sync/supabase-client";
import { useAccion } from "./access-panel";

function FormNombre({ inicial, onListo }: { inicial: string; onListo: () => void }) {
  const { online } = useSync();
  const { run, busy, error } = useAccion();
  const [nombre, setNombre] = useState(inicial);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await guardarNombreHacienda(nombre);
          onListo();
        });
      }}
    >
      <Field label="Nombre de la hacienda" htmlFor="nombre-hacienda" hint="Tus colaboradores también lo ven.">
        <input
          id="nombre-hacienda"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={60}
          autoComplete="organization"
          placeholder="Ej.: La Esperanza"
          className={inputClass}
        />
      </Field>
      {!online && <p className="rounded-xl bg-sol-100 p-3 text-base">Para guardar el nombre necesitas señal.</p>}
      {error}
      <Button type="submit" Icon={Save} disabled={busy || !online || !nombre.trim()}>
        {busy ? "Guardando…" : "Guardar nombre"}
      </Button>
    </form>
  );
}

/** Al entrar: si la hacienda aún no tiene nombre, se lo pregunta al dueño. Se puede dejar para después. */
export function PedirNombreHacienda() {
  const cuenta = useCuenta();
  const { online } = useSync();
  const [despues, setDespues] = useState(false);
  const abrir = isSupabaseConfigured() && faltaNombre(cuenta) && online && !despues;
  return (
    <Sheet open={abrir} title="¿Cómo se llama tu hacienda?" onClose={() => setDespues(true)}>
      {abrir && (
        <>
          <FormNombre inicial="" onListo={() => {}} />
          <Button variant="suave" onClick={() => setDespues(true)}>
            Ahora no
          </Button>
        </>
      )}
    </Sheet>
  );
}

/** En Respaldo: el dueño pone o cambia el nombre cuando quiera. */
export function CambiarNombreHacienda() {
  const nombre = nombreHacienda(useCuenta()?.hacienda);
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <Button variant="secundario" Icon={Pencil} onClick={() => setAbierto(true)}>
        {nombre ? "Cambiar nombre" : "Poner nombre"}
      </Button>
      <Sheet open={abierto} title="Nombre de la hacienda" onClose={() => setAbierto(false)}>
        {abierto && <FormNombre inicial={nombre ?? ""} onListo={() => setAbierto(false)} />}
      </Sheet>
    </>
  );
}
