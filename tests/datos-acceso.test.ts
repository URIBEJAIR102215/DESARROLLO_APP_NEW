import { beforeEach, describe, expect, it, vi } from "vitest";
import { CedulaNoGuardada, guardarDatosAcceso } from "@/lib/sync/auth";

const rpc = vi.fn();
const updateUser = vi.fn();
vi.mock("@/lib/sync/supabase-client", () => ({ getSupabase: () => ({ rpc, auth: { updateUser } }) }));

const llamadas = () => rpc.mock.calls.map((c) => c[0]);

describe("guardar cédula y contraseña", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: "ok", error: null });
    updateUser.mockResolvedValue({ error: null });
  });

  it("guarda la cédula primero y después la contraseña", async () => {
    await guardarDatosAcceso("1710034065", "vaquita22");
    expect(llamadas()).toEqual(["guardar_cedula", "clave_creada"]);
    expect(updateUser).toHaveBeenCalledWith({ password: "vaquita22" });
  });

  it.each(["en_uso", "muchos"])("si la nube contesta %s, avisa y no cambia la contraseña", async (data) => {
    rpc.mockResolvedValueOnce({ data, error: null });
    await expect(guardarDatosAcceso("1710034065", "vaquita22")).rejects.toBeInstanceOf(CedulaNoGuardada);
    expect(updateUser).not.toHaveBeenCalled();
    expect(llamadas()).toEqual(["guardar_cedula"]);
  });

  it("sin cédula crea la contraseña y nunca toca guardar_cedula", async () => {
    await guardarDatosAcceso(null, "vaquita22");
    expect(updateUser).toHaveBeenCalledOnce();
    expect(llamadas()).toEqual(["clave_creada"]);
  });
});
