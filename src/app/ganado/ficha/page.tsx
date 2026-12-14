"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Baby, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { AnimalPhoto } from "@/components/animal-photo";
import { AppShell } from "@/components/app-shell";
import { ExcelButton } from "@/components/export/excel-button";
import { EditAnimal } from "@/components/ficha/edit";
import { ExpensesSection } from "@/components/ficha/expenses";
import { HealthSection } from "@/components/ficha/health";
import { ReproductionSection } from "@/components/ficha/reproduction";
import { Empty, Section } from "@/components/ficha/section";
import { StatusBlock } from "@/components/ficha/status";
import { WeightsSection } from "@/components/ficha/weights";
import { ButtonLink } from "@/components/ui/button";
import { CATEGORY_LABEL } from "@/lib/db/animals";
import { getDB } from "@/lib/db/dexie";
import type { Animal } from "@/lib/db/types";
import { formatAge, formatDateEC } from "@/lib/dates/dates";

function MiniAnimal({ animal, caption }: { animal: Animal; caption?: string }) {
  return (
    <Link href={`/ganado/ficha?id=${animal.id}`} className="flex items-center gap-3 rounded-xl bg-cal p-2 active:scale-[0.98]">
      <AnimalPhoto animal={animal} className="size-14 shrink-0 rounded-lg" />
      <div className="min-w-0">
        <p className="truncate text-lg font-bold">{animal.name}</p>
        <p className="text-base text-tinta/75">{caption ?? formatAge(animal.birth_date)}</p>
      </div>
    </Link>
  );
}

function Ficha() {
  const id = useSearchParams().get("id") ?? "";
  const animal = useLiveQuery(async () => (await getDB().animals.get(id)) ?? null, [id], undefined);
  const mother = useLiveQuery(
    async () => (animal?.mother_id ? ((await getDB().animals.get(animal.mother_id)) ?? null) : null),
    [animal?.mother_id],
    null,
  );
  const children = useLiveQuery(() => getDB().animals.where("mother_id").equals(id).sortBy("birth_date"), [id], []);

  const back = (
    <Link href="/ganado" aria-label="Volver a Ganado" className="grid size-12 shrink-0 place-items-center rounded-full bg-white">
      <ArrowLeft aria-hidden className="size-7" strokeWidth={2.5} />
    </Link>
  );

  if (animal === undefined) return <AppShell title="Ficha" action={back}>{null}</AppShell>;
  if (animal === null) {
    return (
      <AppShell title="Ficha" action={back}>
        <p className="rounded-2xl bg-white p-4 text-lg">Este animal no existe en este teléfono.</p>
      </AppShell>
    );
  }

  const female = animal.category === "vaca" || animal.sex === "hembra";

  return (
    <AppShell title={animal.name} action={back}>
      <div className="overflow-hidden rounded-3xl border-2 border-pasto-900 bg-white">
        <AnimalPhoto animal={animal} large className={`aspect-[4/3] w-full ${animal.status !== "activo" ? "grayscale" : ""}`} />
        <div className="flex items-start justify-between gap-2 p-4">
          <div>
            <p className="text-3xl font-bold">{animal.name}</p>
            <p className="text-lg">
              {CATEGORY_LABEL[animal.category]}
              {animal.sex && animal.category === "ternero" ? ` ${animal.sex}` : ""}, {formatAge(animal.birth_date)}
            </p>
            {animal.birth_date && <p className="text-base text-tinta/75">Nació el {formatDateEC(animal.birth_date)}</p>}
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
            <p className="text-lg font-bold">Crías ({children.length})</p>
            {children.map((c) => (
              <MiniAnimal key={c.id} animal={c} />
            ))}
          </div>
        )}
        {female && animal.status === "activo" && (
          <ButtonLink href={`/ganado/nuevo?modo=nacimiento&madre=${animal.id}`} variant="suave" Icon={Baby}>
            Registrar cría
          </ButtonLink>
        )}
      </Section>

      <HealthSection animalId={animal.id} />
      <WeightsSection animalId={animal.id} />
      <ExpensesSection animalId={animal.id} />
      {female && <ReproductionSection animalId={animal.id} />}
      <ExcelButton animalId={animal.id} animalName={animal.name} />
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
