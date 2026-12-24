"use client";

import { KeyRound, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { guardarSuperadmin, useSuperadmin } from "@/lib/auth/session";
import { signOut } from "@/lib/sync/auth";
import { comprobarFactor, crearFactor, estadoFactor, type EstadoFactor, type FactorNuevo } from "@/lib/sync/segundo-factor";
import { Enlace, useAccion } from "./access-panel";

/**
 * Antes del panel del superadmin: el código de su app de autenticación. Se pide una vez
 * por sesión. Es la pantalla; el permiso lo comprueba la nube en cada acción.
 */
export function SegundoFactor({ children }: { children: React.ReactNode }) {
  const admin = useSuperadmin();
  const { online } = useSync();
  const { run, busy, error } = useAccion();
  const [estado, setEstado] = useState<EstadoFactor | null>(null);
  const [nuevo, setNuevo] = useState<FactorNuevo | null>(null);
  const [codigo, setCodigo] = useState("");

  const mirar = useCallback(async () => {
    const e = await estadoFactor();
    if (e.paso === "sin_sesion") return guardarSuperadmin(null); // vuelve a la pantalla de entrada
    setEstado(e);
  }, []);

  useEffect(() => {
    if (!online) return;
    const primera = setTimeout(() => void run(mirar), 0);
    return () => clearTimeout(primera);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run cambia en cada dibujo
  }, [online, mirar]);

  if (estado?.paso === "listo") return children;

  const id = nuevo?.id ?? (estado?.paso === "pedir" ? estado.id : null);
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 bg-cal px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header>
        <h1 className="text-3xl font-extrabold">Administrador</h1>
        <p className="truncate text-base text-tenue">{admin?.email}</p>
      </header>
      {!online && <p className="rounded-xl bg-sol-100 p-3 text-base">Necesitas señal para entrar.</p>}

      <section className="flex flex-col gap-3 tarjeta p-4">
        {estado?.paso === "crear" && !nuevo && (
          <>
            <h2 className="text-xl font-bold">Protege esta cuenta</h2>
            <p className="text-base">
              Desde aquí se puede borrar una hacienda entera, así que además del correo hace falta un código de una app de autenticación, como Google
              Authenticator o Contraseñas del iPhone.
            </p>
            <Button Icon={ShieldCheck} disabled={busy || !online} onClick={() => run(async () => setNuevo(await crearFactor()))}>
              {busy ? "Un momento…" : "Conectar mi app"}
            </Button>
          </>
        )}

        {nuevo && (
          <>
            <h2 className="text-xl font-bold">Conecta tu app</h2>
            <p className="text-base">Escanea este código con tu app de autenticación.</p>
            {/* eslint-disable-next-line @next/next/no-img-element -- imagen data: que manda Supabase */}
            <img src={nuevo.qr} alt="Código QR para la app de autenticación" className="size-52 self-center rounded-xl bg-white p-2" />
            <a href={nuevo.enlace} className="inline-flex min-h-14 items-center justify-center self-center px-4 text-base font-semibold text-pasto-700">
              La tengo en este mismo teléfono
            </a>
            <p className="text-base text-tenue">
              O escribe esta clave a mano: <strong className="break-all font-mono text-tinta select-all">{nuevo.secreto}</strong>
            </p>
          </>
        )}

        {id && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await comprobarFactor(id, codigo);
                setCodigo("");
                setNuevo(null);
                await mirar();
              });
            }}
          >
            {!nuevo && <h2 className="text-xl font-bold">Escribe tu código</h2>}
            <Field label="Código de 6 números" htmlFor="codigo-app" hint="Sale en tu app de autenticación y cambia cada 30 segundos.">
              <input
                id="codigo-app"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={codigo}
                onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
                className={`${inputClass} text-center text-3xl tracking-[0.4em]`}
              />
            </Field>
            <Button type="submit" Icon={KeyRound} disabled={busy || !online}>
              {busy ? "Comprobando…" : "Entrar"}
            </Button>
          </form>
        )}

        {!estado && online && !error && <p className="text-base text-tenue">Cargando…</p>}
        {error}
        {!estado && error && (
          <Button variant="secundario" Icon={RefreshCw} disabled={busy || !online} onClick={() => run(mirar)}>
            Volver a intentar
          </Button>
        )}
      </section>

      <Enlace
        Icon={LogOut}
        disabled={busy}
        onClick={() =>
          run(async () => {
            await signOut();
            guardarSuperadmin(null);
          })
        }
      >
        Cerrar sesión
      </Enlace>
    </main>
  );
}
