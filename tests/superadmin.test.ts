import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { aRegistro, solicitarHacienda, validarSolicitud } from "@/lib/sync/solicitud-hacienda";
import { borrarCorreos, leerTodo, resolverSolicitud } from "@/lib/sync/superadmin";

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
