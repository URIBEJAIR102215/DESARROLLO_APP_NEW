import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { registerAnimal } from "@/lib/db/animals";
import { GanaderiaDB } from "@/lib/db/dexie";
import { registerDeworm, registerHealth, validarProducto } from "@/lib/db/health";
import { buscarProducto, costoAplicado, guardarPrecio, precioVigente, ultimaAplicacion, ultimoDeCategoria } from "@/lib/db/productos";
import { registerMating, validateMating } from "@/lib/db/repro";
import { EDAD_MIN_HEMBRA_MESES, EDAD_MIN_TORO_MESES, hembraReproductiva, mesesCumplidos, toroElegible } from "@/lib/salud/elegibles";
import { VACUNAS } from "@/lib/salud/vacunas";
import { saveRecord } from "@/lib/db/repository";
import { DUENO, EMPLEADO, usar } from "./fake-cloud";

let db: GanaderiaDB;
const photo = { blob: new Blob(["x"]), thumbnail: new Blob(["t"]), takenAt: null, originalSize: 1 };
beforeEach(async () => {
  db = new GanaderiaDB(`p-${crypto.randomUUID()}`);
  await db.open();
});

describe("costo por ml", () => {
  it("fórmula y división entre cero", () => {
    expect(costoAplicado(10, 50, 10)).toBe(2);
    expect(costoAplicado(25, 500, 3)).toBe(0.15);
    expect(costoAplicado(10, 0, 10)).toBeNull();
    expect(costoAplicado(null, 50, 10)).toBeNull();
    expect(costoAplicado(10, null, 10)).toBeNull();
    expect(costoAplicado(10, 50, null)).toBeNull();
  });

  it("validaciones del producto", () => {
    expect(validarProducto({ ml_aplicados: 0 })).toMatch(/ml aplicados/);
    expect(validarProducto({ ml_frasco: -1 })).toMatch(/ml totales/);
    expect(validarProducto({ precio_frasco: 10 })).toMatch(/ml totales/);
    expect(validarProducto({ ml_aplicados: 5, ml_frasco: 100, precio_frasco: 0 })).toBeNull();
  });

  it("congela el costo de cada animal y no cambia con un precio nuevo", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    const b = await registerAnimal({ mode: "inventario", name: "Canela", category: "vaca", photo }, db);
    const filas = await registerHealth(
      {
        animalIds: [a.id, b.id],
        category: "desparasitacion",
        product_name: "Ivermectina 1%",
        event_date: "2026-12-01",
        producto: { ml_aplicados: 10, ml_frasco: 50, precio_frasco: 10 },
      },
      db,
    );
    const costos = await db.costos_salud.toArray();
    expect(costos).toHaveLength(2);
    expect(costos[0]).toMatchObject({ costo_total: 2, precio_frasco: 10, ml_frasco: 50, dosis_ml: 10 });
    expect(filas.every((h) => h.dosis_ml === 10 && h.producto_id === costos[0].producto_id)).toBe(true);

    // Mismo producto con otro nombre de mayúsculas: no se duplica en el catálogo
    await registerHealth(
      { animalIds: [a.id], category: "desparasitacion", product_name: " ivermectina  1% ", event_date: "2026-12-15", producto: { ml_aplicados: 10, ml_frasco: 50, precio_frasco: 20 } },
      db,
    );
    expect(await db.productos_salud.count()).toBe(1);
    expect((await db.costos_salud.get(filas[0].id))!.costo_total).toBe(2);
    const nuevo = (await db.costos_salud.toArray()).find((c) => c.precio_frasco === 20);
    expect(nuevo!.costo_total).toBe(4);
  });

  it("sin precio queda pendiente y se completa al ponerlo", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    const [h] = await registerHealth(
      { animalIds: [a.id], category: "vitaminas", product_name: "Nutrimin", event_date: "2026-12-10", producto: { ml_aplicados: 5, ml_frasco: 100 } },
      db,
    );
    expect(await db.costos_salud.count()).toBe(0);
    await guardarPrecio(h.producto_id!, 30, 100, "2026-12-01", db);
    expect((await db.costos_salud.get(h.id))!.costo_total).toBe(1.5);
  });

  it("memoria: ml del frasco, última dosis, precio vigente y repetir el último", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    await registerDeworm(
      {
        mode: "juntas",
        animalIds: [a.id],
        dewormer: "Albendazol",
        vitamin: "Nutrimin",
        event_date: "2026-12-10",
        dewormerDatos: { ml_aplicados: 15, ml_frasco: 500, precio_frasco: 40 },
        vitaminDatos: { ml_aplicados: 5, ml_frasco: 250 },
      },
      db,
    );
    const nutrimin = (await buscarProducto("nutrimin", "vitaminas", db))!;
    expect(nutrimin.ml_frasco).toBe(250);
    expect((await ultimaAplicacion(nutrimin.id, db))!.dosis_ml).toBe(5);
    const alb = (await buscarProducto("Albendazol", "desparasitacion", db))!;
    expect((await precioVigente(alb.id, undefined, db))!.precio_frasco).toBe(40);
    expect((await ultimoDeCategoria("desparasitacion", db))!.product_name).toBe("Albendazol");
    // La vacuna no entra al catálogo de costos
    await registerHealth({ animalIds: [a.id], category: "vacunacion", product_name: VACUNAS[1], event_date: "2026-12-10" }, db);
    expect(await db.productos_salud.count()).toBe(2);
  });
});

describe("aislamiento por rol", () => {
  it("el empleado no lee precios ni congela costos aunque hubiera uno en su teléfono", async () => {
    usar(DUENO);
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    const [h] = await registerHealth(
      { animalIds: [a.id], category: "desparasitacion", product_name: "Ivermectina", event_date: "2026-12-10", producto: { ml_aplicados: 10, ml_frasco: 50, precio_frasco: 10 } },
      db,
    );
    await db.costos_salud.clear();
    usar(EMPLEADO);
    try {
      expect(await precioVigente(h.producto_id!, undefined, db)).toBeUndefined();
      await registerHealth(
        { animalIds: [a.id], category: "desparasitacion", product_name: "Ivermectina", event_date: "2026-12-11", producto: { ml_aplicados: 10 } },
        db,
      );
      expect(await db.costos_salud.count()).toBe(0);
      await expect(guardarPrecio(h.producto_id!, 5, 50, "2026-12-11", db)).rejects.toThrow(/dueño/);
      await expect(saveRecord("precios_productos_salud", { producto_id: h.producto_id!, precio_frasco: 1, ml_frasco: 1, vigente_desde: "2026-12-11" }, db)).rejects.toThrow(/dueño/);
    } finally {
      usar(null);
    }
  });
});

describe("preñez", () => {
  const hoy = "2026-12-20";
  const base = { status: "activo" as const, sex: null, birth_date: null };

  it("meses cumplidos", () => {
    expect(mesesCumplidos("2025-09-20", hoy)).toBe(15);
    expect(mesesCumplidos("2025-09-21", hoy)).toBe(14);
  });

  it(`hembras desde ${EDAD_MIN_HEMBRA_MESES} meses y vacas sin fecha`, () => {
    expect(hembraReproductiva({ ...base, category: "vaca" }, hoy)).toBe(true);
    expect(hembraReproductiva({ ...base, category: "ternero", sex: "hembra" }, hoy)).toBe(false);
    expect(hembraReproductiva({ ...base, category: "ternero", sex: "hembra", birth_date: "2025-09-01" }, hoy)).toBe(true);
    expect(hembraReproductiva({ ...base, category: "ternero", sex: "hembra", birth_date: "2026-06-01" }, hoy)).toBe(false);
    expect(hembraReproductiva({ ...base, category: "vaca", status: "vendido" }, hoy)).toBe(false);
    expect(hembraReproductiva({ ...base, category: "toro" }, hoy)).toBe(false);
  });

  it(`toros desde ${EDAD_MIN_TORO_MESES} meses y activos`, () => {
    expect(toroElegible({ ...base, category: "toro" }, hoy)).toBe(true);
    expect(toroElegible({ ...base, category: "toro", status: "fallecido" }, hoy)).toBe(false);
    expect(toroElegible({ ...base, category: "ternero", sex: "macho", birth_date: "2025-10-01" }, hoy)).toBe(true);
    expect(toroElegible({ ...base, category: "ternero", sex: "macho", birth_date: "2026-01-01" }, hoy)).toBe(false);
    expect(toroElegible({ ...base, category: "vaca" }, hoy)).toBe(false);
  });

  it("inseminación artificial guarda la pajilla y el método", async () => {
    const a = await registerAnimal({ mode: "inventario", name: "Luna", category: "vaca", photo }, db);
    expect(validateMating({ animalIds: [a.id], metodo: "inseminacion", bull: "", mating_date: "2026-12-01" }, hoy)).toMatch(/pajilla/);
    const [r] = await registerMating({ animalIds: [a.id], metodo: "inseminacion", bull: "HO-1234 Jersey", mating_date: "2026-12-01" }, db);
    expect(r).toMatchObject({ metodo_servicio: "inseminacion", bull_name_or_id: "HO-1234 Jersey" });
    const [m] = await registerMating({ animalIds: [a.id], bull: "Tornado", mating_date: "2026-12-01" }, db);
    expect(m.metodo_servicio).toBe("monta_natural");
  });
});
