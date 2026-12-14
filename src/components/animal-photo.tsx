"use client";

import { PawPrint } from "lucide-react";
import type { Animal } from "@/lib/db/types";
import { usePhotoUrl } from "@/lib/images/photo-url";

/** Foto del animal (miniatura en listas, grande en la ficha). */
export function AnimalPhoto({ animal, large = false, className = "" }: { animal: Animal; large?: boolean; className?: string }) {
  const url = usePhotoUrl(large ? (animal.photo_url ?? animal.thumbnail_url) : (animal.thumbnail_url ?? animal.photo_url));
  if (!url) {
    return (
      <div className={`grid place-items-center bg-pasto-100 text-pasto-700 ${className}`} aria-hidden>
        <PawPrint className="size-1/3" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- blob local o URL firmada
  return <img src={url} alt={`Foto de ${animal.name}`} className={`object-cover ${className}`} />;
}
