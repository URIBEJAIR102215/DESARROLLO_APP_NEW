"use client";

import { Camera, ImageIcon, LoaderCircle } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { processPhoto, type ProcessedPhoto } from "@/lib/images/compress";
import type { PhotoKind } from "@/lib/db/types";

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
  const preview = useMemo(() => (value ? URL.createObjectURL(value.thumbnail ?? value.blob) : null), [value]);
  // Libera la memoria de la vista previa anterior
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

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
    "flex min-h-14 flex-1 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-pasto-900 px-3 text-lg font-bold active:scale-[0.97]";

  return (
    <div className="flex flex-col gap-2">
      <span className="text-lg font-bold">{label}</span>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob local, no pasa por el optimizador
        <img src={preview} alt="Foto elegida" className="aspect-[4/3] w-full rounded-2xl border-2 border-pasto-900 object-cover" />
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center rounded-2xl border-2 border-dashed border-pasto-900/50 bg-white text-tinta/60">
          {busy ? <LoaderCircle aria-label="Procesando foto" className="size-10 animate-spin" /> : <Camera aria-hidden className="size-14" />}
        </div>
      )}
      <div className="flex gap-2">
        <label htmlFor={`${id}-cam`} className={`${btn} bg-pasto-700 text-white`}>
          <Camera aria-hidden className="size-6" strokeWidth={2.5} />
          {value ? "Otra foto" : "Tomar foto"}
        </label>
        <input id={`${id}-cam`} type="file" accept="image/*" capture="environment" className="sr-only" onChange={handle} />
        <label htmlFor={`${id}-gal`} className={`${btn} bg-white`}>
          <ImageIcon aria-hidden className="size-6" strokeWidth={2.5} />
          Galería
        </label>
        <input id={`${id}-gal`} type="file" accept="image/*" className="sr-only" onChange={handle} />
      </div>
      {error && <p className="text-base font-bold text-alerta-700">{error}</p>}
    </div>
  );
}
