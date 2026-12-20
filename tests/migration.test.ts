import "fake-indexeddb/auto";
import Dexie from "dexie";
import { describe, expect, it } from "vitest";
import { GanaderiaDB } from "@/lib/db/dexie";
import { listMilk } from "@/lib/db/milk";

/** La base tal como la dejó la versión 3 de la app. */
async function baseV3(nombre: string) {
  const db = new Dexie(nombre);
  db.version(3).stores({
    animals: "id, name, category, status, mother_id, birth_date, created_at, [status+category]",
    weight_records: "id, animal_id, recorded_at, [animal_id+recorded_at]",
    health_records: "id, animal_id, category, event_date, next_due_date, group_application_id",
    expenses: "id, animal_id, health_record_id, expense_date",
    reproductive_events: "id, animal_id, event_type, event_date, estimated_birth_date",
    photos: "id, record_id",
    sync_queue: "++seq, status, [table+record_id], photo_id",
    visual_signatures: "ref",
    milk_records: "id, record_date",
  });
  const t = "2026-12-01T10:00:00.000Z";
  const cola = (table: string, record_id: string, op = "upsert", photo_id: string | null = null) => ({
    op, table, record_id, photo_id, status: "pending", attempts: 0, last_error: null, created_at: t, updated_at: t,
  });
  const leche = (id: string, record_date: string, liters: number, price_per_liter: number | null, mas = {}) => ({
    id, record_date, liters, price_per_liter, created_at: t, updated_at: t, ...mas,
  });
  await db.table("animals").add({ id: "a1", name: "Luna", category: "vaca", origin: "inventario", status: "activo", created_at: t, updated_at: t });
  await db.table("expenses").add({ id: "g1", animal_id: "a1", category: "otro", amount: 5, expense_date: "2026-12-01", created_at: t, updated_at: t });
  await db.table("milk_records").bulkAdd([
    leche("m1", "2026-12-01", 10, 0.45, { photo_url: "local:f1", thumbnail_url: "local:f1#thumb", notes: "tacho" }),
    leche("m2", "2026-12-02", 11, 0.45),
    leche("m3", "2026-12-03", 12, 0.5),
    leche("m4", "2026-12-04", 13, 0.45),
  ]);
  await db.table("photos").add({ id: "f1", kind: "general", blob: new Blob(["x"]), table: "milk_records", record_id: "m1", field: "photo_url", thumbnail_field: "thumbnail_url", created_at: t });
  await db.table("sync_queue").bulkAdd([cola("animals", "a1"), cola("milk_records", "m1", "photo", "f1"), cola("milk_records", "m1")]);
  db.close();
}

describe("base local: de la versión 3 a la 4", () => {
  it("conserva todo, separa el precio y deja la leche en cola con su foto", async () => {
    const nombre = `mig-${crypto.randomUUID()}`;
    await baseV3(nombre);
    const db = new GanaderiaDB(nombre);

    expect(await db.animals.get("a1")).toMatchObject({ name: "Luna" });
    expect(await db.expenses.count()).toBe(1);
    expect(await db.milk_records.count()).toBe(4); // la tabla vieja no se borra

    const dias = await listMilk(db);
    expect(dias.map((d) => [d.id, d.liters, d.price_per_liter])).toEqual([["m1", 10, 0.45], ["m2", 11, 0.45], ["m3", 12, 0.5], ["m4", 13, 0.45]]);
    expect(await db.registros_leche.get("m1")).toMatchObject({ foto_url: "local:f1", miniatura_url: "local:f1#thumb", notas: "tacho" });
    for (const r of await db.registros_leche.toArray()) expect(JSON.stringify(r)).not.toMatch(/prec|price/);
    expect((await db.precios_leche.orderBy("vigente_desde").toArray()).map((p) => [p.vigente_desde, p.precio_litro])).toEqual([
      ["2026-12-01", 0.45], ["2026-12-03", 0.5], ["2026-12-04", 0.45],
    ]);

    expect(await db.photos.get("f1")).toMatchObject({ table: "registros_leche", field: "foto_url", thumbnail_field: "miniatura_url" });
    const cola = (await db.sync_queue.orderBy("seq").toArray()).map((q) => `${q.op}:${q.table}`);
    expect(cola.slice(0, 3)).toEqual(["upsert:animals", "photo:registros_leche", "upsert:registros_leche"]);
    expect(cola.filter((c) => c === "upsert:registros_leche")).toHaveLength(4);
    expect(cola.filter((c) => c === "upsert:precios_leche")).toHaveLength(3);

    // Abrirla otra vez no repite nada
    db.close();
    const otra = new GanaderiaDB(nombre);
    expect(await otra.precios_leche.count()).toBe(3);
    expect(await otra.sync_queue.count()).toBe(cola.length);
  });
});
