import "fake-indexeddb/auto";
import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activarCuenta, cerrarSesion, consultarEntrada, contarLocales, HayPendientesError, revisarPendientes } from "@/lib/auth/access";
import { BASE_LOCAL, getCuenta, getRol, nombreBase, rolDevHabilitado, setRolDev } from "@/lib/auth/session";
import { registerAnimal } from "@/lib/db/animals";
import { __setDB, getDB } from "@/lib/db/dexie";
import { listMilk, saveMilk } from "@/lib/db/milk";
import { runSync } from "@/lib/sync/sync-engine";
import { DUENO, EMPLEADO, Nube, usar } from "./fake-cloud";

const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
const salir = async () => {};
let nube: Nube;

async function borrarTodo() {
  usar(null);
  getDB().close();
  __setDB(null);
  for (const n of await Dexie.getDatabaseNames()) await Dexie.delete(n);
}
beforeEach(async () => {
  await borrarTodo();
  nube = new Nube();
  // Datos "Sin respaldo": una vaca, su cría y leche con precio
  const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo });
  await registerAnimal({ mode: "nacimiento", name: "Lunita", category: "ternero", mother_id: luna.id, birth_date: "2026-12-01", photo });
  await saveMilk({ record_date: "2026-12-10", liters: 10, price_per_liter: 0.45 });
});
afterEach(() => {
  vi.unstubAllEnvs();
  usar(null);
});

describe("primer inicio de sesión", () => {
  it("el dueño recibe la pregunta; nada cambia hasta que responde", async () => {
    const e = await consultarEntrada(nube.telefono(DUENO), DUENO.email);
    expect(e).toMatchObject({ estado: "listo", locales: 5 }); // 2 animales, 1 parto, leche y precio
    expect(getCuenta()).toBeNull();
    expect(await getDB().animals.count()).toBe(2);
  });

  it("si vincula: todo pasa a su hacienda, sube con fotos y el origen queda vacío", async () => {
    const b = nube.telefono(DUENO);
    await activarCuenta(DUENO, { vincular: true, backend: b });
    expect(getDB().name).toBe(nombreBase(DUENO));
    expect(await getDB().animals.count()).toBe(2);
    expect(await contarLocales()).toBe(0);
    expect(await runSync(b)).toMatchObject({ state: "ok", failed: 0, waiting: 0 });
    expect(nube.tabla("animals").size).toBe(2);
    expect(nube.tabla("precios_leche").size).toBe(1);
    expect(nube.fotos.size).toBe(4);
    expect(nube.llamadas.filter((l) => l.startsWith("subir"))[0]).toBe("subir:animals");
  });

  it("vincular no duplica un día de leche que ya estaba en la nube", async () => {
    nube.poner("registros_leche", { id: "r-nube", fecha: "2026-12-10", litros: 99, updated_at: "2030-01-01T00:00:00Z" });
    const b = nube.telefono(DUENO);
    await activarCuenta(DUENO, { vincular: true, backend: b });
    expect((await listMilk()).map((d) => [d.id, d.liters])).toEqual([["r-nube", 99]]);
    expect(await runSync(b)).toMatchObject({ state: "ok", failed: 0 });
  });

  it("si no vincula: quedan aparte, intactos y sin subir", async () => {
    const b = nube.telefono(DUENO);
    await activarCuenta(DUENO, { vincular: false, backend: b });
    expect(await getDB().animals.count()).toBe(0);
    await runSync(b);
    expect(nube.tabla("animals").size).toBe(0);
    expect(await contarLocales()).toBe(5);
  });

  it("si se corta la red al vincular, los datos siguen donde estaban", async () => {
    await expect(activarCuenta(DUENO, { vincular: true, backend: nube.telefono(DUENO, () => true) })).rejects.toThrow();
    expect(getCuenta()).toBeNull();
    expect(await contarLocales()).toBe(5);
  });

  it("a un empleado nunca se le vinculan", async () => {
    const b = nube.telefono(EMPLEADO);
    await expect(activarCuenta(EMPLEADO, { vincular: true, backend: b })).rejects.toThrow(/dueño/);
    expect(getCuenta()).toBeNull();
    await activarCuenta(EMPLEADO, { vincular: false, backend: b });
    await runSync(b);
    expect(nube.tabla("animals").size).toBe(0);
    expect(await getDB().precios_leche.count()).toBe(0);
    expect(await contarLocales()).toBe(5);
  });

  it("sin hacienda o desactivado no entra", async () => {
    nube.accesos.set(EMPLEADO.user_id, null);
    expect(await consultarEntrada(nube.telefono(EMPLEADO), null)).toEqual({ estado: "sin_hacienda", solicitud: null });
    nube.accesos.set(EMPLEADO.user_id, { ...EMPLEADO, activo: false });
    expect(await consultarEntrada(nube.telefono(EMPLEADO), null)).toEqual({ estado: "desactivado" });
  });

  it("reconoce al superadmin y no le guarda ninguna cuenta ni datos", async () => {
    nube.accesos.set(DUENO.user_id, null);
    nube.registros.set(DUENO.user_id, { superadmin: true, solicitud: null });
    expect(await consultarEntrada(nube.telefono(DUENO), "admin@x.test")).toEqual({
      estado: "superadmin",
      admin: { user_id: DUENO.user_id, email: "admin@x.test" },
    });
    expect(getCuenta()).toBeNull();
  });

  it("hacienda suspendida: no entra; si ya estaba dentro se bloquea sin perder nada y vuelve al reactivarla", async () => {
    const b = nube.telefono(DUENO);
    await activarCuenta(DUENO, { vincular: false, backend: b });
    await saveMilk({ record_date: "2026-12-11", liters: 8, price_per_liter: 0.5 });
    nube.accesos.set(DUENO.user_id, { ...DUENO, activo: false, suspendida: true });
    expect(await runSync(b)).toEqual({ state: "sin_acceso" });
    expect(getCuenta()).toMatchObject({ activo: false, suspendida: true });
    expect(await revisarPendientes()).toMatchObject({ total: 2 });
    expect(nube.tabla("registros_leche").size).toBe(0);
    expect(await consultarEntrada(b, DUENO.email)).toEqual({ estado: "suspendida", hacienda: "La Esperanza" });

    nube.accesos.set(DUENO.user_id, { ...DUENO, suspendida: false });
    expect(await runSync(b)).toMatchObject({ state: "ok", failed: 0 });
    expect(getCuenta()).toMatchObject({ activo: true, suspendida: false });
    expect(nube.tabla("registros_leche").size).toBe(1);
  });
});

describe("cerrar sesión y cambiar de cuenta", () => {
  it("avisa si hay cambios sin subir y solo los pierde si se confirma", async () => {
    await activarCuenta(DUENO, { vincular: false, backend: nube.telefono(DUENO) });
    await saveMilk({ record_date: "2026-12-11", liters: 8, price_per_liter: 0.5 });
    expect(await revisarPendientes()).toMatchObject({ total: 2, records: 2 });
    await expect(cerrarSesion({}, salir)).rejects.toBeInstanceOf(HayPendientesError);
    expect(getCuenta()?.user_id).toBe(DUENO.user_id);
    expect(await getDB().registros_leche.count()).toBe(1);

    await cerrarSesion({ perderPendientes: true }, salir);
    expect(getCuenta()).toBeNull();
    expect(await Dexie.getDatabaseNames()).not.toContain(nombreBase(DUENO));
  });

  it("después del dueño, el empleado no encuentra nada suyo en el teléfono", async () => {
    const b = nube.telefono(DUENO);
    await activarCuenta(DUENO, { vincular: true, backend: b });
    await runSync(b);
    await expect(consultarEntrada(nube.telefono(EMPLEADO), null)).rejects.toThrow(/cierra la sesión/);
    await expect(activarCuenta(EMPLEADO, { vincular: false, backend: b })).rejects.toThrow(/cierra la sesión/);
    await cerrarSesion({}, salir);

    expect(await Dexie.getDatabaseNames()).toEqual([BASE_LOCAL]);
    expect(await contarLocales()).toBe(0);
    await activarCuenta(EMPLEADO, { vincular: false, backend: nube.telefono(EMPLEADO) });
    expect(await getDB().precios_leche.count()).toBe(0);
    // Y se puede volver a sincronizar después de cerrar
    expect(await runSync(nube.telefono(EMPLEADO))).toMatchObject({ state: "ok" });
  });
});

describe("qué se abre al entrar", () => {
  it("con la nube conectada nadie pasa sin cuenta; sin nube la app abre en modo local", async () => {
    const acceso = async () => {
      vi.resetModules();
      return import("@/lib/auth/session");
    };
    expect((await acceso()).getAcceso()).toBe("abierto");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    const s = await acceso();
    expect(s.getAcceso()).toBe("entrar");
    s.guardarCuenta(EMPLEADO);
    expect(s.getAcceso()).toBe("abierto");
    s.guardarCuenta({ ...EMPLEADO, activo: false });
    expect(s.getAcceso()).toBe("desactivado");
    s.guardarCuenta({ ...EMPLEADO, activo: false, suspendida: true });
    expect(s.getAcceso()).toBe("suspendida");
    s.guardarCuenta(null);
    s.guardarSuperadmin({ user_id: "x", email: "admin@x.test" });
    expect(s.getAcceso()).toBe("superadmin");
    s.guardarSuperadmin(null);
    expect(s.getAcceso()).toBe("entrar");
  });
});

describe("selector de rol", () => {
  it("solo funciona en desarrollo y no toca los datos", async () => {
    setRolDev("empleado"); // en pruebas y en producción no hace nada
    expect(rolDevHabilitado()).toBe(false);
    expect(getRol()).toBe("dueno");

    vi.stubEnv("NODE_ENV", "development");
    setRolDev("empleado");
    expect(getRol()).toBe("empleado");
    expect((await listMilk())[0].price_per_liter).toBeNull();
    expect(await getDB().precios_leche.count()).toBe(1);

    vi.stubEnv("NODE_ENV", "production"); // aunque quede guardado, no vale
    expect(getRol()).toBe("dueno");
  });
});
