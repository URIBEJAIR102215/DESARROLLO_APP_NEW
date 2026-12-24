"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { contarHistorial, eliminarAnimal } from "@/lib/db/borrar";
import type { Animal } from "@/lib/db/types";
import { useGuardar } from "@/lib/use-guardar";

/** Solo para el dueño: borrar un duplicado o un registro hecho por error. */
export function DeleteAnimal({ animal }: { animal: Animal }) {
  const router = useRouter();
  const historial = useLiveQuery(() => contarHistorial(animal.id), [animal.id], 0);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { guardando, correr } = useGuardar(setError);

  async function remove() {
    await eliminarAnimal(animal.id);
    router.replace("/ganado");
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-12 items-center justify-center gap-2 text-base font-semibold text-alerta-700"
      >
        <Trash2 aria-hidden className="size-5" strokeWidth={2.25} />
        Eliminar definitivamente
      </button>
      <Sheet open={open} title={`Eliminar a ${animal.name}`} onClose={() => setOpen(false)}>
        <p className="text-base">
          Úsalo solo si está <strong>duplicado</strong> o se registró <strong>por error</strong>. Si se vendió o murió, regístralo como baja para
          conservar su historial.
        </p>
        <p className="rounded-xl bg-alerta-100 p-3 text-base text-alerta-900">
          Se borra el animal
          {historial > 0 && <> con {historial === 1 ? "1 registro" : `sus ${historial} registros`} de salud, peso, gastos y reproducción</>}. No se
          puede deshacer.
        </p>
        {error && (
          <p role="alert" className="text-base font-semibold text-alerta-700">
            {error}
          </p>
        )}
        <Button variant="secundario" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button variant="peligro" Icon={Trash2} onClick={() => void correr(remove)} disabled={guardando}>
          Sí, eliminar para siempre
        </Button>
      </Sheet>
    </>
  );
}
