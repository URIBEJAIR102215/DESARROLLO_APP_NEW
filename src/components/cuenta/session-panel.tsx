"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Link2, LogOut, Mail } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import {
  activarCuenta,
  cerrarSesion,
  consultarEntrada,
  contarLocales,
  revisarPendientes,
  type Entrada,
  type Pendientes,
} from "@/lib/auth/access";
import { getCuenta, rolDevHabilitado, setRolDev, useCuenta, useRol, type Rol } from "@/lib/auth/session";
import { aceptarInvitacion, sendLoginCode, signOut, useSessionEmail, verifyLoginCode } from "@/lib/sync/auth";
import { createSupabaseBackend } from "@/lib/sync/supabase-backend";
import { isSupabaseConfigured } from "@/lib/sync/supabase-client";

const ROL_LABEL: Record<Rol, string> = { dueno: "Dueño", empleado: "Empleado" };
const registros = (n: number) => `${n} ${n === 1 ? "registro" : "registros"}`;

function backend() {
  const b = createSupabaseBackend();
  if (!b) throw new Error("Supabase no está configurado");
  return b;
}

/** Sesión del teléfono: entrar, vincular lo que había sin respaldo y cerrar sesión. */
export function SessionPanel() {
  const { online, lastResult } = useSync();
  const cuenta = useCuenta();
  const { email: sessionEmail, ready } = useSessionEmail();
  const [entrada, setEntrada] = useState<Entrada | null>(null);
  const [invitacion, setInvitacion] = useState("");
  const [salida, setSalida] = useState<Pendientes | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locales = useLiveQuery(() => (cuenta ? contarLocales() : 0), [cuenta?.user_id], 0);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Algo falló");
    } finally {
      setBusy(false);
    }
  }

  /** Pregunta a la nube quién es y, si no hay nada que decidir, entra. */
  async function continuar(correo: string | null) {
    const e = await consultarEntrada(backend(), correo);
    if (e.estado === "listo" && (e.locales === 0 || getCuenta())) return entrar(e, false);
    setEntrada(e);
  }

  async function entrar(e: Extract<Entrada, { estado: "listo" }>, vincular: boolean) {
    await activarCuenta(e.cuenta, { vincular, backend: backend() });
    window.location.reload(); // abre la base de esta cuenta
  }

  const salir = (perderPendientes: boolean) =>
    run(async () => {
      await cerrarSesion({ perderPendientes });
      window.location.reload();
    });

  const error = msg && (
    <p role="alert" className="text-base font-semibold text-alerta-700">
      {msg}
    </p>
  );

  if (!isSupabaseConfigured()) {
    return (
      <>
        <p className="rounded-2xl bg-sol-100 p-4 text-base">
          La nube todavía no está conectada (faltan las llaves de Supabase en <code>.env.local</code>). Todo se guarda
          en este teléfono sin problema.
        </p>
        {rolDevHabilitado() && <RolDev />}
      </>
    );
  }

  if (cuenta) {
    // La sesión venció: se entra otra vez con el mismo correo, sin perder nada
    const vencida = online && lastResult?.state === "sin_sesion";
    return (
      <section className="flex flex-col gap-3 tarjeta p-4">
        <p className="text-base">
          Respaldando como <strong>{cuenta.email}</strong>
          <br />
          {ROL_LABEL[cuenta.rol]}
          {cuenta.hacienda && <> de {cuenta.hacienda}</>}
        </p>
        {vencida && (
          <>
            <p className="rounded-xl bg-sol-100 p-3 text-base">Tu sesión venció. Entra otra vez: lo que registraste sigue aquí.</p>
            <LoginForm busy={busy} online={online} run={run} fijo={cuenta.email} onDone={continuar} />
          </>
        )}
        {locales > 0 && cuenta.rol === "dueno" && cuenta.activo && (
          <>
            <p className="rounded-xl bg-sol-100 p-3 text-base">
              En este teléfono hay {registros(locales)} de antes de entrar, sin respaldo. ¿Son de esta hacienda?
            </p>
            <Button
              variant="secundario"
              Icon={Link2}
              disabled={busy || !online}
              onClick={() => run(() => activarCuenta(cuenta, { vincular: true, backend: backend() }).then(() => window.location.reload()))}
            >
              Vincular a mi hacienda
            </Button>
          </>
        )}
        {error}
        <Button
          variant="secundario"
          Icon={LogOut}
          disabled={busy}
          onClick={() =>
            run(async () => {
              const p = await revisarPendientes();
              if (p.total === 0) await salir(false);
              else setSalida(p);
            })
          }
        >
          Cerrar sesión
        </Button>
        <Sheet open={salida !== null} title="Hay cambios sin subir" onClose={() => setSalida(null)}>
          <p className="text-base">
            Faltan por subir <strong>{salida?.records}</strong> registros y <strong>{salida?.photos}</strong> fotos. Si cierras sesión
            ahora, <strong>se pierden para siempre</strong>.
          </p>
          <Button onClick={() => setSalida(null)}>No cerrar todavía</Button>
          <Button variant="peligro" disabled={busy} onClick={() => void salir(true)}>
            Cerrar sesión y perderlos
          </Button>
        </Sheet>
      </section>
    );
  }

  if (!ready) return null;

  if (!sessionEmail) {
    return (
      <section className="flex flex-col gap-3 tarjeta p-4">
        <p className="text-base">Entra con tu correo para guardar una copia en la nube. Te llega un código de 6 números.</p>
        <LoginForm busy={busy} online={online} run={run} onDone={continuar} />
        {error}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 tarjeta p-4">
      <p className="text-base">
        Entraste como <strong>{sessionEmail}</strong>
      </p>
      {entrada?.estado === "listo" ? (
        entrada.cuenta.rol === "dueno" ? (
          <>
            <p className="rounded-xl bg-sol-100 p-3 text-base">
              Este teléfono tiene {registros(entrada.locales)} sin respaldo. ¿Quieres vincularlos a{" "}
              <strong>{entrada.cuenta.hacienda ?? "tu hacienda"}</strong> y subirlos a la nube?
            </p>
            <Button Icon={Link2} disabled={busy || !online} onClick={() => run(() => entrar(entrada, true))}>
              {busy ? "Vinculando…" : "Sí, vincularlos"}
            </Button>
            <Button variant="secundario" disabled={busy} onClick={() => run(() => entrar(entrada, false))}>
              No, dejarlos aparte
            </Button>
          </>
        ) : (
          <>
            <p className="rounded-xl bg-sol-100 p-3 text-base">
              Este teléfono tiene {registros(entrada.locales)} de antes. No se suben a la hacienda ni se borran: los verás otra vez al
              cerrar sesión.
            </p>
            <Button disabled={busy} onClick={() => run(() => entrar(entrada, false))}>
              Entrar a {entrada.cuenta.hacienda ?? "la hacienda"}
            </Button>
          </>
        )
      ) : entrada?.estado === "sin_hacienda" ? (
        <>
          <p className="text-base">Tu correo todavía no está en ninguna hacienda. Si eres empleado, escribe el código que te dio el dueño.</p>
          <Field label="Código de invitación" htmlFor="invitacion">
            <input
              id="invitacion"
              autoCapitalize="characters"
              autoComplete="off"
              value={invitacion}
              onChange={(e) => setInvitacion(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Button
            disabled={busy || !online || !invitacion.trim()}
            onClick={() =>
              run(async () => {
                await aceptarInvitacion(invitacion);
                await continuar(sessionEmail);
              })
            }
          >
            Unirme
          </Button>
        </>
      ) : entrada?.estado === "desactivado" ? (
        <p className="rounded-xl bg-alerta-100 p-3 text-base font-semibold text-alerta-900">El dueño desactivó tu acceso.</p>
      ) : (
        <Button disabled={busy || !online} onClick={() => run(() => continuar(sessionEmail))}>
          Continuar
        </Button>
      )}
      {error}
      <Button
        variant="suave"
        Icon={LogOut}
        disabled={busy}
        onClick={() =>
          run(async () => {
            await signOut();
            setEntrada(null);
          })
        }
      >
        Usar otro correo
      </Button>
    </section>
  );
}

/** Correo y código de 6 números. `fijo` = solo ese correo (para renovar la sesión). */
function LoginForm({
  busy,
  online,
  run,
  onDone,
  fijo,
}: {
  busy: boolean;
  online: boolean;
  run: (fn: () => Promise<void>) => Promise<void>;
  onDone: (email: string) => Promise<void>;
  fijo?: string | null;
}) {
  const [email, setEmail] = useState(fijo ?? "");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"correo" | "codigo">("correo");

  if (step === "correo") {
    return (
      <>
        <Field label="Correo" htmlFor="correo">
          <input
            id="correo"
            type="email"
            autoComplete="email"
            readOnly={!!fijo}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Button
          Icon={Mail}
          disabled={busy || !email.includes("@") || !online}
          onClick={() => run(async () => { await sendLoginCode(email); setStep("codigo"); })}
        >
          Enviar código
        </Button>
      </>
    );
  }
  return (
    <>
      <Field label="Código" htmlFor="codigo" hint={`Revisa el correo ${email}`}>
        <input
          id="codigo"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          className={`${inputClass} text-center text-3xl tracking-[0.4em]`}
        />
      </Field>
      <Button disabled={busy || code.length < 6} onClick={() => run(async () => { await verifyLoginCode(email, code); await onDone(email.trim()); })}>
        Entrar
      </Button>
      <Button variant="suave" onClick={() => setStep("correo")}>
        Cambiar correo
      </Button>
    </>
  );
}

/** Solo con `npm run dev` y sin Supabase: para ver la app con cada rol. */
function RolDev() {
  const rol = useRol();
  return (
    <section className="flex flex-col gap-2 rounded-2xl border-2 border-dashed border-borde p-4">
      <p className="text-base font-semibold">Probar como (solo en desarrollo)</p>
      <Choice<Rol>
        name="Rol de prueba"
        columns={2}
        value={rol}
        onChange={setRolDev}
        options={[
          { value: "dueno", label: "Dueño" },
          { value: "empleado", label: "Empleado" },
        ]}
      />
      <p className="text-sm text-tenue">Cambia lo que se ve. No borra nada.</p>
    </section>
  );
}
