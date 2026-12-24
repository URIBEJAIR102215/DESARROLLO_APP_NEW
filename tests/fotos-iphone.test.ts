import "fake-indexeddb/auto";
import Dexie from "dexie";
import { beforeEach, expect, it } from "vitest";
import { activarCuenta } from "@/lib/auth/access";
import { registerAnimal } from "@/lib/db/animals";
import { __setDB, getDB } from "@/lib/db/dexie";
import { runSync } from "@/lib/sync/sync-engine";
import { DUENO, Nube, usar } from "./fake-cloud";

beforeEach(async () => {
  __setDB(null);
  usar(null);
  for (const n of await Dexie.getDatabaseNames()) await Dexie.delete(n);
});

it("en iPhone, volver a guardar una foto daña los archivos ya leídos: la miniatura sube igual y a la primera", async () => {
  const nube = new Nube();
  const tel = nube.telefono(DUENO);
  await activarCuenta(DUENO, { vincular: false, backend: tel });
  const db = getDB();
  const photo = { blob: new Blob(["grande"], { type: "image/jpeg" }), thumbnail: new Blob(["mini"], { type: "image/jpeg" }), takenAt: null, originalSize: 1 };
  await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo });

  // Como Safari: los archivos que salieron de la base dejan de servir cuando su fila se vuelve a guardar
  const leidos: Blob[] = [];
  const danados = new WeakSet<Blob>();
  db.photos.hook("reading", (f) => (f && leidos.push(...[f.blob, f.thumbnail].filter((b) => b instanceof Blob)), f));
  db.photos.hook("updating", () => leidos.forEach((b) => danados.add(b)));

  const subidas: string[] = [];
  const backend = {
    ...tel,
    uploadPhoto: async (ruta: string, b: Blob) => {
      if (danados.has(b)) throw new Error("Load failed");
      subidas.push(`${b.type} ${await b.text()}`);
      await tel.uploadPhoto(ruta, b);
    },
  };
  expect(await runSync(backend, db)).toMatchObject({ state: "ok", failed: 0, waiting: 0 });
  expect(subidas).toEqual(["image/jpeg grande", "image/jpeg mini"]);
  expect(await db.sync_queue.count()).toBe(0);
  expect(nube.tabla("animals").size).toBe(1);
});
