import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { aRegistro, solicitarHacienda, validarSolicitud } from "@/lib/sync/solicitud-hacienda";
import { borrarCorreos, borrarFotosEliminadas, eliminarHacienda, leerTodo, mismoNombre, resolverSolicitud } from "@/lib/sync/superadmin";

const cliente = (rpc: unknown) => ({ rpc }) as unknown as SupabaseClient;
const bien = { nombre: " Rosa  Vera ", hacienda: " El  Rosal ", telefono: "+593 99-123-4567" };

describe("solicitud para ser dueño", () => {
  it("limpia los datos y rechaza los malos", () => {
    expect(validarSolicitud(bien)).toEqual({ nombre: "Rosa Vera", hacienda: "El Rosal", telefono: "+593991234567" });
    for (const malo of [{ nombre: " " }, { hacienda: "" }, { hacienda: "Nombre de tu hacienda" }, { telefono: "123" }, { telefono: "no tengo" }])
      expect(() => validarSolicitud({ ...bien, ...malo })).toThrow();
  });

  it("manda solo los datos limpios y muestra el error de la nube", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    await solicitarHacienda(bien, cliente(rpc));
    expect(rpc).toHaveBeenCalledWith("solicitar_hacienda", { p_nombre: "Rosa Vera", p_hacienda: "El Rosal", p_telefono: "+593991234567" });
    const falla = cliente(async () => ({ error: { code: "P0001", message: "Ya tienes una solicitud en revisión" } }));
    await expect(solicitarHacienda(bien, falla)).rejects.toThrow("Ya tienes una solicitud en revisión");
  });

  it("sin solicitud, la nube manda todo en null", () => {
    const vacia = { estado: null, nombre: null, hacienda: null, telefono: null, motivo: null, enviada_at: null };
    expect(aRegistro({ superadmin: true, ...vacia })).toEqual({ superadmin: true, solicitud: null });
    expect(aRegistro(undefined)).toEqual({ superadmin: false, solicitud: null });
  });
});

describe("superadmin", () => {
  it("no rechaza sin motivo", async () => {
    const rpc = vi.fn(async () => ({ error: null }));
    await expect(resolverSolicitud("s1", false, "  ", cliente(rpc))).rejects.toThrow(/motivo/);
    expect(rpc).not.toHaveBeenCalled();
    await resolverSolicitud("s1", true, "", cliente(rpc));
    expect(rpc).toHaveBeenCalledWith("admin_resolver_solicitud", { p_solicitud: "s1", p_aprobar: true, p_motivo: null });
  });

  it("dice cuántos correos se borraron de verdad", async () => {
    expect(await borrarCorreos(["a", "b"], cliente(async () => ({ data: 1, error: null })))).toBe(1);
  });

  it("si no es superadmin, muestra lo que dijo la nube", async () => {
    const rpc = async () => ({ data: null, error: { code: "42501", message: "Solo el superadmin puede hacer esto" } });
    await expect(leerTodo(cliente(rpc))).rejects.toThrow("Solo el superadmin puede hacer esto");
  });
});

describe("eliminar una hacienda", () => {
  const h = { id: "h1", nombre: "Rancho Peñón" };
  /** Nube con `fotos` por borrar. `borra` = cuántas acepta borrar Storage por tanda */
  const conFotos = (fotos: string[], borra = 100) => {
    const rpc = vi.fn(async (f: string) => ({ data: f === "admin_fotos_eliminadas" ? fotos.slice(0, 100) : null, error: null }));
    const remove = vi.fn(async (rutas: string[]) => ({ data: fotos.splice(0, Math.min(borra, rutas.length)), error: null }));
    return { rpc, remove, c: { rpc, storage: { from: () => ({ remove }) } } as unknown as SupabaseClient };
  };

  it("hay que escribir el nombre: sin importar tildes, mayúsculas ni espacios", () => {
    expect(mismoNombre("  rancho   PENON ", "Rancho Peñón")).toBe(true);
    for (const malo of ["", " ", "Rancho", "Rancho Peñón 2"]) expect(mismoNombre(malo, "Rancho Peñón")).toBe(false);
    expect(mismoNombre("", "")).toBe(false);
  });

  it("con otro nombre no llama a la nube", async () => {
    const { rpc, c } = conFotos([]);
    await expect(eliminarHacienda(h, "Rancho", c)).rejects.toThrow(/nombre/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("borra los datos y después todas las fotos, por tandas", async () => {
    const fotos = Array.from({ length: 250 }, (_, i) => `h1/${i}.jpg`);
    const { rpc, remove, c } = conFotos(fotos);
    expect(await eliminarHacienda(h, "rancho penon", c)).toBe(true);
    expect(rpc.mock.calls[0]).toEqual(["admin_eliminar_hacienda", { p_hacienda: "h1", p_nombre: "Rancho Peñón" }]);
    expect(remove).toHaveBeenCalledTimes(3);
    expect(fotos).toHaveLength(0);
  });

  it("si la nube no deja borrar los datos, no toca las fotos", async () => {
    const remove = vi.fn();
    const c = {
      rpc: async () => ({ data: null, error: { code: "P0001", message: "La hacienda ya no existe" } }),
      storage: { from: () => ({ remove }) },
    } as unknown as SupabaseClient;
    await expect(eliminarHacienda(h, h.nombre, c)).rejects.toThrow("La hacienda ya no existe");
    expect(remove).not.toHaveBeenCalled();
  });

  it("si las fotos fallan avisa que faltan, y no se queda dando vueltas", async () => {
    const { remove, c } = conFotos(["h1/a.jpg"], 0);
    expect(await eliminarHacienda(h, h.nombre, c)).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(await borrarFotosEliminadas(conFotos([]).c)).toBe(true);
  });
});
