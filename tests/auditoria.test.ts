/** Fallas encontradas en la auditoría de diciembre de 2026: cada una con su prueba para que no vuelva. */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildAlerts } from "@/lib/alerts/alerts";
import { vincularLocales } from "@/lib/auth/access";
import { BASE_LOCAL, basesPorBorrar, getCuenta, nombreBase, setBasesPorBorrar } from "@/lib/auth/session";
import { changeStatus, registerAnimal, updateAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";
import { registerDeworm, registerHealth } from "@/lib/db/health";
import { saveMilk } from "@/lib/db/milk";
import { patchRecord } from "@/lib/db/repository";
import { buildSheets, loadExportData } from "@/lib/export/excel";
import { detenerSync, runSync } from "@/lib/sync/sync-engine";
import { parseDecimal } from "@/lib/units/numero";
import { DUENO, EMPLEADO, Nube, usar } from "./fake-cloud";

const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
let nube: Nube;
let dueno: GanaderiaDB;
let empleado: GanaderiaDB;
const syncDueno = () => (usar(DUENO), runSync(nube.telefono(DUENO), dueno));
const syncEmpleado = () => (usar(EMPLEADO), runSync(nube.telefono(EMPLEADO), empleado));

beforeEach(() => {
  nube = new Nube();
  dueno = new GanaderiaDB(`d-${crypto.randomUUID()}`);
  empleado = new GanaderiaDB(`e-${crypto.randomUUID()}`);
});
afterEach(() => usar(null));

const desparasitar = (db: GanaderiaDB, id: string, product_name: string, precio?: number) =>
  registerHealth(
    { animalIds: [id], category: "desparasitacion", product_name, event_date: "2026-12-10", producto: { ml_aplicados: 10, ml_frasco: 50, precio_frasco: precio } },
    db,
  );

describe("el mismo producto creado en dos teléfonos sin señal", () => {
  it.each(["Ivermectina", "IVERMECTINA"])("todo sube y queda un solo producto (%s)", async (nombre) => {
    usar(DUENO);
    const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    await syncDueno();
    await syncEmpleado();

    usar(EMPLEADO);
    await desparasitar(empleado, luna.id, "Ivermectina");
    usar(DUENO);
    await desparasitar(dueno, luna.id, nombre, 10);
    expect(await syncEmpleado()).toMatchObject({ state: "ok", failed: 0 });
    expect(await syncDueno()).toMatchObject({ state: "ok", failed: 0 });

    expect(await dueno.sync_queue.count()).toBe(0);
    expect(nube.tabla("productos_salud").size).toBe(1);
    const [producto] = [...nube.tabla("productos_salud").keys()];
    const usos = [...nube.tabla("health_records").values()];
    expect(usos.map((h) => h.producto_id)).toEqual([producto, producto]);
    expect([...nube.tabla("precios_productos_salud").values()].map((p) => p.producto_id)).toEqual([producto]);
    expect(await dueno.productos_salud.count()).toBe(1);
  });

  it("también al vincular los datos que estaban sin respaldo", async () => {
    usar(DUENO);
    const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    await desparasitar(dueno, luna.id, "Ivermectina", 10);
    await syncDueno();

    usar(null);
    const local = new GanaderiaDB(BASE_LOCAL);
    const canela = await registerAnimal({ mode: "inventario", name: "Canela", category: "vaca", photo }, local);
    await desparasitar(local, canela.id, "ivermectina", 12);
    local.close();
    await vincularLocales(DUENO, nube.telefono(DUENO));

    usar(DUENO);
    const destino = new GanaderiaDB(nombreBase(DUENO));
    expect(await runSync(nube.telefono(DUENO), destino)).toMatchObject({ state: "ok", failed: 0 });
    expect(nube.tabla("productos_salud").size).toBe(1);
    expect(new Set([...nube.tabla("health_records").values()].map((h) => h.producto_id)).size).toBe(1);
    await destino.delete();
  });
});

describe("vacunas distintas", () => {
  it("la de rabia no cierra ni esconde el control de brucelosis; la misma vacuna sí", async () => {
    const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    const vacunar = (product_name: string, event_date: string, next_due_date?: string) =>
      registerHealth({ animalIds: [luna.id], category: "vacunacion", product_name, event_date, next_due_date }, dueno);
    const alertas = async () => buildAlerts([luna], await dueno.health_records.toArray(), [], "2026-12-20");

    await vacunar("Brucelosis bovina", "2026-06-01", "2026-12-18");
    await vacunar("Rabia", "2026-12-15");
    expect(await alertas()).toMatchObject([{ product: "Brucelosis bovina", level: "rojo" }]);
    await vacunar(" brucelosis  BOVINA", "2026-12-19");
    expect(await alertas()).toEqual([]);
  });
});

describe("editar", () => {
  it("cambiar el nombre no deshace lo que otro corrigió con el formulario abierto", async () => {
    usar(DUENO);
    const abierto = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", birth_date: "2020-01-01", photo }, dueno);
    await patchRecord("animals", abierto.id, { birth_date: "2021-05-05" }, dueno); // llegó mientras editaba
    await updateAnimal(abierto, { name: "Lunita", category: "vaca", birth_date: "2020-01-01", nacimiento_aprox: false }, null, dueno);
    expect(await dueno.animals.get(abierto.id)).toMatchObject({ name: "Lunita", birth_date: "2021-05-05" });
  });

  it("al volver a activo se borra el motivo de la baja", async () => {
    usar(DUENO);
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    await patchRecord("animals", a.id, { status: "vendido", status_date: "2026-12-01", motivo_baja: "venta" }, dueno);
    await changeStatus(a.id, "activo", null, null, dueno);
    expect(await dueno.animals.get(a.id)).toMatchObject({ status: "activo", status_date: null, motivo_baja: null });
    await expect(changeStatus(a.id, "vendido", "", null, dueno)).rejects.toThrow(/fecha/);
  });

  it("corregir los litros de un día conserva sus notas", async () => {
    usar(EMPLEADO);
    await saveMilk({ record_date: "2026-12-10", liters: 10, notes: "Se regó un poco" }, empleado);
    expect(await saveMilk({ record_date: "2026-12-10", liters: 12 }, empleado)).toMatchObject({ liters: 12, notes: "Se regó un poco" });
    expect((await saveMilk({ record_date: "2026-12-10", liters: 12, notes: "" }, empleado)).notes).toBeNull();
  });
});

describe("todo o nada", () => {
  it("si algo falla al guardar en grupo, no queda nada a medias", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    await dueno.sync_queue.clear();
    dueno.health_records.hook("creating", (_id, fila) => {
      if (fila.category === "vitaminas") throw new Error("sin espacio");
    });
    await expect(
      registerDeworm({ animalIds: [a.id], mode: "juntas", dewormer: "Ivermectina", vitamin: "AD3E", event_date: "2026-12-10" }, dueno),
    ).rejects.toThrow();
    expect(await dueno.health_records.count()).toBe(0);
    expect(await dueno.productos_salud.count()).toBe(0);
    expect(await dueno.sync_queue.count()).toBe(0);
  });

  it("sin fecha, con fecha futura o con números enormes no se guarda (la nube lo rechazaría siempre)", async () => {
    const base = { animalIds: ["a"], category: "vacunacion" as const, product_name: "Rabia" };
    await expect(registerHealth({ ...base, event_date: "" }, dueno)).rejects.toThrow(/fecha/);
    await expect(registerHealth({ ...base, event_date: "2999-01-01" }, dueno)).rejects.toThrow(/futura/);
    await expect(registerHealth({ ...base, event_date: "2026-12-01", producto: { ml_aplicados: 5_000_000 } }, dueno)).rejects.toThrow(/grande/);
  });
});

describe("cerrar sesión con la sincronización a medias", () => {
  it("una corrida lenta no vuelve a dejar la cuenta abierta", async () => {
    usar(DUENO);
    let soltar = () => {};
    const espera = new Promise<void>((ok) => (soltar = ok));
    const lenta = nube.telefono(DUENO);
    const corrida = runSync({ ...lenta, miAcceso: async () => (await espera, DUENO) }, dueno);
    vi.useFakeTimers();
    const parar = detenerSync();
    await vi.advanceTimersByTimeAsync(8000); // con señal mala no se espera más
    vi.useRealTimers();
    usar(null); // se cerró la sesión
    (await parar)();
    soltar(); // la nube responde tarde
    await corrida;
    expect(getCuenta()).toBeNull();
  });
});

describe("datos raros", () => {
  it("números escritos a mano", () => {
    const casos: [string, number | null][] = [
      ["15,5", 15.5], ["15.5", 15.5], ["1.500", 1500], ["1.500,50", 1500.5], ["1,500.50", 1500.5], ["12.345.678", 12345678],
      ["0.450", 0.45], ["1500", 1500], ["$ 20", 20], ["", null], ["1,5,5", NaN], ["abc", NaN], ["1e5", NaN], ["1.5,00,1", NaN],
    ];
    for (const [t, n] of casos) expect(parseDecimal(t), t).toEqual(n);
    expect(parseDecimal("1.250", { miles: false })).toBe(1.25);
  });

  it("una lista de bases dañada no impide entrar", () => {
    setBasesPorBorrar(["x"]);
    expect(basesPorBorrar()).toEqual(["x"]);
    setBasesPorBorrar([]);
  });

  it("el Excel pone el día del teléfono, no el de Londres", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    const noche = new Date(2026, 11, 10, 21, 30).toISOString();
    await dueno.animals.update(a.id, { created_at: noche });
    const hoja = buildSheets(await loadExportData(dueno)).find((s) => s.name === "Inventario")!;
    expect(hoja.rows[0]["Registrado el"]).toBe("2026-12-10");
  });
});
