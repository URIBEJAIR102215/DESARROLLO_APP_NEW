"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { AnimalPicker } from "@/components/animal-picker";
import { PhotoPicker } from "@/components/photo-picker";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { isPossibleMother, updateAnimal } from "@/lib/db/animals";
import { getDB } from "@/lib/db/dexie";
import type { Animal, AnimalCategory } from "@/lib/db/types";
import { todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { SectionButton } from "./section";

/** Corregir nombre, categoría, fecha, madre o foto. */
export function EditAnimal({ animal }: { animal: Animal }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(animal.name);
  const [category, setCategory] = useState<AnimalCategory>(animal.category);
  const [sex, setSex] = useState(animal.sex ?? null);
  const [date, setDate] = useState(animal.birth_date ?? "");
  const [mother, setMother] = useState(animal.mother_id ?? null);
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mothers = useLiveQuery(
    () => getDB().animals.filter((a) => a.id !== animal.id && isPossibleMother(a)).sortBy("name"),
    [animal.id],
    [],
  );

  function start() {
    setName(animal.name);
    setCategory(animal.category);
    setSex(animal.sex ?? null);
    setDate(animal.birth_date ?? "");
    setMother(animal.mother_id ?? null);
    setPhoto(null);
    setError(null);
    setOpen(true);
  }

  async function save() {
    if (!name.trim()) return setError("El nombre no puede quedar vacío.");
    await updateAnimal(
      animal,
      {
        name: name.trim(),
        category,
        sex: category === "ternero" ? sex : category === "vaca" ? "hembra" : "macho",
        birth_date: date || null,
        mother_id: mother,
      },
      photo,
    );
    setOpen(false);
  }

  return (
    <>
      <SectionButton Icon={Pencil} onClick={start}>
        Editar
      </SectionButton>
      <Sheet open={open} title={`Editar a ${animal.name}`} onClose={() => setOpen(false)}>
        <PhotoPicker value={photo} onChange={setPhoto} label="Cambiar foto (opcional)" />
        <Field label="Nombre" htmlFor="enombre">
          <input id="enombre" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </Field>
        <Choice<AnimalCategory>
          name="Categoría"
          value={category}
          onChange={setCategory}
          options={[
            { value: "vaca", label: "Vaca" },
            { value: "toro", label: "Toro" },
            { value: "ternero", label: "Ternero" },
          ]}
        />
        {category === "ternero" && (
          <Choice<"hembra" | "macho">
            name="Sexo"
            value={sex}
            onChange={setSex}
            columns={2}
            options={[
              { value: "hembra", label: "Hembra" },
              { value: "macho", label: "Macho" },
            ]}
          />
        )}
        <Field label="Fecha de nacimiento" htmlFor="efecha">
          <input id="efecha" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Madre">
          <AnimalPicker animals={mothers} value={mother} onChange={setMother} emptyText="No hay vacas registradas." />
        </Field>
        {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
        <Button onClick={save}>Guardar cambios</Button>
      </Sheet>
    </>
  );
}
