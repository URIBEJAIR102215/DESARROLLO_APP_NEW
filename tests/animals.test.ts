import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { changeStatus, registerAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";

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
