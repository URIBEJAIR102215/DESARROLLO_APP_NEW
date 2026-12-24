import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { comprobarFactor, crearFactor, estadoFactor } from "@/lib/sync/segundo-factor";

type F = { id: string; factor_type: string; status: string };
function nube(nivel: string | null, all: F[] = [], alListar: unknown = null) {
  const mfa = {
    getAuthenticatorAssuranceLevel: vi.fn(async () => ({ data: { currentLevel: nivel }, error: null })),
    listFactors: vi.fn(async () =>
      alListar ? { data: null, error: alListar } : { data: { all, totp: all.filter((f) => f.status === "verified") }, error: null },
    ),
    unenroll: vi.fn(async () => ({ error: null })),
    enroll: vi.fn(async () => ({ data: { id: "n", totp: { qr_code: "data:x", secret: "ABC", uri: "otpauth://x" } }, error: null })),
    challengeAndVerify: vi.fn(async ({ code }: { code: string }) => ({
      error: code === "123456" ? null : { message: "Invalid TOTP code entered", code: "mfa_verification_failed", status: 422 },
    })),
  };
  return { mfa, c: { auth: { mfa } } as unknown as SupabaseClient };
}
const bueno = { id: "a", factor_type: "totp", status: "verified" };
const aMedias = { id: "b", factor_type: "totp", status: "unverified" };

describe("segundo factor del superadmin", () => {
  it("dice qué falta en cada caso", async () => {
    expect(await estadoFactor(nube(null).c)).toEqual({ paso: "sin_sesion" });
    expect(await estadoFactor(nube("aal1").c)).toEqual({ paso: "crear" });
    expect(await estadoFactor(nube("aal1", [aMedias]).c)).toEqual({ paso: "crear" });
    expect(await estadoFactor(nube("aal1", [aMedias, bueno]).c)).toEqual({ paso: "pedir", id: "a" });
    expect(await estadoFactor(nube("aal2", [bueno]).c)).toEqual({ paso: "listo" });
  });

  it("una sesión cerrada desde otro teléfono vuelve a la entrada; otro error no abre el panel", async () => {
    expect(await estadoFactor(nube("aal1", [], { message: "x", code: "session_not_found", status: 403 }).c)).toEqual({ paso: "sin_sesion" });
    await expect(estadoFactor(nube("aal1", [], { message: "x", status: 500 }).c)).rejects.toThrow();
  });

  it("al conectar borra solo los intentos a medias", async () => {
    const { mfa, c } = nube("aal1", [aMedias, bueno]);
    expect(await crearFactor(c)).toEqual({ id: "n", qr: "data:x", secreto: "ABC", enlace: "otpauth://x" });
    expect(mfa.unenroll.mock.calls).toEqual([[{ factorId: "b" }]]);
  });

  it("revisa el código", async () => {
    const { mfa, c } = nube("aal1", [bueno]);
    await expect(comprobarFactor("a", "123", c)).rejects.toThrow(/6 números/);
    expect(mfa.challengeAndVerify).not.toHaveBeenCalled();
    await expect(comprobarFactor("a", "000000", c)).rejects.toThrow(/no es correcto/);
    await expect(comprobarFactor("a", "123456", c)).resolves.toBeUndefined();
  });
});
