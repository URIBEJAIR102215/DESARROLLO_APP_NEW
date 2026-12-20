import type { Animal } from "@/lib/db/types";

export type Orden = "nombre" | "jovenes" | "mayores";

/** Ordena una copia. En los órdenes por edad, los que no tienen fecha de nacimiento van al final. */
export function ordenarAnimales<T extends Pick<Animal, "name" | "birth_date">>(animales: T[], orden: Orden): T[] {
  const porNombre = (a: T, b: T) => a.name.localeCompare(b.name, "es");
  return [...animales].sort((a, b) => {
    if (orden === "nombre") return porNombre(a, b);
    if (!a.birth_date || !b.birth_date) return Number(!a.birth_date) - Number(!b.birth_date) || porNombre(a, b);
    const mayorPrimero = a.birth_date.localeCompare(b.birth_date);
    return (orden === "mayores" ? mayorPrimero : -mayorPrimero) || porNombre(a, b);
  });
}
