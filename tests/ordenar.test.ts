import { expect, it } from "vitest";
import { ordenarAnimales, type Orden } from "@/lib/search/ordenar";

it("ordena por nombre y por edad, con los que no tienen fecha al final", () => {
  const lista = [
    { name: "Zoe", birth_date: "2020-01-01" },
    { name: "Ñata", birth_date: null },
    { name: "Nube", birth_date: "2026-06-01" },
    { name: "Ámbar", birth_date: "2023-01-01" },
  ];
  const nombres = (o: Orden) => ordenarAnimales(lista, o).map((a) => a.name);
  expect(nombres("nombre")).toEqual(["Ámbar", "Nube", "Ñata", "Zoe"]);
  expect(nombres("jovenes")).toEqual(["Nube", "Ámbar", "Zoe", "Ñata"]);
  expect(nombres("mayores")).toEqual(["Zoe", "Ámbar", "Nube", "Ñata"]);
});
