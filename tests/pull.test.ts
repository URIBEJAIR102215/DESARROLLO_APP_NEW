import "fake-indexeddb/auto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getCuenta, getRol } from "@/lib/auth/session";
import { changeStatus, registerAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";
import { registerHealth } from "@/lib/db/health";
import { listMilk, saveMilk } from "@/lib/db/milk";
import { patchRecord, saveRecord } from "@/lib/db/repository";
import { crearSolicitud, listarSolicitudes } from "@/lib/db/solicitudes";
import { createSupabaseBackend, paraSubir } from "@/lib/sync/supabase-backend";
import { leerAvisos, runSync } from "@/lib/sync/sync-engine";
import { DUENO, EMPLEADO, HACIENDA, Nube, usar } from "./fake-cloud";

const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
const vaca = { name: "Luna", category: "vaca", origin: "inventario", status: "activo" } as const;

let nube: Nube;
let dueno: GanaderiaDB;
let empleado: GanaderiaDB;
let sinRed = false;

/** Sincroniza el teléfono de cada uno con su cuenta puesta. */
const syncDueno = () => (usar(DUENO), runSync(nube.telefono(DUENO), dueno));
const syncEmpleado = () => (usar(EMPLEADO), runSync(nube.telefono(EMPLEADO, () => sinRed), empleado));

beforeEach(() => {
  nube = new Nube();
  dueno = new GanaderiaDB(`d-${crypto.randomUUID()}`);
  empleado = new GanaderiaDB(`e-${crypto.randomUUID()}`);
  sinRed = false;
});
afterEach(() => usar(null));

describe("dos teléfonos", () => {
  it("el empleado recibe el ganado y nunca pide ni guarda dinero", async () => {
    usar(DUENO);
    const luna = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, dueno);
    await registerHealth(
      { animalIds: [luna.id], category: "desparasitacion", product_name: "Ivermectina", event_date: "2026-12-10", producto: { ml_aplicados: 10, ml_frasco: 50, precio_frasco: 10 } },
      dueno,
    );
    expect((await dueno.costos_salud.toArray())[0]).toMatchObject({ costo_total: 2, precio_frasco: 10, ml_frasco: 50 });
    await saveMilk({ record_date: "2026-12-10", liters: 10, price_per_liter: 0.45 }, dueno);
    nube.poner("finanzas_leche", { id: "c1", mes: "2026-11-01", monto_total: 100 });
    nube.poner("costos_salud", { health_record_id: "h1", costo_total: 2 });
    expect(await syncDueno()).toMatchObject({ state: "ok", failed: 0 });
    expect([...nube.fotos].every((r) => r.startsWith(`${HACIENDA}/`))).toBe(true);
    expect(await dueno.finanzas_leche.count()).toBe(1);

    nube.llamadas = [];
    expect(await syncEmpleado()).toMatchObject({ state: "ok" });
    expect((await empleado.animals.toArray()).map((a) => a.name)).toEqual(["Luna"]);
    expect(await empleado.health_records.count()).toBe(1);
    // El catálogo sí le llega (sin dinero): nombre, ml del frasco y la dosis
    expect((await empleado.productos_salud.toArray()).map((p) => [p.nombre, p.ml_frasco])).toEqual([["Ivermectina", 50]]);
    expect((await empleado.health_records.toArray())[0].dosis_ml).toBe(10);
    expect((await listMilk(empleado)).map((d) => [d.liters, d.price_per_liter])).toEqual([[10, null]]);
    for (const t of ["expenses", "precios_leche", "precios_productos_salud", "finanzas_leche", "costos_salud"]) {
      expect(await empleado.table(t).count(), t).toBe(0);
      expect(nube.llamadas, t).not.toContain(`bajar:${t}`);
    }
  });

  it("el empleado no puede guardar dinero ni dar de baja en su teléfono", async () => {
    usar(EMPLEADO);
    const a = await saveRecord("animals", { ...vaca }, empleado);
    await expect(saveRecord("expenses", { category: "otro", amount: 1, expense_date: "2026-12-01" }, empleado)).rejects.toThrow(/dueño/);
    await expect(saveMilk({ record_date: "2026-12-01", liters: 5, price_per_liter: 0.4 }, empleado)).rejects.toThrow(/dueño/);
    expect(await empleado.registros_leche.count()).toBe(0); // todo o nada
    await expect(
      registerHealth(
        { animalIds: [a.id], category: "desparasitacion", product_name: "X", event_date: "2026-12-01", producto: { ml_frasco: 50, precio_frasco: 1 } },
        empleado,
      ),
    ).rejects.toThrow(/dueño/);
    expect(await empleado.health_records.count()).toBe(0);
    expect(await empleado.productos_salud.count()).toBe(0);
    // Sin precio sí puede: producto, ml y lote, y el costo queda pendiente
    await registerHealth(
      { animalIds: [a.id], category: "desparasitacion", product_name: "Albendazol", event_date: "2026-12-01", batch_lot: "L1", producto: { ml_aplicados: 5, ml_frasco: 100 } },
      empleado,
    );
    expect(await empleado.productos_salud.count()).toBe(1);
    expect(await empleado.costos_salud.count()).toBe(0);
    await expect(changeStatus(a.id, "vendido", "2026-12-01", null, empleado)).rejects.toThrow(/dueño/);
  });

  it("lo que se edita mientras sube no se pierde", async () => {
    usar(DUENO);
    const a = await saveRecord("animals", { ...vaca }, dueno);
    nube.alSubir = async () => {
      nube.alSubir = () => {};
      await patchRecord("animals", a.id, { name: "Luna 2" }, dueno);
    };
    await syncDueno();
    expect(await dueno.sync_queue.count()).toBe(1); // sigue pendiente
    await syncDueno();
    expect(nube.tabla("animals").get(a.id)).toMatchObject({ name: "Luna 2" });
    expect((await dueno.animals.get(a.id))?.name).toBe("Luna 2");
    expect(await dueno.sync_queue.count()).toBe(0);
  });

  it("la descarga no pisa un cambio sin subir", async () => {
    usar(DUENO);
    const a = await saveRecord("animals", { ...vaca }, dueno);
    await syncDueno();
    await syncEmpleado();
    await patchRecord("animals", a.id, { notes: "mansa" }, empleado);
    nube.poner("animals", { ...nube.tabla("animals").get(a.id), name: "Otra" });
    await syncEmpleado();
    expect((await empleado.animals.get(a.id))?.notes).toBe("mansa");
    expect(nube.tabla("animals").get(a.id)).toMatchObject({ notes: "mansa" });
  });

  describe("dos personas cambian el mismo animal", () => {
    const pausa = () => new Promise((r) => setTimeout(r, 5));
    async function lunaEnLosDos() {
      usar(DUENO);
      const a = await saveRecord("animals", { ...vaca }, dueno);
      await syncDueno();
      await syncEmpleado();
      return a.id;
    }

    it("un cambio viejo sin señal no borra uno más nuevo, y se avisa", async () => {
      const id = await lunaEnLosDos();
      usar(EMPLEADO);
      await patchRecord("animals", id, { name: "Luna Empleado" }, empleado); // sin señal
      await pausa();
      usar(DUENO);
      await patchRecord("animals", id, { name: "Luna Dueño", category: "toro" }, dueno);
      await syncDueno();
      const r = await syncEmpleado();
      expect(nube.tabla("animals").get(id)).toMatchObject({ name: "Luna Dueño", category: "toro" });
      expect(await empleado.animals.get(id)).toMatchObject({ name: "Luna Dueño", category: "toro" });
      expect(r).toMatchObject({ state: "ok", conflictos: ["Luna Dueño: nombre"] });
      expect(await leerAvisos(empleado)).toEqual(["Luna Dueño: nombre"]);
      expect(await empleado.sync_queue.count()).toBe(0);
    });

    it("si cambian campos distintos, quedan los dos cambios", async () => {
      const id = await lunaEnLosDos();
      usar(EMPLEADO);
      await patchRecord("animals", id, { notes: "cojea" }, empleado);
      usar(DUENO);
      await patchRecord("animals", id, { name: "Lunera" }, dueno);
      await syncDueno();
      expect(await syncEmpleado()).toMatchObject({ state: "ok", conflictos: [] });
      await syncDueno();
      for (const fila of [nube.tabla("animals").get(id), await empleado.animals.get(id), await dueno.animals.get(id)]) {
        expect(fila).toMatchObject({ name: "Lunera", notes: "cojea" });
      }
      expect(await leerAvisos(empleado)).toEqual([]);
    });

    it("el cambio más nuevo gana aunque suba después", async () => {
      const id = await lunaEnLosDos();
      usar(DUENO);
      await patchRecord("animals", id, { name: "Primero" }, dueno);
      await syncDueno();
      await pausa();
      usar(EMPLEADO);
      await patchRecord("animals", id, { name: "Después" }, empleado); // no bajó lo del dueño
      await syncEmpleado();
      expect(nube.tabla("animals").get(id)).toMatchObject({ name: "Después" });
    });

    it("lo que se edita mientras se junta tampoco se pierde", async () => {
      const id = await lunaEnLosDos();
      usar(DUENO);
      await patchRecord("animals", id, { name: "A" }, dueno);
      nube.alSubir = async () => {
        nube.alSubir = () => {};
        await patchRecord("animals", id, { notes: "x" }, dueno);
      };
      await syncDueno();
      expect(await dueno.sync_queue.count()).toBe(1);
      await syncDueno();
      expect(nube.tabla("animals").get(id)).toMatchObject({ name: "A", notes: "x" });
      expect(await dueno.sync_queue.count()).toBe(0);
    });

    it("un campo que no viene en lo guardado no se borra en la nube", async () => {
      const id = await lunaEnLosDos();
      nube.poner("animals", { ...nube.tabla("animals").get(id), notes: "mansa" });
      await syncDueno();
      usar(DUENO);
      const sinNotas = { ...(await dueno.animals.get(id))! };
      delete sinNotas.notes;
      await saveRecord("animals", { ...sinNotas, name: "Lunita" }, dueno);
      await syncDueno();
      expect(nube.tabla("animals").get(id)).toMatchObject({ name: "Lunita", notes: "mansa" });
    });

    it("si la nube no deja guardar, lo dice y no culpa a otra persona", async () => {
      const id = await lunaEnLosDos();
      usar(DUENO);
      await patchRecord("animals", id, { name: "X" }, dueno);
      const tel = nube.telefono(DUENO);
      const r = await runSync({ ...tel, actualizarSi: async () => null }, dueno);
      expect(r).toMatchObject({ state: "ok", failed: 1 });
      expect((await dueno.sync_queue.toArray())[0]).toMatchObject({ status: "error", last_error: "La nube no permitió guardar este cambio." });
    });

    it("guardar sin cambiar nada no deja nada por subir", async () => {
      const id = await lunaEnLosDos();
      usar(DUENO);
      await patchRecord("animals", id, { name: "Luna" }, dueno);
      expect(await dueno.sync_queue.count()).toBe(0);
    });
  });

  it("mismo día de leche en dos teléfonos: queda un solo registro, el más reciente", async () => {
    usar(DUENO);
    await saveMilk({ record_date: "2026-12-10", liters: 10, price_per_liter: 0.45 }, dueno);
    usar(EMPLEADO);
    await saveMilk({ record_date: "2026-12-10", liters: 12, photo }, empleado);
    await syncDueno();
    const [enNube] = [...nube.tabla("registros_leche").values()];
    // Para la nube, lo del empleado es más nuevo
    await empleado.registros_leche.toCollection().modify({ updated_at: "2027-01-01T00:00:00.000Z" });
    expect(await syncEmpleado()).toMatchObject({ state: "ok", failed: 0 });
    expect(nube.tabla("registros_leche").size).toBe(1);
    expect(nube.tabla("registros_leche").get(String(enNube.id))).toMatchObject({ litros: 12 });
    expect(String(nube.tabla("registros_leche").get(String(enNube.id))?.foto_url)).toMatch(/registros_leche/);
    expect(await empleado.registros_leche.count()).toBe(1);
    await syncDueno();
    expect((await listMilk(dueno)).map((d) => [d.liters, d.price_per_liter])).toEqual([[12, 0.45]]);
  });

  it("un animal borrado por el dueño no revive desde un teléfono atrasado", async () => {
    usar(DUENO);
    const a = await saveRecord("animals", { ...vaca }, dueno);
    await syncDueno();
    await syncEmpleado();
    await patchRecord("animals", a.id, { notes: "x" }, empleado);
    await saveRecord("weight_records", { animal_id: a.id, weight_kg: 300, method: "bascula", recorded_at: "2026-12-10T10:00:00.000Z" }, empleado);
    nube.borrar("animals", a.id);
    expect(await syncEmpleado()).toMatchObject({ state: "ok", failed: 0 });
    expect(await empleado.animals.count()).toBe(0);
    expect(await empleado.weight_records.count()).toBe(0);
    expect(nube.tabla("animals").size).toBe(0);
  });

  it("descarga por páginas aunque todas las filas tengan la misma hora", async () => {
    for (let i = 0; i < 1203; i++) {
      const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
      nube.tabla("animals").set(id, { ...vaca, id, created_at: "x", updated_at: "x", server_updated_at: "2026-12-20T12:00:00.000Z" });
    }
    await syncEmpleado();
    expect(await empleado.animals.count()).toBe(1203);
  });
});

describe("acceso antes de sincronizar", () => {
  it("desactivado: no sube ni baja nada, conserva lo pendiente y sigue solo si lo reactivan", async () => {
    usar(EMPLEADO);
    await saveRecord("animals", { ...vaca }, empleado);
    nube.accesos.set(EMPLEADO.user_id, { ...EMPLEADO, activo: false });
    expect(await syncEmpleado()).toEqual({ state: "sin_acceso" });
    expect(nube.llamadas).toEqual(["acceso"]);
    expect(getCuenta()?.activo).toBe(false);
    expect(await empleado.sync_queue.count()).toBe(1);

    nube.accesos.set(EMPLEADO.user_id, EMPLEADO);
    expect(await syncEmpleado()).toMatchObject({ state: "ok", uploaded: 1 });
    expect(getCuenta()?.activo).toBe(true);
  });

  it("de dueño a empleado: el dinero se borra del teléfono antes de seguir", async () => {
    usar(DUENO);
    await saveMilk({ record_date: "2026-12-10", liters: 10, price_per_liter: 0.45 }, dueno);
    await saveRecord("expenses", { category: "otro", amount: 9, expense_date: "2026-12-10" }, dueno);
    nube.accesos.set(DUENO.user_id, { ...DUENO, rol: "empleado" });
    expect(await runSync(nube.telefono(DUENO), dueno)).toMatchObject({ state: "ok", failed: 0 });
    expect(getRol()).toBe("empleado");
    expect((await dueno.precios_leche.count()) + (await dueno.expenses.count())).toBe(0);
    expect(nube.tabla("expenses").size).toBe(0);
    expect(nube.tabla("registros_leche").size).toBe(1);
  });

  it("sin cuenta no sincroniza, y sin señal el rol guardado sigue valiendo", async () => {
    expect(await runSync(nube.telefono(DUENO), dueno)).toEqual({ state: "sin_sesion" });
    expect(getRol()).toBe("dueno"); // modo local de siempre
    usar(EMPLEADO);
    sinRed = true;
    expect(await syncEmpleado()).toEqual({ state: "sin_internet" });
    expect(getRol()).toBe("empleado");
  });
});

describe("solicitudes de baja", () => {
  it("pendiente de subir → en revisión → aprobada", async () => {
    usar(DUENO);
    const a = await saveRecord("animals", { ...vaca }, dueno);
    await syncDueno();
    await syncEmpleado();

    sinRed = true;
    const s = await crearSolicitud({ animalId: a.id, motivo: "venta", fecha: "2026-12-10", nota: "vecino", photo }, empleado);
    await expect(crearSolicitud({ animalId: a.id, motivo: "venta", fecha: "2026-12-10" }, empleado)).rejects.toThrow(/pendiente/);
    await syncEmpleado();
    const estado = async () => (await listarSolicitudes(a.id, empleado))[0].estadoVisible;
    expect(await estado()).toBe("por_subir");

    sinRed = false;
    await syncEmpleado();
    expect(await estado()).toBe("en_revision");
    expect(nube.tabla("solicitudes_baja").get(s.id)).toMatchObject({ motivo: "venta", estado: "pendiente" });

    nube.poner("solicitudes_baja", { ...nube.tabla("solicitudes_baja").get(s.id), estado: "aprobada", nota_dueno: "ok" });
    nube.poner("animals", { ...nube.tabla("animals").get(a.id), status: "vendido" });
    await syncEmpleado();
    expect(await estado()).toBe("aprobada");
    expect((await empleado.animals.get(a.id))?.status).toBe("vendido");
  });

  it("rechazada muestra la respuesta y permite pedir otra vez", async () => {
    usar(EMPLEADO);
    const a = await saveRecord("animals", { ...vaca }, empleado);
    const s = await crearSolicitud({ animalId: a.id, motivo: "fallecimiento", fecha: "2026-12-10" }, empleado);
    await syncEmpleado();
    nube.poner("solicitudes_baja", { ...nube.tabla("solicitudes_baja").get(s.id), estado: "rechazada", nota_dueno: "Sigue viva" });
    await syncEmpleado();
    expect((await listarSolicitudes(a.id, empleado))[0]).toMatchObject({ estadoVisible: "rechazada", nota_dueno: "Sigue viva" });
    await crearSolicitud({ animalId: a.id, motivo: "error_registro", fecha: "2026-12-11" }, empleado);
    expect(await empleado.solicitudes_baja.count()).toBe(2);
  });
});

describe("lo que se le pide a Supabase", () => {
  it("no manda lo que decide el servidor", () => {
    expect(paraSubir("animals", { id: "1", name: "Luna", hacienda_id: "h", registrado_por: "u", server_updated_at: "x" })).toEqual({ id: "1", name: "Luna" });
    expect(paraSubir("solicitudes_baja", { id: "1", motivo: "venta", estado: "aprobada", nota_dueno: "x" })).toEqual({ id: "1", motivo: "venta" });
  });

  it("arma bien la descarga por marca y la subida de solicitudes", async () => {
    const pedidos: { url: URL; init?: RequestInit }[] = [];
    const cliente = createClient("https://x.supabase.co", "sb_publishable_x", {
      auth: { persistSession: false },
      global: { fetch: async (u, init) => (pedidos.push({ url: new URL(String(u)), init }), new Response("[]", { status: 200 })) },
    });
    const b = createSupabaseBackend(cliente)!;
    await b.descargar("animals", { hora: "2026-12-20T12:00:00.123456+00:00", id: HACIENDA });
    expect(pedidos[0].url.searchParams.get("or")).toBe(
      `(server_updated_at.gt."2026-12-20T12:00:00.123456+00:00",and(server_updated_at.eq."2026-12-20T12:00:00.123456+00:00",id.gt.${HACIENDA}))`,
    );
    expect(pedidos[0].url.searchParams.get("order")).toBe("server_updated_at.asc,id.asc");
    // Una marca rara no llega al filtro
    await expect(b.descargar("animals", { hora: '2026-12-20",id.gt.0', id: HACIENDA })).rejects.toThrow(/no es válida/);
    await expect(b.descargar("animals", { hora: "2026-12-20T12:00:00Z", id: "x),or(id.gt.0" })).rejects.toThrow(/no es válida/);
    expect(pedidos).toHaveLength(1);
    await b.upsert("solicitudes_baja", { id: "1", motivo: "venta", estado: "pendiente" });
    expect(new Headers(pedidos[1].init?.headers).get("prefer")).toContain("resolution=ignore-duplicates");
    expect(JSON.parse(String(pedidos[1].init?.body))).toEqual({ id: "1", motivo: "venta" });
  });
});
