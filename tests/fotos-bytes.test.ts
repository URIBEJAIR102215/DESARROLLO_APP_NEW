import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, expect, it } from "vitest";
import { activarCuenta } from "@/lib/auth/access";
import { BASE_LOCAL } from "@/lib/auth/session";
import { registerAnimal } from "@/lib/db/animals";
import { __setDB, GanaderiaDB, getDB } from "@/lib/db/dexie";
import { textoError } from "@/lib/db/error-guardar";
import { __fijarGuardaBlobs, prepararParaGuardar } from "@/lib/images/bytes";
import { aligerarFotos } from "@/lib/sync/limpieza";
import { runSync } from "@/lib/sync/sync-engine";
import { DUENO, Nube, usar } from "./fake-cloud";

beforeEach(async () => {
  __setDB(null);
  usar(null);
  for (const n of await Dexie.getDatabaseNames()) await Dexie.delete(n);
  __fijarGuardaBlobs(false); // como Safari en una pestaña privada
});
afterEach(() => __fijarGuardaBlobs(null));

/** Fila tal como quedó en la base, sin pasar por Dexie. */
const cruda = (nombre: string) =>
  new Promise<{ blob: unknown; thumbnail: unknown }>((ok, mal) => {
    const r = indexedDB.open(nombre);
    r.onerror = () => mal(r.error);
    r.onsuccess = () => {
      const g = r.result.transaction("photos").objectStore("photos").getAll();
      g.onsuccess = () => (r.result.close(), ok(g.result[0]));
    };
  });

it("la foto se guarda en bytes, sube bien, se vincula y se aligera sin volver a ser un archivo en la base", async () => {
  const photo = { blob: new Blob(["grande"], { type: "image/jpeg" }), thumbnail: new Blob(["mini"], { type: "image/jpeg" }), takenAt: null, originalSize: 1 };
  await prepararParaGuardar(photo.blob, photo.thumbnail);
  await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo });
  const [f] = await getDB().photos.toArray();
  expect([f.blob instanceof Blob, f.blob.type, await f.blob.text(), await f.thumbnail!.text()]).toEqual([true, "image/jpeg", "grande", "mini"]);
  expect((await cruda(BASE_LOCAL)).blob).not.toBeInstanceOf(Blob);

  const nube = new Nube();
  const subidas: string[] = [];
  const tel = nube.telefono(DUENO);
  const backend = { ...tel, uploadPhoto: async (r: string, b: Blob) => (subidas.push(await b.text()), tel.uploadPhoto(r, b)) };
  await activarCuenta(DUENO, { vincular: true, backend });
  const db = getDB();
  expect((await cruda(db.name)).blob).not.toBeInstanceOf(Blob);
  expect(await runSync(backend, db)).toMatchObject({ state: "ok", failed: 0 });
  expect(subidas).toEqual(["grande", "mini"]);

  await aligerarFotos(db, undefined, Date.now() + 30 * 24 * 60 * 60 * 1000);
  expect((await cruda(db.name)).blob).not.toBeInstanceOf(Blob);
  expect(await (await db.photos.toArray())[0].blob.text()).toBe("mini");
});

it("los errores del navegador salen en español y los de la app quedan igual", async () => {
  expect(textoError(new Error("Falta el nombre."))).toBe("Falta el nombre.");
  expect(textoError(new Dexie.UnknownError("Error preparing Blob/File data"))).toMatch(/pestaña privada/);
  expect(textoError(new Dexie.QuotaExceededError("QuotaExceededError"))).toMatch(/espacio/);
  expect(textoError(new DOMException("x", "UnknownError"))).toMatch(/no pudo guardar/);
  __setDB(new GanaderiaDB("x"));
});
