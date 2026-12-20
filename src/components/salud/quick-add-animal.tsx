"use client";

import { useState } from "react";
import { PhotoPicker } from "@/components/photo-picker";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { registerAnimal } from "@/lib/db/animals";
import type { AnimalCategory } from "@/lib/db/types";
import type { ProcessedPhoto } from "@/lib/images/compress";

/** Registro rápido (inventario) sin salir del formulario de Salud. */
export function QuickAddAnimal({
  open,
  initialName,
  onClose,
  onCreated,
}: {
  open: boolean;
  initialName: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState<AnimalCategory | null>(null);
  const [sex, setSex] = useState<"hembra" | "macho" | null>(null);
  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!photo) return setError("Falta la foto.");
    if (!name.trim()) return setError("Falta el nombre.");
    if (!category) return setError("Elige vaca, toro o ternero.");
    if (category === "ternero" && !sex) return setError("Elige si es hembra o macho.");
    setSaving(true);
    try {
      const a = await registerAnimal({
        mode: "inventario",
        name,
        category,
        sex: category === "vaca" ? "hembra" : category === "toro" ? "macho" : sex,
        photo,
      });
      onCreated(a.id);
      setPhoto(null);
      setCategory(null);
      setSex(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} title="Registrar animal" onClose={onClose}>
      <PhotoPicker value={photo} onChange={setPhoto} label="Foto (obligatoria)" />
      <Field label="Nombre" htmlFor="qnombre">
        <input id="qnombre" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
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
      <p className="text-base text-tenue">Los demás datos (edad, madre) se completan luego en su ficha.</p>
      {error && <p className="text-base font-semibold text-alerta-700">{error}</p>}
      <Button onClick={save} disabled={saving}>
        {saving ? "Guardando…" : "Guardar y elegir"}
      </Button>
    </Sheet>
  );
}
