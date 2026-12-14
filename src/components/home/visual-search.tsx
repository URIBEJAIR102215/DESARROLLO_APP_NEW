"use client";

import { Camera, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AnimalPhoto } from "@/components/animal-photo";
import { PhotoPicker } from "@/components/photo-picker";
import { Button } from "@/components/ui/button";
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
      <Button variant="secundario" Icon={Camera} onClick={() => setOpen(true)} className="w-full">
        Buscar con una foto
      </Button>
      <Sheet open={open} title="Buscar con una foto" onClose={() => setOpen(false)}>
        <p className="text-lg">
          Toma una foto del animal de lado. La app compara colores y manchas con las fotos del inventario y te muestra
          las más parecidas. <strong>Es una ayuda aproximada: confirma tú cuál es.</strong>
        </p>
        <PhotoPicker value={photo} onChange={onPhoto} label="Foto a comparar" />
        {busy && (
          <p className="flex items-center gap-2 text-lg">
            <LoaderCircle aria-hidden className="size-6 animate-spin" /> Comparando…
          </p>
        )}
        {result && (
          <div className="flex flex-col gap-2">
            {result.matches.length === 0 ? (
              <p className="text-lg">No hay fotos del inventario para comparar.</p>
            ) : (
              <>
                <p className="text-lg font-bold">¿Es alguno de estos?</p>
                <ul className="flex flex-col gap-2">
                  {result.matches.map(({ animal, score }) => (
                    <li key={animal.id}>
                      <Link
                        href={`/ganado/ficha?id=${animal.id}`}
                        className="flex items-center gap-3 rounded-2xl border-2 border-pasto-900/40 bg-white p-2 active:scale-[0.98]"
                      >
                        <AnimalPhoto animal={animal} className="size-20 shrink-0 rounded-xl" />
                        <span className="flex-1 text-xl font-bold">{animal.name}</span>
                        <span className="pr-2 text-base">Parecido {score}%</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {result.skipped > 0 && (
              <p className="text-base text-tinta/75">
                {result.skipped} animales no se pudieron comparar porque su foto no está en este teléfono y no hay señal.
              </p>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
