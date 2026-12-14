"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Save } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AnimalPicker } from "@/components/animal-picker";
import { AppShell } from "@/components/app-shell";
import { PhotoPicker } from "@/components/photo-picker";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { isPossibleMother, registerAnimal } from "@/lib/db/animals";
import { getDB } from "@/lib/db/dexie";
import type { AnimalCategory } from "@/lib/db/types";
import { defaultEventDate, todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";

function NuevoAnimal() {
  const router = useRouter();
  const params = useSearchParams();
  const mode = params.get("modo") === "nacimiento" ? "nacimiento" : "inventario";
  const nacimiento = mode === "nacimiento";

  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AnimalCategory | null>(nacimiento ? "ternero" : null);
  const [sex, setSex] = useState<"hembra" | "macho" | null>(null);
  const [date, setDate] = useState<string>(nacimiento ? todayISO() : "");
  const [dateTouched, setDateTouched] = useState(false);
  const [motherId, setMotherId] = useState<string | null>(params.get("madre"));
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const mothers = useLiveQuery(
    () => getDB().animals.filter((a) => isPossibleMother(a) && a.status === "activo").sortBy("name"),
    [],
    [],
  );

  function onPhoto(p: ProcessedPhoto | null) {
    setPhoto(p);
    // La fecha se llena con la de la foto (EXIF) solo si el usuario no la cambió a mano
    if (p?.takenAt && nacimiento && !dateTouched) setDate(defaultEventDate(p.takenAt));
  }

  async function save() {
    setError(null);
    if (!photo) return setError("Falta la foto: es la forma de reconocer al animal.");
    if (!name.trim()) return setError("Falta el nombre.");
    if (!category) return setError("Elige si es vaca, toro o ternero.");
    if (date && date > todayISO()) return setError("La fecha no puede ser futura.");
    setSaving(true);
    try {
      const a = await registerAnimal({
        mode,
        name,
        category,
        sex: category === "ternero" ? sex : category === "vaca" ? "hembra" : "macho",
        birth_date: date || null,
        mother_id: motherId,
        notes,
        photo,
      });
      router.replace(`/ganado/ficha?id=${a.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
      setSaving(false);
    }
  }

  return (
    <AppShell
      title={nacimiento ? "Nuevo nacimiento" : "Inventario inicial"}
      action={
        <Link href="/ganado" aria-label="Volver" className="grid size-12 shrink-0 place-items-center rounded-full bg-white">
          <ArrowLeft aria-hidden className="size-7" strokeWidth={2.5} />
        </Link>
      }
    >
      <PhotoPicker value={photo} onChange={onPhoto} label="Foto (obligatoria)" />

      <Field label="Nombre" htmlFor="nombre">
        <input id="nombre" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="off" />
      </Field>

      <Field label="Es">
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
      </Field>

      {category === "ternero" && (
        <Field label="Sexo">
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
        </Field>
      )}

      <Field
        label={nacimiento ? "Fecha de nacimiento" : "Fecha de nacimiento (si la sabes)"}
        htmlFor="fecha"
        hint={photo?.takenAt ? "Se tomó de la foto. Puedes cambiarla." : "Puedes poner una fecha pasada."}
      >
        <input
          id="fecha"
          type="date"
          value={date}
          max={todayISO()}
          onChange={(e) => {
            setDate(e.target.value);
            setDateTouched(true);
          }}
          className={inputClass}
        />
      </Field>

      <Field label={nacimiento ? "Madre" : "Madre (opcional)"}>
        <AnimalPicker
          animals={mothers}
          value={motherId}
          onChange={setMotherId}
          emptyText="Aún no hay vacas registradas. Regístralas primero en Inventario inicial."
        />
      </Field>

      <Field label="Notas (opcional)" htmlFor="notas">
        <textarea id="notas" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputClass} py-3`} />
      </Field>

      {error && (
        <p role="alert" className="rounded-2xl bg-alerta-100 p-3 text-lg font-bold text-alerta-900">
          {error}
        </p>
      )}

      <Button Icon={Save} onClick={save} disabled={saving} className="w-full">
        {saving ? "Guardando…" : "Guardar"}
      </Button>
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NuevoAnimal />
    </Suspense>
  );
}
