"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Baby, History, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AnimalPhoto } from "@/components/animal-photo";
import { AppShell } from "@/components/app-shell";
import { ExcelButton } from "@/components/export/excel-button";
import { DeleteAnimal } from "@/components/ficha/delete-animal";
import { EditAnimal } from "@/components/ficha/edit";
import { ExpensesSection } from "@/components/ficha/expenses";
import { HealthSection } from "@/components/ficha/health";
import { ReproductionSection } from "@/components/ficha/reproduction";
import { Empty, Section } from "@/components/ficha/section";
import { StatusBlock } from "@/components/ficha/status";
import { WeightsSection } from "@/components/ficha/weights";
import { ButtonLink } from "@/components/ui/button";
import { useCuenta, useRol } from "@/lib/auth/session";
import { CATEGORY_LABEL, edadAnimal } from "@/lib/db/animals";
import { getDB } from "@/lib/db/dexie";
import type { Animal } from "@/lib/db/types";
import { formatDateEC } from "@/lib/dates/dates";

function MiniAnimal({ animal, caption }: { animal: Animal; caption?: string }) {
  return (
    <Link href={`/ganado/ficha?id=${animal.id}`} className="flex items-center gap-3 rounded-xl bg-cal p-2 transition-transform active:scale-[0.98]">
      <AnimalPhoto animal={animal} className="size-14 shrink-0 rounded-lg" />
      <div className="min-w-0">
        <p className="truncate text-base font-semibold">{animal.name}</p>
        <p className="text-base text-tenue">{caption ?? edadAnimal(animal)}</p>
      </div>
    </Link>
  );
}

function Ficha() {
  const id = useSearchParams().get("id") ?? "";
  const dueno = useRol() === "dueno";
  const cuenta = useCuenta();
  const animal = useLiveQuery(async () => (await getDB().animals.get(id)) ?? null, [id], undefined);
  const mother = useLiveQuery(
    async () => (animal?.mother_id ? ((await getDB().animals.get(animal.mother_id)) ?? null) : null),
    [animal?.mother_id],
    null,
  );
  const children = useLiveQuery(() => getDB().animals.where("mother_id").equals(id).sortBy("birth_date"), [id], []);

  const back = (
    <Link href="/ganado" aria-label="Volver a Ganado" className="boton-redondo">
      <ArrowLeft aria-hidden className="size-6" strokeWidth={2.25} />
    </Link>
  );

  if (animal === undefined) return <AppShell title="Ficha" action={back}>{null}</AppShell>;
  if (animal === null) {
    return (
      <AppShell title="Ficha" action={back}>
        <p className="tarjeta p-4 text-base">Este animal no existe en este teléfono.</p>
      </AppShell>
    );
  }

  const female = animal.category === "vaca" || animal.sex === "hembra";

  return (
    <AppShell title={animal.name} action={back}>
      <div className="overflow-hidden tarjeta">
        <AnimalPhoto animal={animal} large className={`aspect-[4/3] w-full ${animal.status !== "activo" ? "grayscale" : ""}`} />
        <div className="flex items-start justify-between gap-2 p-4">
          <div>
            <p className="text-2xl font-bold leading-tight">{animal.name}</p>
            <p className="text-base">
              {CATEGORY_LABEL[animal.category]}
              {animal.sex && animal.category === "ternero" ? ` ${animal.sex}` : ""}, {edadAnimal(animal)}
            </p>
            {animal.birth_date && !animal.nacimiento_aprox && <p className="text-base text-tenue">Nació el {formatDateEC(animal.birth_date)}</p>}
            {animal.notes && <p className="mt-1 whitespace-pre-line text-base">{animal.notes}</p>}
          </div>
          <EditAnimal animal={animal} />
        </div>
      </div>

      <StatusBlock animal={animal} />

      <Section title="Familia" Icon={Users}>
        {mother ? <MiniAnimal animal={mother} caption="Madre" /> : <Empty>Sin madre registrada.</Empty>}
        {children.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-base font-semibold">Crías ({children.length})</p>
            {children.map((c) => (
              <MiniAnimal key={c.id} animal={c} />
            ))}
          </div>
        )}
        {female && animal.status === "activo" && (
          <ButtonLink href={`/ganado/nuevo?madre=${animal.id}`} variant="suave" Icon={Baby}>
            Registrar cría
          </ButtonLink>
        )}
      </Section>

      <HealthSection animalId={animal.id} />
      <WeightsSection animalId={animal.id} />
      {dueno && <ExpensesSection animalId={animal.id} />}
      {female && <ReproductionSection animalId={animal.id} />}
      <ExcelButton animalId={animal.id} animalName={animal.name} />
      {dueno && cuenta && (
        <ButtonLink href={`/historial?animal=${animal.id}`} variant="secundario" Icon={History}>
          Historial de cambios
        </ButtonLink>
      )}
      {dueno && <DeleteAnimal animal={animal} />}
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Ficha />
    </Suspense>
  );
}
