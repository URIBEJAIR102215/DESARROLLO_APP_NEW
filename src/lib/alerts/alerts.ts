/**
 * Semáforo de alertas. Se calcula SOLO con lo que el usuario registró
 * (next_due_date de salud y estimated_birth_date de reproducción, que sale
 * de la fecha de monta que anotó el usuario). La app nunca inventa
 * intervalos de vacunas ni desparasitación.
 */
import { addToISODate, daysBetween } from "@/lib/dates/dates";
import { claveVacuna } from "@/lib/salud/vacunas";
import type { Animal, HealthCategory, HealthRecord, ISODate, ReproductiveEvent } from "@/lib/db/types";

export type AlertLevel = "rojo" | "amarillo" | "verde";

/** Días hacia adelante que cuentan como "próximo" (amarillo). */
export const SOON_DAYS = 7;

export const HEALTH_LABELS: Record<HealthCategory, string> = {
  desparasitacion: "Desparasitación",
  vacunacion: "Vacunación",
  vitaminas: "Vitaminas",
  tratamiento: "Tratamiento",
};

export function classifyDue(due: ISODate, today: ISODate): AlertLevel {
  const diff = daysBetween(today, due);
  if (diff <= 0) return "rojo";
  if (diff <= SOON_DAYS) return "amarillo";
  return "verde";
}

export interface FarmAlert {
  id: string;
  kind: "salud" | "parto";
  level: AlertLevel;
  date: ISODate;
  animal_id: string;
  animal_name: string;
  /** Para salud: categoría; para parto: "parto" */
  category: HealthCategory | "parto";
  label: string;
  /** Qué vacuna toca, para abrir Salud con ella ya escrita */
  product?: string;
  /** Registro que originó la alerta */
  source_id: string;
  /** Máxima prioridad: vaca por parir que hay que vigilar */
  priority?: boolean;
}

/**
 * Días antes del parto estimado desde los que la vaca pasa a máxima
 * prioridad (el parto real puede adelantarse unos 10 días).
 */
export const BIRTH_WATCH_DAYS = 15;

const LEVEL_ORDER: Record<AlertLevel, number> = { rojo: 0, amarillo: 1, verde: 2 };

/**
 * Arma la lista de alertas:
 * - Salud: por cada animal y categoría se toma SOLO el registro más reciente
 *   (si ya se aplicó la siguiente dosis, la alerta vieja deja de contar).
 *   Cada vacuna va por separado: poner la de rabia no cumple la de brucelosis.
 * - Parto: fecha estimada que el usuario anotó, mientras no exista un parto
 *   registrado después del servicio/confirmación.
 * Solo animales activos. Orden: rojo, amarillo, verde y luego por fecha.
 */
export function buildAlerts(
  animals: Animal[],
  health: HealthRecord[],
  repro: ReproductiveEvent[],
  today: ISODate,
): FarmAlert[] {
  const active = new Map(animals.filter((a) => a.status === "activo").map((a) => [a.id, a]));
  const alerts: FarmAlert[] = [];

  const latest = new Map<string, HealthRecord>();
  for (const h of health) {
    if (!active.has(h.animal_id)) continue;
    const key = `${h.animal_id}|${h.category}|${h.category === "vacunacion" ? claveVacuna(h.product_name) : ""}`;
    const prev = latest.get(key);
    if (!prev || h.event_date > prev.event_date || (h.event_date === prev.event_date && h.created_at > prev.created_at)) {
      latest.set(key, h);
    }
  }
  for (const h of latest.values()) {
    if (!h.next_due_date || h.completed_at) continue;
    const animal = active.get(h.animal_id)!;
    // Si lo que toca es otra cosa (la vitamina de la 2.ª dosis), la alerta habla de eso
    const next = h.next_category ?? h.category;
    alerts.push({
      id: `salud-${h.id}`,
      kind: "salud",
      level: classifyDue(h.next_due_date, today),
      date: h.next_due_date,
      animal_id: h.animal_id,
      animal_name: animal.name,
      category: next,
      label: h.next_category ? `${HEALTH_LABELS[next]} (2.ª dosis)` : next === "vacunacion" ? `${HEALTH_LABELS.vacunacion}: ${h.product_name}` : HEALTH_LABELS[next],
      product: next === "vacunacion" ? h.product_name : undefined,
      source_id: h.id,
    });
  }

  const byAnimal = new Map<string, ReproductiveEvent[]>();
  for (const r of repro) {
    if (!active.has(r.animal_id)) continue;
    byAnimal.set(r.animal_id, [...(byAnimal.get(r.animal_id) ?? []), r]);
  }
  for (const [animalId, events] of byAnimal) {
    const withBirth = events
      .filter((e) => e.estimated_birth_date)
      .sort((a, b) => b.event_date.localeCompare(a.event_date))[0];
    if (!withBirth) continue;
    const calved = events.some((e) => e.event_type === "parto" && e.event_date >= withBirth.event_date);
    if (calved) continue;
    const due = withBirth.estimated_birth_date!;
    // Desde 15 días antes del parto (o si ya pasó la fecha): máxima prioridad
    const watch = daysBetween(today, due) <= BIRTH_WATCH_DAYS;
    alerts.push({
      id: `parto-${withBirth.id}`,
      kind: "parto",
      level: watch ? "rojo" : classifyDue(due, today),
      date: due,
      animal_id: animalId,
      animal_name: active.get(animalId)!.name,
      category: "parto",
      label: watch ? "Por parir: vigílala" : "Parto estimado",
      source_id: withBirth.id,
      priority: watch,
    });
  }

  return alerts.sort(
    (a, b) =>
      Number(!!b.priority) - Number(!!a.priority) ||
      LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] ||
      a.date.localeCompare(b.date),
  );
}

/** Peor nivel de un animal (para filtrar por urgencia). null si no tiene alertas. */
export function worstLevelByAnimal(alerts: FarmAlert[]): Map<string, AlertLevel> {
  const map = new Map<string, AlertLevel>();
  for (const a of alerts) {
    const prev = map.get(a.animal_id);
    if (!prev || LEVEL_ORDER[a.level] < LEVEL_ORDER[prev]) map.set(a.animal_id, a.level);
  }
  return map;
}

export interface ActiveWithdrawal {
  record: HealthRecord;
  milkUntil: ISODate | null;
  meatUntil: ISODate | null;
}

/**
 * Tiempos de retiro vigentes: la leche/carne no se debe usar hasta
 * event_date + días de retiro (inclusive).
 */
export function activeWithdrawals(records: HealthRecord[], today: ISODate): ActiveWithdrawal[] {
  const out: ActiveWithdrawal[] = [];
  for (const r of records) {
    const milk = r.withdrawal_days_milk ? addToISODate(r.event_date, { days: r.withdrawal_days_milk }) : null;
    const meat = r.withdrawal_days_meat ? addToISODate(r.event_date, { days: r.withdrawal_days_meat }) : null;
    const milkUntil = milk && milk >= today ? milk : null;
    const meatUntil = meat && meat >= today ? meat : null;
    if (milkUntil || meatUntil) out.push({ record: r, milkUntil, meatUntil });
  }
  return out;
}
