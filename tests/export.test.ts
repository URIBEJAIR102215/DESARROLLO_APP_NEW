import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { registerAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";
import { saveRecord } from "@/lib/db/repository";
import { buildSheets, excelFileName, loadExportData } from "@/lib/export/excel";
import { describeQueue, resetErrors } from "@/lib/sync/queue-view";

let db: GanaderiaDB;
const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
beforeEach(async () => {
  db = new GanaderiaDB(`x-${crypto.randomUUID()}`);
  await db.open();
});

describe("Excel", () => {
  it("arma una hoja por tabla, con el peso en kg y lb", async () => {
    const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    await registerAnimal(
      { mode: "nacimiento", name: "Lunita", category: "ternero", sex: "hembra", mother_id: luna.id, birth_date: "2026-12-01", photo },
      db,
    );
    await saveRecord(
      "weight_records",
      { animal_id: luna.id, weight_kg: 320, method: "bascula", recorded_at: "2026-12-10T12:00:00.000Z" },
      db,
    );
    await saveRecord("expenses", { animal_id: luna.id, category: "alimentacion", amount: 12.5, expense_date: "2026-12-11" }, db);

    const sheets = buildSheets(await loadExportData(db));
    expect(sheets.map((s) => s.name)).toEqual(["Inventario", "Pesos", "Nacimientos", "Gastos", "Sanidad", "Reproducción"]);
    const pesos = sheets[1].rows;
    expect(pesos[0]).toMatchObject({ Animal: "Luna", "Peso (kg)": 320, "Peso (lb)": 705.5, Método: "Báscula" });
    expect(sheets[2].rows).toEqual([expect.objectContaining({ Cría: "Lunita", Madre: "Luna" })]);
    expect(sheets[3].rows[0]).toMatchObject({ Animal: "Luna", "Monto (USD)": 12.5, Categoría: "Alimentación" });

    // Solo un animal: Inventario con 1 fila, pero Nacimientos trae a su cría
    const one = buildSheets(await loadExportData(db), luna.id);
    expect(one[0].rows).toHaveLength(1);
    expect(one[2].rows).toHaveLength(1);
  });

  it("nombre de archivo sin tildes ni espacios", () => {
    expect(excelFileName("2026-12-14", "Ñata Bonita")).toBe("mi-ganado-nata-bonita-2026-12-14.xlsx");
    expect(excelFileName("2026-12-14")).toBe("mi-ganado-2026-12-14.xlsx");
  });
});

describe("panel de sincronización", () => {
  it("describe la cola con el animal dueño y reintenta lo que falló", async () => {
    const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    await saveRecord("weight_records", { animal_id: luna.id, weight_kg: 300, method: "bascula", recorded_at: new Date().toISOString() }, db);
    const first = (await db.sync_queue.orderBy("seq").first())!;
    await db.sync_queue.update(first.seq!, { status: "error", attempts: 2, last_error: "permiso denegado" });

    const rows = await describeQueue(db);
    expect(rows.some((r) => r.kind === "foto" && r.animal === "Luna")).toBe(true);
    expect(rows.some((r) => r.what === "Peso" && r.animal === "Luna")).toBe(true);
    expect(rows.find((r) => r.seq === first.seq)).toMatchObject({ status: "error", attempts: 2, error: "permiso denegado" });

    await resetErrors(db);
    expect((await db.sync_queue.get(first.seq!))!.status).toBe("pending");
  });
});
