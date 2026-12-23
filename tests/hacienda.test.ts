import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { faltaNombre, guardarNombreHacienda, nombreHacienda, validarNombre } from "@/lib/auth/hacienda";
import { getCuenta, guardarCuenta } from "@/lib/auth/session";
import { DUENO, EMPLEADO } from "./fake-cloud";

afterEach(() => guardarCuenta(null));
const sinNombre = { ...DUENO, hacienda: "Nombre de tu hacienda" };

describe("nombre de la hacienda", () => {
  it("el texto de ejemplo no cuenta como nombre y se le pregunta solo al dueño", () => {
    expect(nombreHacienda(" Nombre  de tu Hacienda ")).toBeNull();
    expect(nombreHacienda("  La   Esperanza ")).toBe("La Esperanza");
    expect(faltaNombre(sinNombre)).toBe(true);
    expect(faltaNombre({ ...DUENO, hacienda: null })).toBe(true);
    expect(faltaNombre(DUENO)).toBe(false);
    expect(faltaNombre({ ...EMPLEADO, hacienda: "Nombre de tu hacienda" })).toBe(false);
    expect(faltaNombre(null)).toBe(false);
  });

  it("valida lo que se escribe", () => {
    for (const malo of ["", "   ", "A", "nombre de tu hacienda", "x".repeat(61)]) expect(() => validarNombre(malo)).toThrow();
    expect(validarNombre("Ñuñoa")).toBe("Ñuñoa");
  });

  it("guarda en la nube y en el teléfono; si la nube falla, no cambia nada", async () => {
    guardarCuenta(sinNombre);
    const enviar = vi.fn(async () => {});
    await guardarNombreHacienda("  San  José ", enviar);
    expect(enviar).toHaveBeenCalledWith(DUENO.hacienda_id, "San José");
    expect(getCuenta()?.hacienda).toBe("San José");
    await expect(guardarNombreHacienda("Otra", async () => Promise.reject(new Error("No hay señal")))).rejects.toThrow(/señal/);
    expect(getCuenta()?.hacienda).toBe("San José");
  });

  it("un empleado no puede cambiarlo", async () => {
    guardarCuenta(EMPLEADO);
    const enviar = vi.fn(async () => {});
    await expect(guardarNombreHacienda("Mía", enviar)).rejects.toThrow(/dueño/);
    expect(enviar).not.toHaveBeenCalled();
  });
});
