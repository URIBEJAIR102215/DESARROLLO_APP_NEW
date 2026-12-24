/**
 * Preñez: el usuario anota el toro (o la pajilla, si fue inseminación) y el día en que la vaca fue cubierta;
 * la fecha probable de parto se calcula sola con la gestación promedio de
 * la vaca (283 días). Es un promedio: el parto puede adelantarse o atrasarse
 * unos 10 días, y la preñez la confirma el veterinario.
 */
import { addToISODate, todayISO } from "@/lib/dates/dates";
import { getDB, type GanaderiaDB } from "./dexie";
import { saveRecord } from "./repository";
import type { ISODate, MetodoServicio, ReproductiveEvent } from "./types";

/** Gestación promedio de la vaca, en días. */
export const GESTATION_DAYS = 283;
/** Cuánto puede variar el parto alrededor de la fecha estimada. */
export const BIRTH_SPREAD_DAYS = 10;

export const estimateBirth = (matingDate: ISODate): ISODate => addToISODate(matingDate, { days: GESTATION_DAYS });

export interface MatingInput {
  animalIds: string[];
  /** Monta natural (por defecto) o inseminación artificial */
  metodo?: MetodoServicio;
  /** Nombre del toro, o código/nombre de la pajilla si es inseminación */
  bull: string;
  mating_date: ISODate;
  notes?: string | null;
}

export function validateMating(input: MatingInput, today: ISODate = todayISO()): string | null {
  const ia = input.metodo === "inseminacion";
  if (input.animalIds.length === 0) return "Elige la vaca.";
  if (!input.bull.trim()) return ia ? "Escribe el código o nombre de la pajilla." : "Escribe el nombre del toro.";
  if (!input.mating_date) return ia ? "Elige la fecha de la inseminación." : "Elige la fecha en que la vaca fue cubierta.";
  if (input.mating_date > today) return "La fecha de la monta no puede ser futura.";
  return null;
}

/** Guarda la monta de cada vaca elegida, con su parto estimado. */
export async function registerMating(input: MatingInput, db: GanaderiaDB = getDB()): Promise<ReproductiveEvent[]> {
  const error = validateMating(input);
  if (error) throw new Error(error);
  const out: ReproductiveEvent[] = [];
  // Todo o nada: si falla una vaca, no queda el grupo a medias
  await db.transaction("rw", db.reproductive_events, db.sync_queue, async () => {
    for (const animalId of input.animalIds) {
      out.push(
        await saveRecord(
          "reproductive_events",
          {
            animal_id: animalId,
            event_type: "servicio_inseminacion",
            bull_name_or_id: input.bull.trim(),
            metodo_servicio: input.metodo ?? "monta_natural",
            event_date: input.mating_date,
            estimated_birth_date: estimateBirth(input.mating_date),
            calf_id: null,
            notes: input.notes?.trim() || null,
          },
          db,
        ),
      );
    }
  });
  return out;
}
