import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { GanaderiaDB } from "@/lib/db/dexie";
import { guardarPrecioLeche, lastMilkPrice, listMilk, milkTotal, saveMilk, validateMilk } from "@/lib/db/milk";
import { registerAnimal } from "@/lib/db/animals";
import { parseDecimal } from "@/lib/units/numero";
import { estimateBirth, registerMating, validateMating } from "@/lib/db/repro";
import { buildMilkSheets, monthLabel } from "@/lib/export/milk-excel";

let db: GanaderiaDB;
const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
beforeEach(async () => {
  db = new GanaderiaDB(`m-${crypto.randomUUID()}`);
  await db.open();
});

describe("leche diaria", () => {
  it("un registro por día: guardar el mismo día lo reemplaza y conserva la foto", async () => {
    const first = await saveMilk({ record_date: "2026-12-14", liters: 15, price_per_liter: 0.45, photo }, db);
    expect(first.photo_url).toMatch(/^local:/);
    const again = await saveMilk({ record_date: "2026-12-14", liters: 16, price_per_liter: 0.45 }, db);
    expect(again.id).toBe(first.id);
    expect(again.photo_url).toBe(first.photo_url);
    expect(await db.registros_leche.count()).toBe(1);
    expect(milkTotal(again)).toBe(7.2);
    // Queda en la cola para subir a la nube
    expect(await db.sync_queue.where("table").equals("registros_leche").count()).toBeGreaterThan(0);
  });

  it("el precio se precarga con el último usado", async () => {
    expect(await lastMilkPrice(db)).toBeNull();
    await saveMilk({ record_date: "2026-12-01", liters: 10, price_per_liter: 0.42 }, db);
    await saveMilk({ record_date: "2026-12-08", liters: 10, price_per_liter: 0.45 }, db);
    await saveMilk({ record_date: "2026-12-09", liters: 10, price_per_liter: null }, db);
    expect(await lastMilkPrice(db)).toBe(0.45);
  });

  it("corregir el precio de un día pasado no cambia el dinero de los demás", async () => {
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"]) await saveMilk({ record_date: d, liters: 10, price_per_liter: 0.45 }, db);
    expect(await db.precios_leche.count()).toBe(1);
    await saveMilk({ record_date: "2026-12-02", liters: 10, price_per_liter: 0.5 }, db);
    expect((await listMilk(db)).map((d) => d.price_per_liter)).toEqual([0.45, 0.5, 0.45]);
    await saveMilk({ record_date: "2026-12-02", liters: 10, price_per_liter: 0.6 }, db);
    expect((await listMilk(db)).map((d) => d.price_per_liter)).toEqual([0.45, 0.6, 0.45]);
    // Un día nuevo, anterior a todos, no cambia el resto
    await saveMilk({ record_date: "2026-11-30", liters: 10, price_per_liter: 0.3 }, db);
    expect((await listMilk(db)).map((d) => d.price_per_liter)).toEqual([0.3, 0.45, 0.6, 0.45]);
  });

  it("el dueño pone el precio aparte: vale desde ese día hasta el siguiente cambio", async () => {
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"]) await saveMilk({ record_date: d, liters: 10 }, db);
    await guardarPrecioLeche("2026-12-02", 0.45, db);
    expect((await listMilk(db)).map((d) => d.price_per_liter)).toEqual([null, 0.45, 0.45]);
    await guardarPrecioLeche("2026-12-03", 0.5, db);
    await guardarPrecioLeche("2026-12-01", 0.4, db);
    await guardarPrecioLeche("2026-12-02", 0.46, db); // corrige el mismo día, no crea otro
    expect((await listMilk(db)).map((d) => d.price_per_liter)).toEqual([0.4, 0.46, 0.5]);
    expect(await db.precios_leche.count()).toBe(3);
    await expect(guardarPrecioLeche("2026-12-01", NaN, db)).rejects.toThrow(/precio/);
    await expect(guardarPrecioLeche("2999-01-01", 1, db)).rejects.toThrow(/futuro/);
  });

  it("validaciones", () => {
    expect(parseDecimal("15,5")).toBe(15.5);
    expect(parseDecimal(" ")).toBeNull();
    expect(validateMilk({ record_date: "2026-12-14", liters: 0 }, "2026-12-14")).toMatch(/litros/);
    expect(validateMilk({ record_date: "2026-12-15", liters: 5 }, "2026-12-14")).toMatch(/futuro/);
    expect(validateMilk({ record_date: "2026-12-14", liters: 5, price_per_liter: -1 }, "2026-12-14")).toMatch(/precio/);
    expect(validateMilk({ record_date: "2026-12-14", liters: 5 }, "2026-12-14")).toBeNull();
  });

  it("Excel: una hoja por mes, una fila por día y el total del mes", () => {
    const row = (id: string, record_date: string, liters: number, price_per_liter: number | null) => ({
      id, record_date, liters, price_per_liter,
    });
    const sheets = buildMilkSheets([
      row("3", "2027-01-02", 12, 0.5),
      row("1", "2026-12-14", 15, 0.45),
      row("2", "2026-12-15", 10, 0.45),
    ]);
    expect(sheets.map((s) => s.name)).toEqual(["Diciembre 2026", "Enero 2027"]);
    expect(sheets[0].rows[0]).toMatchObject({ Fecha: "14/12/2026", Día: "lunes", Litros: 15, "Total (USD)": 6.75 });
    expect(sheets[0].rows.at(-1)).toMatchObject({ Fecha: "TOTAL DEL MES", Litros: 25, "Total (USD)": 11.25, "Precio por litro (USD)": 0.45 });
    expect(monthLabel("2027-09")).toBe("Septiembre 2027");
  });
});

describe("preñez", () => {
  it("el parto se calcula a 283 días de la monta", () => {
    expect(estimateBirth("2026-12-14")).toBe("2027-09-23");
  });

  it("toro y fecha de monta son obligatorios", async () => {
    const base = { animalIds: ["x"], bull: "Tornado", mating_date: "2026-12-01" };
    expect(validateMating({ ...base, bull: " " }, "2026-12-14")).toMatch(/toro/);
    expect(validateMating({ ...base, mating_date: "" }, "2026-12-14")).toMatch(/fecha/);
    expect(validateMating({ ...base, mating_date: "2026-12-20" }, "2026-12-14")).toMatch(/futura/);

    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    const [r] = await registerMating({ animalIds: [a.id], bull: "Tornado", mating_date: "2026-12-01" }, db);
    expect(r).toMatchObject({ event_type: "servicio_inseminacion", bull_name_or_id: "Tornado", estimated_birth_date: "2027-09-10" });
  });
});
