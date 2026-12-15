import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { buildAlerts } from "@/lib/alerts/alerts";
import { registerAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";
import { NEXT_DUE_PRESETS, registerDeworm, registerHealth, validateDeworm, validateHealth } from "@/lib/db/health";
import { addToISODate } from "@/lib/dates/dates";

let db: GanaderiaDB;
const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
beforeEach(async () => {
  db = new GanaderiaDB(`h-${crypto.randomUUID()}`);
  await db.open();
});

describe("salud y cuidados", () => {
  it("aplicación en grupo: una fila por animal con el mismo grupo, gasto ligado y alerta verde a 30 días", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    const b = await registerAnimal({ mode: "inventario", name: "Canela", category: "vaca", photo }, db);
    const today = "2026-12-13";
    const rows = await registerHealth(
      {
        animalIds: [a.id, b.id],
        category: "desparasitacion",
        product_name: "Ivermectina 1%",
        event_date: today,
        next_due_date: addToISODate(today, { days: 30 }),
        cost_per_animal: 2.5,
        withdrawal_days_milk: 0,
        photo,
      },
      db,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].group_application_id).toBeTruthy();
    expect(rows[0].group_application_id).toBe(rows[1].group_application_id);
    expect(rows[0].photo_url).toMatch(/^local:/);
    expect(rows[0].photo_url).not.toBe(rows[1].photo_url);

    const expenses = await db.expenses.toArray();
    expect(expenses).toHaveLength(2);
    const forFirst = expenses.find((e) => e.health_record_id === rows[0].id);
    expect(forFirst).toMatchObject({ category: "salud", amount: 2.5, animal_id: a.id });

    const alerts = buildAlerts(await db.animals.toArray(), await db.health_records.toArray(), [], today);
    expect(alerts.map((x) => x.level)).toEqual(["verde", "verde"]);
  });

  it("registrar el control cierra el pendiente anterior y la alerta roja desaparece", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    await registerHealth({ animalIds: [a.id], category: "vacunacion", product_name: "Carbunco", event_date: "2026-06-13", next_due_date: "2026-12-13" }, db);
    let alerts = buildAlerts(await db.animals.toArray(), await db.health_records.toArray(), [], "2026-12-13");
    expect(alerts[0].level).toBe("rojo");

    await registerHealth({ animalIds: [a.id], category: "vacunacion", product_name: "Carbunco", event_date: "2026-12-13", next_due_date: "2027-12-13" }, db);
    const old = (await db.health_records.toArray()).find((h) => h.event_date === "2026-06-13")!;
    expect(old.completed_at).toBeTruthy();
    alerts = buildAlerts(await db.animals.toArray(), await db.health_records.toArray(), [], "2026-12-13");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].level).toBe("verde");
    // una sola fila individual: sin grupo
    expect((await db.health_records.toArray()).every((h) => h.group_application_id === null)).toBe(true);
  });

  it("desparasitación y vitaminas juntas: 2 filas el mismo día, el control y el costo van en la desparasitación", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    await registerDeworm(
      { mode: "juntas", animalIds: [a.id], dewormer: "Ivermectina", vitamin: "AD3E", event_date: "2026-12-13", next_due_date: "2027-03-13", cost_per_animal: 3 },
      db,
    );
    const rows = await db.health_records.toArray();
    expect(rows.map((r) => [r.category, r.product_name, r.next_due_date]).sort()).toEqual([
      ["desparasitacion", "Ivermectina", "2027-03-13"],
      ["vitaminas", "AD3E", null],
    ]);
    expect(await db.expenses.count()).toBe(1);
  });

  it("en 2 dosis: la vitamina queda como alerta y al registrarla se cierra", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    await registerDeworm(
      { mode: "dosis", animalIds: [a.id], dewormer: "Albendazol", vitamin: "AD3E", event_date: "2026-12-13", second_dose_date: "2026-12-20" },
      db,
    );
    let alerts = buildAlerts(await db.animals.toArray(), await db.health_records.toArray(), [], "2026-12-20");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ label: "Vitaminas (2.ª dosis)", level: "rojo" });
    expect((await db.health_records.toArray())[0].notes).toMatch(/2\.ª dosis: vitamina AD3E/);

    await registerDeworm({ mode: "solo_vit", animalIds: [a.id], dewormer: "", vitamin: "AD3E", event_date: "2026-12-20" }, db);
    alerts = buildAlerts(await db.animals.toArray(), await db.health_records.toArray(), [], "2026-12-20");
    expect(alerts).toHaveLength(0);
  });

  it("validaciones de desparasitación y vitaminas", () => {
    const base = { animalIds: ["x"], dewormer: "Ivermectina", vitamin: "AD3E", event_date: "2026-12-13" };
    expect(validateDeworm({ ...base, mode: "juntas", vitamin: "" })).toMatch(/vitamina/);
    expect(validateDeworm({ ...base, mode: "solo_vit", dewormer: "" })).toBeNull();
    expect(validateDeworm({ ...base, mode: "dosis", second_dose_date: "2026-12-13" })).toMatch(/después/);
    expect(validateDeworm({ ...base, mode: "dosis", vitamin: "", second_dose_date: "2026-12-20" })).toBeNull();
  });

  it("botones rápidos del próximo control: 30 días, 3 meses, 9 meses y 1 año", () => {
    expect(NEXT_DUE_PRESETS.map((p) => p.label)).toEqual(["30 días", "3 meses", "9 meses", "1 año"]);
  });

  it("validaciones", () => {
    const base = { animalIds: ["x"], category: "vitaminas" as const, product_name: "AD3E", event_date: "2026-12-13" };
    expect(validateHealth({ ...base, animalIds: [] })).toMatch(/animal/);
    expect(validateHealth({ ...base, product_name: " " })).toMatch(/producto/);
    expect(validateHealth({ ...base, next_due_date: "2026-12-01" })).toMatch(/antes/);
    expect(validateHealth({ ...base, withdrawal_days_meat: 2.5 })).toMatch(/entero/);
    expect(validateHealth(base)).toBeNull();
  });
});
