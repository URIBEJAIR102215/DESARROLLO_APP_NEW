import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { guardarCuenta } from "@/lib/auth/session";
import { GanaderiaDB } from "@/lib/db/dexie";
import { attachPhoto, deleteRecord, getPendingSummary, patchRecord, saveRecord } from "@/lib/db/repository";
import { NetworkError, runSync, type SyncBackend } from "@/lib/sync/sync-engine";

const ACCESO = { hacienda_id: "user-1", hacienda: "La Esperanza", rol: "dueno", nombre: null, activo: true } as const;

function fakeBackend(opts: { failNetworkOn?: string } = {}) {
  const rows = new Map<string, Record<string, unknown>>();
  const files = new Map<string, Blob>();
  const calls: string[] = [];
  const backend: SyncBackend = {
    getUserId: async () => "user-1",
    miAcceso: async () => ACCESO,
    haciendaEliminada: async () => false,
    miRegistro: async () => ({ superadmin: false, solicitud: null }),
    descargar: async () => [],
    upsert: async (table, row) => {
      if (opts.failNetworkOn === table) throw new NetworkError("Failed to fetch");
      calls.push(`upsert:${table}`);
      rows.set(`${table}/${row.id}`, row);
    },
    leer: async () => null, // esta nube no guarda filas para leer: se suben enteras
    actualizarSi: async () => null,
    remove: async (table, id) => {
      calls.push(`delete:${table}`);
      rows.delete(`${table}/${id}`);
    },
    uploadPhoto: async (path, blob) => {
      calls.push(`photo`);
      files.set(path, blob);
    },
    fotosSinUso: async () => [],
    borrarFotos: async () => {},
  };
  return { backend, rows, files, calls };
}

let db: GanaderiaDB;
beforeEach(async () => {
  db = new GanaderiaDB(`test-${crypto.randomUUID()}`);
  await db.open();
  guardarCuenta({ ...ACCESO, user_id: "user-1", email: null, verificado_at: "" });
});

const vaca = { name: "Luna", category: "vaca", origin: "inventario", status: "activo" } as const;

describe("cola de sincronización", () => {
  it("guardar crea la fila local y un pendiente; editar no duplica", async () => {
    const a = await saveRecord("animals", { ...vaca }, db);
    await patchRecord("animals", a.id, { notes: "mansa" }, db);
    expect(await db.animals.count()).toBe(1);
    expect((await getPendingSummary(db)).records).toBe(1);
  });

  it("sube en orden (animal antes que su vacuna) y vacía la cola", async () => {
    const a = await saveRecord("animals", { ...vaca }, db);
    await saveRecord(
      "health_records",
      { animal_id: a.id, category: "vacunacion", product_name: "Carbunco", event_date: "2026-12-13" },
      db,
    );
    const { backend, calls } = fakeBackend();
    const res = await runSync(backend, db);
    expect(res).toMatchObject({ state: "ok", uploaded: 2, failed: 0 });
    expect(calls).toEqual(["upsert:animals", "upsert:health_records"]);
    expect(await db.sync_queue.count()).toBe(0);
  });

  it("la foto sube primero y la fila llega con la ruta real, no con local:", async () => {
    const id = crypto.randomUUID();
    const photo = await attachPhoto(
      { table: "animals", record_id: id, field: "photo_url", thumbnail_field: "thumbnail_url", kind: "general",
        blob: new Blob(["x"], { type: "image/jpeg" }), thumbnail: new Blob(["t"], { type: "image/jpeg" }) },
      db,
    );
    await saveRecord("animals", { ...vaca, id, photo_url: photo.ref, thumbnail_url: photo.thumbnailRef }, db);
    const { backend, rows, files } = fakeBackend();
    await runSync(backend, db);
    const remote = rows.get(`animals/${id}`)!;
    expect(String(remote.photo_url)).toMatch(/^user-1\/animals\/.+\.jpg$/);
    expect(String(remote.thumbnail_url)).toMatch(/_thumb\.jpg$/);
    expect(files.size).toBe(2);
    expect(await db.sync_queue.count()).toBe(0);
  });

  it("sin red se detiene y conserva los pendientes", async () => {
    await saveRecord("animals", { ...vaca }, db);
    const { backend } = fakeBackend({ failNetworkOn: "animals" });
    const res = await runSync(backend, db);
    expect(res.state).toBe("sin_internet");
    expect(await db.sync_queue.count()).toBe(1);
  });

  it("borrar reemplaza el upsert pendiente por un delete", async () => {
    const a = await saveRecord("animals", { ...vaca }, db);
    await deleteRecord("animals", a.id, db);
    const items = await db.sync_queue.toArray();
    expect(items).toHaveLength(1);
    expect(items[0].op).toBe("delete");
  });

  it("sin backend configurado no rompe nada", async () => {
    await saveRecord("animals", { ...vaca }, db);
    expect((await runSync(null, db)).state).toBe("sin_configurar");
    expect(await db.sync_queue.count()).toBe(1);
  });
});
