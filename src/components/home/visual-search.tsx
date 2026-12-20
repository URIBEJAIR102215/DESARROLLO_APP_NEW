"use client";

import { Camera, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AnimalPhoto } from "@/components/animal-photo";
import { PhotoPicker } from "@/components/photo-picker";
import { Sheet } from "@/components/ui/sheet";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { searchByPhoto, type VisualMatch } from "@/lib/images/visual-search";

/** "¿Qué vaca es esta?": toma una foto y muestra las más parecidas del inventario. */
export function VisualSearch() {
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ matches: VisualMatch[]; skipped: number } | null>(null);

  async function onPhoto(p: ProcessedPhoto | null) {
    setPhoto(p);
    setResult(null);
    if (!p) return;
    setBusy(true);
    try {
      setResult(await searchByPhoto(p.thumbnail ?? p.blob));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl px-2 text-base font-semibold text-pasto-700 active:bg-piedra"
      >
        <Camera aria-hidden className="size-5" strokeWidth={2.25} />
        Buscar con una foto
      </button>
      <Sheet open={open} title="Buscar con una foto" onClose={() => setOpen(false)}>
        <p className="text-base">
          Toma una foto del animal de lado. La app compara colores y manchas con las fotos del inventario y te muestra
          las más parecidas. <strong>Es una ayuda aproximada: confirma tú cuál es.</strong>
        </p>
        <PhotoPicker value={photo} onChange={onPhoto} label="Foto a comparar" />
        {busy && (
          <p className="flex items-center gap-2 text-base">
            <LoaderCircle aria-hidden className="size-6 animate-spin" /> Comparando…
          </p>
        )}
        {result && (
          <div className="flex flex-col gap-2">
            {result.matches.length === 0 ? (
              <p className="text-base">No hay fotos del inventario para comparar.</p>
            ) : (
              <>
                <p className="text-base font-semibold">¿Es alguno de estos?</p>
                <ul className="flex flex-col gap-2">
                  {result.matches.map(({ animal, score }) => (
                    <li key={animal.id}>
                      <Link
                        href={`/ganado/ficha?id=${animal.id}`}
                        className="flex items-center gap-3 tarjeta p-2 transition-transform active:scale-[0.98]"
                      >
                        <AnimalPhoto animal={animal} className="size-20 shrink-0 rounded-xl" />
                        <span className="flex-1 text-lg font-bold">{animal.name}</span>
                        <span className="pr-2 text-sm tabular-nums text-tenue">Parecido {score}%</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.skipped > 0 && (
              <p className="text-sm text-tenue">
                {result.skipped} animales no se pudieron comparar porque su foto no está en este teléfono y no hay señal.
              </p>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
