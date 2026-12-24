import { describe, expect, it } from "vitest";
import { mensajeAuth, mensajeBase } from "@/lib/sync/errores";

describe("mensajes de error para el usuario", () => {
  it("la base: permisos, duplicados y nuestros propios mensajes", () => {
    expect(mensajeBase({ message: 'new row violates row-level security policy for table "expenses"', code: "42501" })).toMatch(/no dio permiso/);
    expect(mensajeBase({ message: "Solo el dueño puede invitar", code: "42501" })).toBe("Solo el dueño puede invitar");
    expect(mensajeBase({ message: "El código no es válido, ya se usó o venció", code: "P0001" })).toBe("El código no es válido, ya se usó o venció");
    expect(mensajeBase({ message: "Este correo no puede ser dueño ni empleado", code: "P0001" })).toBe("Este correo no puede ser dueño ni colaborador");
    expect(mensajeBase({ message: "duplicate key value violates unique constraint", code: "23505" })).toMatch(/Ya existe/);
    expect(mensajeBase({ message: "TypeError: Failed to fetch" })).toMatch(/señal/);
    expect(mensajeBase({ message: "TypeError: Load failed" })).toMatch(/señal/); // Safari
    const raro = mensajeBase({ message: 'relation "x" does not exist', code: "42P01" });
    expect(raro).not.toMatch(/relation/);
    expect(raro).toMatch(/42P01/);
  });

  it("el inicio de sesión: código vencido, esperar y casilla", () => {
    expect(mensajeAuth({ message: "Token has expired or is invalid", code: "otp_expired", status: 403 })).toMatch(/venció/);
    expect(mensajeAuth({ message: "email rate limit exceeded", code: "over_email_send_rate_limit", status: 429 })).toMatch(/Espera unos minutos/);
    expect(mensajeAuth({ message: "captcha protection: request disallowed", code: "captcha_failed", status: 400 })).toMatch(/casilla/);
    expect(mensajeAuth({ message: "Database error saving new user", status: 500 })).not.toMatch(/Database/);
  });

  it("solo dice que no hay señal cuando el servidor no contestó", () => {
    expect(mensajeAuth({ message: "Load failed", name: "AuthRetryableFetchError", status: 0 })).toMatch(/señal/);
    expect(mensajeAuth({ message: "captcha protection: request disallowed (timeout-or-duplicate)", code: "captcha_failed", status: 400 })).toMatch(/casilla/);
    expect(mensajeAuth({ message: "context deadline exceeded", name: "AuthRetryableFetchError", status: 504 })).toMatch(/tardó demasiado/);
  });
});
