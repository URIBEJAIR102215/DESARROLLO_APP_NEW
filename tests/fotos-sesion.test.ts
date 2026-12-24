import "fake-indexeddb/auto";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it } from "vitest";
import { getCuenta } from "@/lib/auth/session";
import { registerAnimal, updateAnimal } from "@/lib/db/animals";
import { eliminarAnimal } from "@/lib/db/borrar";
import { __setDB, GanaderiaDB } from "@/lib/db/dexie";
import { resolvePhotoBlob } from "@/lib/images/photo-url";
import { describir, type Cambio } from "@/lib/sync/historial";
import { aligerarFotos, DIAS_COMPLETA, limpiarFotos } from "@/lib/sync/limpieza";
import { createSupabaseBackend } from "@/lib/sync/supabase-backend";
import { runSync } from "@/lib/sync/sync-engine";
import { DUENO, EMPLEADO, Nube, usar } from "./fake-cloud";

const DIA = 24 * 60 * 60 * 1000;
const foto = (t: string) => ({ blob: new Blob([`${t}-grande`]), thumbnail: new Blob([`${t}-mini`]), takenAt: null, originalSize: 1 });
const texto = async (b: Blob | null) => (b ? await b.text() : null);

let nube: Nube;
let db: GanaderiaDB;
const sync = () => runSync(nube.telefono(DUENO), db);

beforeEach(() => {
  nube = new Nube();
  db = new GanaderiaDB(`f-${crypto.randomUUID()}`);
  __setDB(db);
  usar(DUENO);
});

const luna = () => registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo: foto("a") }, db);

describe("fotos que ya subieron", () => {
  it("a la semana queda solo la miniatura; antes no se toca", async () => {
    const a = await luna();
    await sync();
    const ruta = (await db.animals.get(a.id))!.photo_url!;
    await aligerarFotos(db);
    expect(await texto(await resolvePhotoBlob(ruta))).toBe("a-grande");
    await aligerarFotos(db, undefined, Date.now() + (DIAS_COMPLETA + 1) * DIA);
    expect((await db.photos.toArray())[0]).toMatchObject({ liviana: true, remote_path: ruta });
    expect(await texto(await resolvePhotoBlob(ruta))).toBe("a-mini"); // sin señal se ve esta
    expect(nube.fotos.has(ruta)).toBe(true);
  });

  it("una foto sin subir no se toca nunca", async () => {
    await luna();
    await aligerarFotos(db, undefined, Date.now() + 90 * DIA);
    const [f] = await db.photos.toArray();
    expect(f.liviana).toBeUndefined();
    expect(await texto(f.blob)).toBe("a-grande");
  });

  it("al cambiar la foto o borrar el animal, la vieja sale del teléfono y de la nube", async () => {
    const a = await luna();
    await sync();
    const vieja = (await db.animals.get(a.id))!.photo_url!;
    await updateAnimal((await db.animals.get(a.id))!, {}, foto("b"), db);
    await sync();
    await limpiarFotos(db, nube.telefono(DUENO), "dueno", undefined, Date.now() + 2 * DIA);
    const nueva = (await db.animals.get(a.id))!.photo_url!;
    expect(nueva).not.toBe(vieja);
    expect([nube.fotos.has(vieja), nube.fotos.has(nueva), await db.photos.count()]).toEqual([false, true, 1]);

    await eliminarAnimal(a.id, db);
    await sync();
    await limpiarFotos(db, nube.telefono(DUENO), "dueno", undefined, Date.now() + 4 * DIA);
    expect(nube.fotos.size).toBe(0);
  });

  it("se hace una vez al día, el empleado no borra de la nube y un fallo no daña la sincronización", async () => {
    await luna();
    await sync();
    await sync();
    expect(nube.llamadas.filter((l) => l === "fotos-sin-uso")).toHaveLength(1);

    const n = new Nube();
    usar(EMPLEADO);
    await runSync(n.telefono(EMPLEADO), new GanaderiaDB(`e-${crypto.randomUUID()}`));
    expect(n.llamadas).not.toContain("fotos-sin-uso");

    usar(DUENO);
    const roto = { ...n.telefono(DUENO), fotosSinUso: async () => Promise.reject(new Error("no existe la función")) };
    expect(await runSync(roto, new GanaderiaDB(`g-${crypto.randomUUID()}`))).toMatchObject({ state: "ok" });
  });
});

describe("sesión cerrada desde otro teléfono", () => {
  it("se bloquea sin perder lo pendiente y se abre al entrar otra vez", async () => {
    await luna();
    nube.cerradas.add(DUENO.user_id);
    expect(await sync()).toEqual({ state: "sin_sesion" });
    expect(getCuenta()).toMatchObject({ activo: true, sesion_cerrada: true });
    expect(await db.animals.count()).toBe(1);
    expect(nube.tabla("animals").size).toBe(0);

    nube.cerradas.clear();
    expect(await sync()).toMatchObject({ state: "ok" });
    expect(getCuenta()!.sesion_cerrada).toBeUndefined();
    expect(nube.tabla("animals").size).toBe(1);
  });

  it("si el superadmin borró la hacienda lo dice, y no borra nada del teléfono", async () => {
    await luna();
    nube.cerradas.add(DUENO.user_id); // su cuenta también se borró
    nube.eliminadas.add(DUENO.hacienda_id);
    expect(await sync()).toEqual({ state: "sin_acceso" });
    expect(getCuenta()).toMatchObject({ activo: false, eliminada: true });
    expect(getCuenta()!.sesion_cerrada).toBeUndefined();
    expect(await db.animals.count()).toBe(1);
    expect(nube.tabla("animals").size).toBe(0);
  });

  const conRespuesta = async (responder: () => Response | Promise<Response>) => {
    const sesion = {
      access_token: `${btoa('{"alg":"HS256"}')}.${btoa(JSON.stringify({ sub: DUENO.user_id, exp: 9999999999 }))}.x`,
      refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 9999999999, user: { id: DUENO.user_id },
    };
    const guardado = new Map([["s", JSON.stringify(sesion)]]);
    const cliente = createClient("https://x.supabase.co", "sb_publishable_x", {
      auth: {
        storageKey: "s", autoRefreshToken: false,
        storage: { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => void guardado.set(k, v), removeItem: (k) => void guardado.delete(k) },
      },
      global: { fetch: async () => responder() },
    });
    return createSupabaseBackend(cliente)!.getUserId();
  };
  const json = (cuerpo: unknown, status: number) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });

  it("Supabase: distingue sesión cerrada, sin señal y sesión buena", async () => {
    expect(await conRespuesta(() => json({ id: DUENO.user_id }, 200))).toBe(DUENO.user_id);
    expect(await conRespuesta(() => json({ code: 403, error_code: "session_not_found", msg: "Session not found" }, 403))).toBeNull();
    // Sin señal o con la nube caída NO se bloquea a nadie
    await expect(conRespuesta(() => Promise.reject(new TypeError("Failed to fetch")))).rejects.toThrow();
    await expect(conRespuesta(() => json({ msg: "caído" }, 503))).rejects.toThrow();
  });
});

describe("historial", () => {
  const c = (x: Partial<Cambio>): Cambio => ({ id: 1, tabla: "animals", nombre: "Luna", accion: "cambio", antes: null, despues: null, user_id: null, hecho_at: "", ...x });
  it("se entiende sin saber de tablas", () => {
    expect(describir(c({ antes: { name: "Luna", photo_url: "a" }, despues: { name: "Lunera", photo_url: "b" } }))).toEqual({
      titulo: "Animal: Luna",
      detalle: ["Nombre: Luna → Lunera", "Cambió: foto"],
    });
    expect(describir(c({ tabla: "expenses", antes: { amount: 15, notes: null }, despues: { amount: 1500, notes: "Balanceado" } })).detalle[1]).toBe("Notas: vacío → Balanceado");
    expect(describir(c({ tabla: "registros_leche", nombre: "2026-12-20", accion: "borro", antes: { litros: 3 } }))).toEqual({ titulo: "Leche: 20/12/2026", detalle: [] });
  });
});
