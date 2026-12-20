"use client";

import { Camera, ImageIcon, LoaderCircle } from "lucide-react";
import { useId, useState } from "react";
import { processPhoto, type ProcessedPhoto } from "@/lib/images/compress";
import type { PhotoKind } from "@/lib/db/types";
import { useObjectUrl } from "@/lib/images/use-object-url";

/**
 * Dos botones grandes: "Tomar foto" (abre la cámara trasera) y
 * "Galería". Comprime según el tipo y devuelve también la fecha EXIF.
 */
export function PhotoPicker({
  kind = "general",
  value,
  onChange,
  label = "Foto",
}: {
  kind?: PhotoKind;
  value: ProcessedPhoto | null;
  onChange: (p: ProcessedPhoto | null) => void;
  label?: string;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const preview = useObjectUrl(value ? (value.thumbnail ?? value.blob) : null);

  async function handle(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await processPhoto(file, kind));
    } catch {
      setError("No se pudo leer esa foto. Prueba con otra.");
    } finally {
      setBusy(false);
    }
  }

  const btn =
    "flex min-h-13 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-2xl px-2 text-base font-semibold transition-transform active:scale-[0.97]";

  return (
    <div className="flex flex-col gap-2">
      <span className="text-base font-semibold">{label}</span>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob local, no pasa por el optimizador
        <img src={preview} alt="Foto elegida" className="aspect-[4/3] w-full rounded-2xl object-cover" />
      ) : busy ? (
        <p className="flex min-h-12 items-center gap-2 text-base text-tenue">
          <LoaderCircle aria-hidden className="size-5 animate-spin" /> Procesando foto…
        </p>
      ) : null}
      <div className="flex gap-2">
        <label htmlFor={`${id}-cam`} className={`${btn} bg-pasto-100 text-pasto-900`}>
          <Camera aria-hidden className="size-5.5" strokeWidth={2.25} />
          {value ? "Otra foto" : "Tomar foto"}
        </label>
        <input id={`${id}-cam`} type="file" accept="image/*" capture="environment" className="sr-only" onChange={handle} />
        <label htmlFor={`${id}-gal`} className={`${btn} bg-white ring-1 ring-inset ring-tinta/15`}>
          <ImageIcon aria-hidden className="size-5.5" strokeWidth={2.25} />
          Galería
        </label>
        <input id={`${id}-gal`} type="file" accept="image/*" className="sr-only" onChange={handle} />
      </div>
      {error && <p className="text-sm font-semibold text-alerta-700">{error}</p>}
    </div>
  );
}
