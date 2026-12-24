import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { changeStatus, edadAnimal, registerAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";
import { EMPLEADO, usar } from "./fake-cloud";

let db: GanaderiaDB;
beforeEach(async () => {
  db = new GanaderiaDB(`t-${crypto.randomUUID()}`);
  await db.open();
});
const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };

describe("registro de ganado", () => {
  it("nacimiento con madre: crea la cría y el parto en la madre", async () => {
    const madre = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    const cria = await registerAnimal(
      { mode: "nacimiento", name: "Lunita", category: "ternero", sex: "hembra", birth_date: "2026-12-13", mother_id: madre.id, photo },
      db,
    );
    expect(cria.mother_id).toBe(madre.id);
    expect(cria.photo_url).toMatch(/^local:/);
    const partos = await db.reproductive_events.where("animal_id").equals(madre.id).toArray();
    expect(partos).toHaveLength(1);
    expect(partos[0]).toMatchObject({ event_type: "parto", calf_id: cria.id, event_date: "2026-12-13" });
  });

  it("compra: guarda la edad aproximada y el precio va a Gastos, no a la ficha", async () => {
    const a = await registerAnimal(
      { mode: "compra", name: "Mora", category: "vaca", sex: "hembra", birth_date: "2023-12-20", nacimiento_aprox: true, compra: { precio: 850.75, fecha: "2026-12-01" }, photo },
      db,
    );
    expect(a).toMatchObject({ origin: "compra", sex: "hembra", status: "activo", status_date: null, nacimiento_aprox: true });
    expect(JSON.stringify(a)).not.toContain("850.75"); // con decimales: "850" puede salir en el id o en la hora
    expect(edadAnimal(a)).toMatch(/^Aprox\. /);
    expect(await db.expenses.toArray()).toMatchObject([{ animal_id: a.id, amount: 850.75, category: "otro", expense_date: "2026-12-01" }]);
  });

  it("un empleado registra activos, sin precio ni bajas", async () => {
    usar(EMPLEADO);
    const base = { mode: "compra", name: "Mora", category: "vaca", photo } as const;
    await expect(registerAnimal({ ...base, compra: { precio: 1, fecha: "2026-12-01" } }, db)).rejects.toThrow(/dueño/);
    await expect(registerAnimal({ ...base, status: "vendido" }, db)).rejects.toThrow(/dueño/);
    expect(await db.animals.count()).toBe(0);
    expect((await registerAnimal(base, db)).status).toBe("activo");
    usar(null);
  });

  it("el dueño puede registrar uno que ya no está", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Vieja", category: "vaca", status: "fallecido", status_date: "2026-01-05", photo }, db);
    expect(a).toMatchObject({ status: "fallecido", status_date: "2026-01-05" });
  });

  it("exige nombre", async () => {
    await expect(registerAnimal({ mode: "inventario", name: "  ", category: "vaca", photo }, db)).rejects.toThrow();
  });

  it("la baja saca al animal del conteo de activos y se puede revertir", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Toro", category: "toro", photo }, db);
    await changeStatus(a.id, "vendido", "2026-12-13", "Vendido a Juan", db);
    expect(await db.animals.where("[status+category]").equals(["activo", "toro"]).count()).toBe(0);
    expect((await db.animals.get(a.id))?.notes).toBe("Vendido a Juan");
    await changeStatus(a.id, "activo", null, null, db);
    expect(await db.animals.where("[status+category]").equals(["activo", "toro"]).count()).toBe(1);
  });
});
