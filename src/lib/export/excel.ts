/**
 * Exportación a Excel: una hoja por tabla.
 * buildSheets() arma las filas (función pura, se prueba en Vitest) y
 * downloadExcel() genera el .xlsx en el mismo teléfono, sin internet.
 * Los pesos van en kg y lb, como en el resto de la app.
 */
import { HEALTH_LABELS } from "@/lib/alerts/alerts";
import { CATEGORY_LABEL, ORIGEN_LABEL, STATUS_LABEL } from "@/lib/db/animals";
import { toLocalISODate } from "@/lib/dates/dates";
import { getDB, type GanaderiaDB } from "@/lib/db/dexie";
import { methodLabel } from "@/lib/db/weights";
import type {
  Animal,
  Expense,
  ExpenseCategory,
  HealthRecord,
  ReproEventType,
  ReproductiveEvent,
  WeightRecord,
} from "@/lib/db/types";
import { kgToLb } from "@/lib/units/weight";

export interface ExportData {
  animals: Animal[];
  weights: WeightRecord[];
  health: HealthRecord[];
  expenses: Expense[];
  repro: ReproductiveEvent[];
}

type Row = Record<string, string | number | null>;
export interface Sheet {
  name: string;
  rows: Row[];
}

const EXPENSE_LABEL: Record<ExpenseCategory, string> = { salud: "Salud", alimentacion: "Alimentación", otro: "Otro" };
const REPRO_LABEL: Record<ReproEventType, string> = {
  celo: "Celo",
  servicio_inseminacion: "Servicio / inseminación",
  confirmacion_gestacion: "Preñez confirmada",
  parto: "Parto",
};


const v = <T>(x: T | null | undefined) => (x === undefined || x === "" ? null : x);
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
/** "2026-12-14T01:20:00Z" → "2026-12-13", el día en el teléfono y no en Londres (Excel la ordena bien como texto). */
const day = (iso: string | null | undefined) => (iso ? toLocalISODate(new Date(iso)) : null);

/** Arma las 6 hojas (sin Gastos para un empleado). Si viene animalId, solo con lo de ese animal (y sus crías en Nacimientos). */
export function buildSheets(data: ExportData, animalId?: string, conGastos = true): Sheet[] {
  const byId = new Map(data.animals.map((a) => [a.id, a]));
  const name = (id: string | null | undefined) => (id ? (byId.get(id)?.name ?? "(borrado)") : null);
  const mine = <T extends { animal_id?: string | null }>(rows: T[]) =>
    animalId ? rows.filter((r) => r.animal_id === animalId) : rows;

  const animals = animalId ? data.animals.filter((a) => a.id === animalId) : data.animals;
  const births = data.animals.filter(
    (a) => a.origin === "nacimiento" && (!animalId || a.id === animalId || a.mother_id === animalId),
  );

  const byName = (a: { Animal?: unknown }, b: { Animal?: unknown }) =>
    String(a.Animal ?? "").localeCompare(String(b.Animal ?? ""), "es");

  const sheets: Sheet[] = [
    {
      name: "Inventario",
      rows: [...animals]
        .sort((a, b) => a.name.localeCompare(b.name, "es"))
        .map((a) => ({
          Nombre: a.name,
          Categoría: CATEGORY_LABEL[a.category],
          Sexo: v(a.sex),
          Origen: ORIGEN_LABEL[a.origin],
          "Fecha de nacimiento": v(a.birth_date),
          "Fecha aproximada": a.nacimiento_aprox ? "Sí" : null,
          Madre: name(a.mother_id),
          Estado: STATUS_LABEL[a.status],
          "Fecha de baja": v(a.status_date),
          Notas: v(a.notes),
          "Registrado el": day(a.created_at),
        })),
    },
    {
      name: "Pesos",
      rows: mine(data.weights)
        .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
        .map((w) => ({
          Animal: name(w.animal_id),
          Fecha: day(w.recorded_at),
          "Peso (kg)": round(w.weight_kg),
          "Peso (lb)": round(kgToLb(w.weight_kg)),
          Método: methodLabel(w),
          "Margen ± (kg)": w.error_margin_kg != null ? round(w.error_margin_kg) : null,
          "Margen ± (lb)": w.error_margin_kg != null ? round(kgToLb(w.error_margin_kg)) : null,
          "Perímetro torácico (cm)": v(w.chest_girth_cm),
          "Largo del cuerpo (cm)": v(w.body_length_cm),
          Fórmula: v(w.formula),
          Notas: v(w.notes),
        }))
        .sort(byName),
    },
    {
      name: "Nacimientos",
      rows: births
        .sort((a, b) => (a.birth_date ?? "").localeCompare(b.birth_date ?? ""))
        .map((a) => ({
          Cría: a.name,
          "Fecha de nacimiento": v(a.birth_date),
          Madre: name(a.mother_id),
          Sexo: v(a.sex),
          Estado: STATUS_LABEL[a.status],
        })),
    },
    {
      name: "Gastos",
      rows: mine(data.expenses)
        .sort((a, b) => a.expense_date.localeCompare(b.expense_date))
        .map((e) => ({
          Fecha: e.expense_date,
          Animal: name(e.animal_id) ?? "General",
          Categoría: EXPENSE_LABEL[e.category],
          "Monto (USD)": e.amount,
          Notas: v(e.notes),
        })),
    },
    {
      name: "Sanidad",
      rows: mine(data.health)
        .sort((a, b) => a.event_date.localeCompare(b.event_date))
        .map((h) => ({
          Animal: name(h.animal_id),
          Categoría: HEALTH_LABELS[h.category],
          Producto: h.product_name,
          "ml aplicados": h.dosis_ml ?? null,
          Lote: v(h.batch_lot),
          Responsable: v(h.responsible),
          "Fecha de aplicación": h.event_date,
          "Próximo control": v(h.next_due_date),
          "Qué toca": h.next_due_date ? HEALTH_LABELS[h.next_category ?? h.category] : null,
          "En grupo": h.group_application_id ? "Sí" : "No",
          "Control cerrado": h.completed_at ? day(h.completed_at) : null,
          Notas: v(h.notes),
        })),
    },
    {
      name: "Reproducción",
      rows: mine(data.repro)
        .sort((a, b) => a.event_date.localeCompare(b.event_date))
        .map((r) => ({
          Animal: name(r.animal_id),
          Evento: REPRO_LABEL[r.event_type],
          Fecha: r.event_date,
          Método: r.event_type === "servicio_inseminacion" ? (r.metodo_servicio === "inseminacion" ? "Inseminación artificial" : "Monta natural") : null,
          "Toro o pajilla": v(r.bull_name_or_id),
          "Parto estimado": v(r.estimated_birth_date),
          Cría: name(r.calf_id),
          Notas: v(r.notes),
        })),
    },
  ];
  return conGastos ? sheets : sheets.filter((s) => s.name !== "Gastos");
}

export async function loadExportData(db: GanaderiaDB = getDB()): Promise<ExportData> {
  const [animals, weights, health, expenses, repro] = await Promise.all([
    db.animals.toArray(),
    db.weight_records.toArray(),
    db.health_records.toArray(),
    db.expenses.toArray(),
    db.reproductive_events.toArray(),
  ]);
  return { animals, weights, health, expenses, repro };
}

/** Nombre de archivo sin tildes ni espacios raros: "mi-ganado-luna-2026-12-14.xlsx". */
export function excelFileName(today: string, animalName?: string) {
  const slug = (animalName ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `mi-ganado-${slug ? `${slug}-` : ""}${today}.xlsx`;
}

/** Genera y descarga el Excel. xlsx se carga solo cuando se toca el botón. */
export async function downloadExcel(sheets: Sheet[], fileName: string) {
  const XLSX = await import("xlsx");
  const book = XLSX.utils.book_new();
  for (const s of sheets) {
    // Hoja vacía: deja al menos los encabezados para que se entienda
    const ws = s.rows.length ? XLSX.utils.json_to_sheet(s.rows) : XLSX.utils.aoa_to_sheet([["Sin registros todavía"]]);
    const cols = s.rows.length ? Object.keys(s.rows[0]) : ["x"];
    ws["!cols"] = cols.map((c) => ({
      wch: Math.min(40, Math.max(c.length, ...s.rows.map((r) => String(r[c] ?? "").length)) + 2),
    }));
    XLSX.utils.book_append_sheet(book, ws, s.name);
  }
  XLSX.writeFile(book, fileName, { compression: true });
}
