"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Save } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { AnimalPicker } from "@/components/animal-picker";
import { AppShell } from "@/components/app-shell";
import { NacimientoField, type Nacimiento } from "@/components/ficha/nacimiento-field";
import { PhotoPicker } from "@/components/photo-picker";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { textoError } from "@/lib/db/error-guardar";
import { useRol } from "@/lib/auth/session";
import { isPossibleMother, registerAnimal, STATUS_LABEL } from "@/lib/db/animals";
import { getDB } from "@/lib/db/dexie";
import { ANIMAL_STATUSES, type Animal, type AnimalCategory, type AnimalStatus } from "@/lib/db/types";
import { defaultEventDate, todayISO } from "@/lib/dates/dates";
import type { ProcessedPhoto } from "@/lib/images/compress";
import { parseDecimal } from "@/lib/units/numero";

function NuevoAnimal() {
  const router = useRouter();
  const params = useSearchParams();
  const dueno = useRol() === "dueno";
  // Desde la ficha de una vaca ("Registrar cría") ya se sabe que nació aquí
  const deMadre = params.get("madre");
  const [origen, setOrigen] = useState<Animal["origin"] | null>(deMadre ? "nacimiento" : null);
  const nacimiento = origen === "nacimiento";

  const [photo, setPhoto] = useState<ProcessedPhoto | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AnimalCategory | null>(deMadre ? "ternero" : null);
  const [sex, setSex] = useState<"hembra" | "macho" | null>(null);
  const [nac, setNac] = useState<Nacimiento>({ fecha: deMadre ? todayISO() : "", aprox: false });
  const [dateTouched, setDateTouched] = useState(false);
  const [motherId, setMotherId] = useState<string | null>(deMadre);
  const [estado, setEstado] = useState<AnimalStatus>("activo");
  const [fechaBaja, setFechaBaja] = useState(todayISO());
  const [precio, setPrecio] = useState("");
  const [fechaCompra, setFechaCompra] = useState(todayISO());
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
    if (p?.takenAt && nacimiento && !dateTouched) setNac({ fecha: defaultEventDate(p.takenAt), aprox: false });
  }

  function elegirOrigen(o: Animal["origin"]) {
    setOrigen(o);
    if (o === "nacimiento") {
      if (!category) setCategory("ternero");
      // Un nacimiento lleva fecha exacta: la de la foto o la de hoy
      if (!nac.fecha || nac.aprox) setNac({ fecha: defaultEventDate(photo?.takenAt), aprox: false });
    } else if (nacimiento && !dateTouched) {
      setNac({ fecha: "", aprox: false });
    }
  }

  // El estado "Guardando…" tarda un instante en pintarse: el ref frena un segundo toque antes
  const enCurso = useRef(false);
  async function save() {
    if (enCurso.current) return;
    enCurso.current = true;
    try {
      await guardar();
    } finally {
      enCurso.current = false;
    }
  }

  async function guardar() {
    setError(null);
    if (!photo) return setError("Falta la foto: es la forma de reconocer al animal.");
    if (!name.trim()) return setError("Falta el nombre.");
    if (!origen) return setError("Elige si nació aquí, lo compraste o ya lo tenías.");
    if (!category) return setError("Elige si es vaca, toro o ternero.");
    if (category === "ternero" && !sex) return setError("Elige si es hembra o macho.");
    if (!nac.fecha) return setError("Falta la fecha de nacimiento. Si no la sabes, pon una edad aproximada.");
    if (nac.fecha > todayISO()) return setError("La fecha no puede ser futura.");
    const valor = parseDecimal(precio) ?? NaN;
    const conPrecio = dueno && origen === "compra" && precio.trim() !== "";
    if (conPrecio && valor > 1_000_000) return setError("Revisa el precio: el número es demasiado grande.");
    if (conPrecio && !(valor >= 0.01)) return setError("Escribe el precio de compra en dólares o déjalo vacío.");
    if (conPrecio && !fechaCompra) return setError("Falta la fecha de compra.");
    if (conPrecio && fechaCompra > todayISO()) return setError("La fecha de compra no puede ser futura.");
    if (dueno && estado !== "activo" && !fechaBaja) return setError("Falta la fecha de la baja.");
    if (dueno && estado !== "activo" && fechaBaja > todayISO()) return setError("La fecha de la baja no puede ser futura.");
    setSaving(true);
    try {
      const a = await registerAnimal({
        mode: origen,
        name,
        category,
        sex: category === "ternero" ? sex : category === "vaca" ? "hembra" : "macho",
        birth_date: nac.fecha,
        nacimiento_aprox: nac.aprox,
        status: dueno ? estado : "activo",
        status_date: fechaBaja,
        compra: conPrecio ? { precio: Math.round(valor * 100) / 100, fecha: fechaCompra } : null,
        mother_id: motherId,
        notes,
        photo,
      });
      router.replace(`/ganado/ficha?id=${a.id}`);
    } catch (e) {
      setError(textoError(e));
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Registrar Animal"
      action={
        <Link href="/ganado" aria-label="Volver" className="boton-redondo">
          <ArrowLeft aria-hidden className="size-6" strokeWidth={2.25} />
        </Link>
      }
    >
      <PhotoPicker value={photo} onChange={onPhoto} label="Foto (obligatoria)" />

      <Field label="Nombre" htmlFor="nombre">
        <input id="nombre" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} autoComplete="off" />
      </Field>

      <Field label="¿Cómo llegó?">
        <Choice<Animal["origin"]>
          name="Cómo llegó"
          value={origen}
          onChange={elegirOrigen}
          options={[
            { value: "nacimiento", label: "Nació aquí" },
            { value: "compra", label: "Compra" },
            { value: "inventario", label: "Ya lo tenía" },
          ]}
        />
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

      {nacimiento ? (
        <Field label="Fecha de nacimiento" htmlFor="fecha" hint={photo?.takenAt && !dateTouched ? "Se tomó de la foto. Puedes cambiarla." : undefined}>
          <input
            id="fecha"
            type="date"
            value={nac.fecha}
            max={todayISO()}
            onChange={(e) => {
              setNac({ fecha: e.target.value, aprox: false });
              setDateTouched(true);
            }}
            className={inputClass}
          />
        </Field>
      ) : (
        <NacimientoField id="fecha" value={nac} onChange={setNac} />
      )}

      {/* El precio es dinero: un empleado no lo ve */}
      {dueno && origen === "compra" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Precio (opcional)" htmlFor="precio-compra" hint="En USD. Va a Gastos.">
            <input id="precio-compra" inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} className={inputClass} />
          </Field>
          <Field label="Fecha de compra" htmlFor="fecha-compra">
            <input id="fecha-compra" type="date" max={todayISO()} value={fechaCompra} onChange={(e) => setFechaCompra(e.target.value)} className={inputClass} />
          </Field>
        </div>
      )}

      {dueno && (
        <Field label="Estado">
          <Choice<AnimalStatus>
            name="Estado"
            value={estado}
            onChange={setEstado}
            columns={4}
            options={ANIMAL_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
          />
        </Field>
      )}
      {dueno && estado !== "activo" && (
        <Field label="Fecha de la baja" htmlFor="fbaja">
          <input id="fbaja" type="date" max={todayISO()} value={fechaBaja} onChange={(e) => setFechaBaja(e.target.value)} className={inputClass} />
        </Field>
      )}

      <Field label={nacimiento ? "Madre" : "Madre (opcional)"}>
        <AnimalPicker
          animals={mothers}
          value={motherId}
          onChange={setMotherId}
          emptyText="Aún no hay vacas registradas."
        />
      </Field>

      <Field label="Notas (opcional)" htmlFor="notas">
        <textarea id="notas" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputClass} py-3`} />
      </Field>

      {error && (
        <p role="alert" className="rounded-xl bg-alerta-100 px-4 py-3 text-base font-semibold text-alerta-900">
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
