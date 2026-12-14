"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/** Hoja que sube desde abajo (usa <dialog> nativo: accesible y con Esc). */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none rounded-t-3xl bg-cal p-0 backdrop:bg-black/50 sm:mx-auto sm:max-w-lg"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b-2 border-pasto-900/15 bg-cal px-4 py-3">
        <h2 className="text-xl font-bold">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="grid size-12 place-items-center rounded-full bg-white active:scale-[0.97]"
        >
          <X aria-hidden className="size-7" strokeWidth={2.5} />
        </button>
      </div>
      <div className="flex flex-col gap-4 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
    </dialog>
  );
}
