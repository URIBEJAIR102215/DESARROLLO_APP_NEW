"use client";

import { CircleCheck, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "./button";

/** Ventana de confirmación en el centro de la pantalla: se ve sin importar dónde esté el botón de guardar. */
export function AvisoGuardado({ texto, onClose }: { texto: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (texto && !d.open) d.showModal();
    if (!texto && d.open) d.close();
  }, [texto]);
  return (
    <dialog
      ref={ref}
      aria-labelledby="aviso-guardado"
      aria-describedby="aviso-guardado-texto"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-white p-0 text-tinta backdrop:bg-black/50"
    >
      <div className="relative flex flex-col items-center gap-3 p-6 pt-10 text-center">
        <button type="button" onClick={onClose} aria-label="Cerrar" className="boton-redondo absolute right-3 top-3">
          <X aria-hidden className="size-6" strokeWidth={2.25} />
        </button>
        <CircleCheck aria-hidden className="size-16 text-pasto-700" strokeWidth={2.25} />
        <h2 id="aviso-guardado" className="text-2xl font-bold">
          Guardado
        </h2>
        <p id="aviso-guardado-texto" className="text-lg">
          {texto}
        </p>
        <Button autoFocus onClick={onClose} className="mt-2 w-full">
          OK
        </Button>
      </div>
    </dialog>
  );
}
