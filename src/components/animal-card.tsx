"use client";

import Link from "next/link";
import { CATEGORY_LABEL, STATUS_LABEL } from "@/lib/db/animals";
import type { Animal } from "@/lib/db/types";
import { formatAge } from "@/lib/dates/dates";
import type { AlertLevel } from "@/lib/alerts/alerts";
import { AnimalPhoto } from "./animal-photo";

const DOT: Record<AlertLevel, string> = { rojo: "bg-alerta-500", amarillo: "bg-sol-500", verde: "bg-pasto-500" };
const DOT_LABEL: Record<AlertLevel, string> = { rojo: "Urgente", amarillo: "Próximo", verde: "Al día" };

/** Tarjeta con foto grande: la foto es la identificación del animal. */
export function AnimalCard({ animal, level }: { animal: Animal; level?: AlertLevel | null }) {
  const inactive = animal.status !== "activo";
  return (
    <Link
      href={`/ganado/ficha?id=${animal.id}`}
      className="group relative block overflow-hidden rounded-2xl border-2 border-pasto-900 bg-white active:scale-[0.98]"
    >
      <AnimalPhoto animal={animal} className={`aspect-square w-full ${inactive ? "grayscale" : ""}`} />
      {level && (
        <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-white px-2 py-1 text-sm font-bold">
          <span className={`size-3 rounded-full ${DOT[level]}`} aria-hidden />
          {DOT_LABEL[level]}
        </span>
      )}
      <div className="border-t-2 border-pasto-900 px-3 py-2">
        <p className="truncate text-xl font-bold">{animal.name}</p>
        <p className="truncate text-base text-tinta/80">
          {inactive ? STATUS_LABEL[animal.status] : `${CATEGORY_LABEL[animal.category]}, ${formatAge(animal.birth_date)}`}
        </p>
      </div>
    </Link>
  );
}
