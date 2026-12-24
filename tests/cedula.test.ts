import { describe, expect, it } from "vitest";
import { cedulaValida, validarDatos } from "@/lib/auth/cedula";
import { mensajeAuth } from "@/lib/sync/errores";

describe("cédula y contraseña", () => {
  it("acepta cédulas reales y rechaza las mal escritas", () => {
    expect(cedulaValida("1710034065")).toBe(true);
    expect(cedulaValida("171003406-5")).toBe(true);
    for (const mala of ["1710034066", "171003406", "9910034065", "0000000000", "abcdefghij", ""]) expect(cedulaValida(mala)).toBe(false);
  });

  it("revisa la contraseña antes de mandarla", () => {
    expect(validarDatos("171003406-5", "vaquita22", "vaquita22")).toBe("1710034065");
    expect(() => validarDatos("1710034066", "vaquita22", "vaquita22")).toThrow(/cédula/);
    expect(() => validarDatos("1710034065", "corta", "corta")).toThrow(/8/);
    expect(() => validarDatos("1710034065", "vaquita22", "vaquita23")).toThrow(/iguales/);
  });

  it("no dice si falló la cédula, el correo o la contraseña", () => {
    expect(mensajeAuth({ message: "Invalid login credentials", code: "invalid_credentials", status: 400 })).toMatch(/cédula, el correo o la contraseña/);
  });
});
