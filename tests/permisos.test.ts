import "fake-indexeddb/auto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { contarHistorial, eliminarAnimal } from "@/lib/db/borrar";
import { GanaderiaDB } from "@/lib/db/dexie";
import { vigenteDesde, saveMilk } from "@/lib/db/milk";
import { patchRecord, saveRecord } from "@/lib/db/repository";
import { crearSolicitud, listarSolicitudes } from "@/lib/db/solicitudes";
import type { MotivoBaja } from "@/lib/db/types";
import { cambiarActivo, crearInvitacion, listarInvitaciones, resolverEnNube } from "@/lib/sync/empleados";
import { resolverSolicitud } from "@/lib/sync/resolver";
import { runSync } from "@/lib/sync/sync-engine";
import { DUENO, EMPLEADO, Nube, usar } from "./fake-cloud";

const vaca = { name: "Luna", category: "vaca", origin: "inventario", status: "activo" } as const;
let db: GanaderiaDB;
let nube: Nube;

beforeEach(() => {
  db = new GanaderiaDB(`p-${crypto.randomUUID()}`);
  nube = new Nube();
  usar(null);
});
afterEach(() => usar(null));

describe("eliminar un animal", () => {
  it("borra su historial, deja a las crías sin madre y solo manda un borrado", async () => {
    const luna = await saveRecord("animals", { ...vaca }, db);
    const cria = await saveRecord("animals", { ...vaca, name: "Lunita", category: "ternero", mother_id: luna.id }, db);
    const otra = await saveRecord("animals", { ...vaca, name: "Mora" }, db);
    await saveRecord("weight_records", { animal_id: luna.id, weight_kg: 300, method: "bascula", recorded_at: "2026-12-10T10:00:00.000Z" }, db);
    await saveRecord("weight_records", { animal_id: otra.id, weight_kg: 310, method: "bascula", recorded_at: "2026-12-10T10:00:00.000Z" }, db);
    await saveRecord("expenses", { animal_id: luna.id, category: "otro", amount: 1, expense_date: "2026-12-10" }, db);
    expect(await contarHistorial(luna.id, db)).toBe(2);

    await eliminarAnimal(luna.id, db);
    expect((await db.animals.toArray()).map((a) => a.name).sort()).toEqual(["Lunita", "Mora"]);
    expect((await db.animals.get(cria.id))?.mother_id).toBeNull();
    expect(await db.weight_records.count()).toBe(1);
    expect(await db.expenses.count()).toBe(0);
    const cola = await db.sync_queue.toArray();
    expect(cola.filter((q) => q.op === "delete").map((q) => q.record_id)).toEqual([luna.id]);
    expect(cola).toHaveLength(4); // el borrado, dos animales y un peso
  });

  it("un empleado no puede", async () => {
    usar(EMPLEADO);
    const a = await saveRecord("animals", { ...vaca }, db);
    await expect(eliminarAnimal(a.id, db)).rejects.toThrow(/dueño/);
    expect(await db.animals.count()).toBe(1);
  });
});

describe("responder solicitudes", () => {
  /** Un animal del dueño con una solicitud pendiente, ya sincronizado. */
  async function preparar(motivo: MotivoBaja) {
    usar(DUENO);
    const a = await saveRecord("animals", { ...vaca }, db);
    const s = await crearSolicitud({ animalId: a.id, motivo, fecha: "2026-12-10", nota: "se cayó" }, db);
    await runSync(nube.telefono(DUENO), db);
    const llamadas: unknown[][] = [];
    const cliente = {
      sincronizar: () => runSync(nube.telefono(DUENO), db),
      resolver: async (...x: unknown[]) => void llamadas.push(x),
    };
    return { a, s, llamadas, cliente };
  }

  it("aprobar da de baja al instante y no deja nada en cola", async () => {
    const { a, s, llamadas, cliente } = await preparar("fallecimiento");
    expect(await resolverSolicitud(s.id, { aprobar: true, nota: " ok " }, db, cliente)).toBe("ok");
    expect(llamadas).toEqual([[s.id, true, " ok "]]);
    expect(await db.animals.get(a.id)).toMatchObject({ status: "fallecido", status_date: "2026-12-10", motivo_baja: "se cayó" });
    expect((await listarSolicitudes(a.id, db))[0]).toMatchObject({ estadoVisible: "aprobada", nota_dueno: "ok" });
    expect(await db.sync_queue.count()).toBe(0);
  });

  it("sube antes una edición pendiente del animal, para que no deshaga la baja", async () => {
    const { a, s, llamadas, cliente } = await preparar("venta");
    await patchRecord("animals", a.id, { notes: "mansa" }, db);
    await resolverSolicitud(s.id, { aprobar: true }, db, cliente);
    expect(nube.tabla("animals").get(a.id)).toMatchObject({ notes: "mansa" });
    expect(llamadas).toHaveLength(1);

    // Si esa edición no se pudo subir, no se aprueba
    const otra = await preparar("venta");
    await patchRecord("animals", otra.a.id, { notes: "x" }, db);
    nube.alSubir = () => {
      throw new Error("dato inválido");
    };
    await expect(resolverSolicitud(otra.s.id, { aprobar: true }, db, otra.cliente)).rejects.toThrow(/no se pudieron subir/);
    expect(otra.llamadas).toHaveLength(0);
  });

  it("error de registro borra el animal; rechazar no lo toca", async () => {
    const uno = await preparar("error_registro");
    await resolverSolicitud(uno.s.id, { aprobar: false, nota: "no" }, db, uno.cliente);
    expect((await db.animals.get(uno.a.id))?.status).toBe("activo");
    const dos = await preparar("error_registro");
    await resolverSolicitud(dos.s.id, { aprobar: true }, db, dos.cliente);
    expect(await db.animals.get(dos.a.id)).toBeUndefined();
    expect((await db.solicitudes_baja.get(dos.s.id))?.estado).toBe("aprobada");
  });

  it("no cambia nada sin señal, si ya estaba respondida, si ya era baja o si es empleado", async () => {
    const { a, s, llamadas, cliente } = await preparar("venta");
    const sinSenal = { ...cliente, sincronizar: async () => ({ state: "sin_internet" }) as const };
    await expect(resolverSolicitud(s.id, { aprobar: true }, db, sinSenal)).rejects.toThrow(/señal/);

    usar(EMPLEADO);
    await expect(resolverSolicitud(s.id, { aprobar: true }, db, cliente)).rejects.toThrow(/dueño/);
    usar(DUENO);
    await patchRecord("animals", a.id, { status: "vendido" }, db);
    await expect(resolverSolicitud(s.id, { aprobar: true }, db, cliente)).rejects.toThrow(/ya estaba dado de baja/);

    nube.poner("solicitudes_baja", { ...nube.tabla("solicitudes_baja").get(s.id), estado: "rechazada" });
    expect(await resolverSolicitud(s.id, { aprobar: true }, db, cliente)).toBe("ya_resuelta");
    expect(llamadas).toHaveLength(0);
  });

  it("sin cuenta (selector de desarrollo) se resuelve en el teléfono", async () => {
    const a = await saveRecord("animals", { ...vaca }, db);
    const s = await crearSolicitud({ animalId: a.id, motivo: "venta", fecha: "2026-12-10" }, db);
    await resolverSolicitud(s.id, { aprobar: true }, db);
    expect((await db.animals.get(a.id))?.status).toBe("vendido");
  });
});

describe("empleados e invitaciones", () => {
  function cliente(respuesta: unknown) {
    const pedidos: { url: URL; metodo?: string; body: unknown }[] = [];
    const c = createClient("https://x.supabase.co", "sb_publishable_x", {
      auth: { persistSession: false },
      global: {
        fetch: async (u, init) => {
          pedidos.push({ url: new URL(String(u)), metodo: init?.method, body: init?.body ? JSON.parse(String(init.body)) : null });
          return new Response(JSON.stringify(respuesta), { status: 200 });
        },
      },
    });
    return { c, pedidos };
  }

  it("no pide la huella del código ni acepta un cambio que la nube no hizo", async () => {
    const { c, pedidos } = cliente([]);
    await listarInvitaciones(c);
    expect(pedidos[0].url.searchParams.get("select")).toBe("id,nombre,vence_at");
    await expect(cambiarActivo("u1", false, c)).rejects.toThrow(/No se pudo/);
    expect(pedidos[1]).toMatchObject({ metodo: "PATCH", body: { activo: false } });
    expect(pedidos[1].url.searchParams.get("user_id")).toBe("eq.u1");
  });

  it("crear un código exige nombre, y borrar solo se confirma al aprobar", async () => {
    const { c, pedidos } = cliente([{ id: "i", codigo: "AAAA-BBBB-CCCC", vence_at: "2026-12-27T00:00:00Z" }]);
    await expect(crearInvitacion("  ", c)).rejects.toThrow(/nombre/);
    expect((await crearInvitacion(" Pedro ", c)).codigo).toBe("AAAA-BBBB-CCCC");
    expect(pedidos[0].body).toEqual({ p_nombre: "Pedro" });
    await resolverEnNube("s1", false, "", c);
    expect(pedidos[1].body).toEqual({ p_solicitud: "s1", p_aprobar: false, p_nota: null, p_confirmar_borrado: false });
  });
});

it("dice desde qué día rige el precio de la leche", async () => {
  await saveMilk({ record_date: "2026-12-01", liters: 10, price_per_liter: 0.45 }, db);
  expect(await vigenteDesde("2026-12-15", db)).toBe("2026-12-01");
  expect(await vigenteDesde("2026-11-30", db)).toBeNull();
});
