"use client";

import { ArrowLeft, HardHat, Link2, LogOut, Mail, Tractor } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { activarCuenta, consultarEntrada, type Entrada } from "@/lib/auth/access";
import { getCuenta } from "@/lib/auth/session";
import { aceptarInvitacion, sendLoginCode, signOut, TURNSTILE_SITE_KEY, useSessionEmail, verifyLoginCode } from "@/lib/sync/auth";
import { createSupabaseBackend } from "@/lib/sync/supabase-backend";
import { Turnstile } from "./turnstile";

export const registros = (n: number) => `${n} ${n === 1 ? "registro" : "registros"}`;

export function backend() {
  const b = createSupabaseBackend();
  if (!b) throw new Error("Supabase no está configurado");
  return b;
}

/** Botones ocupados y error de una acción con la nube. */
export function useAccion() {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
  const error = msg && (
    <p role="alert" className="text-base font-semibold text-alerta-700">
      {msg}
    </p>
  );
  return { run, busy, error };
}
type Run = ReturnType<typeof useAccion>["run"];

/**
 * Entrar a una hacienda. El dueño entra con su correo; el empleado, además,
 * canjea el código que le dieron. Nadie puede registrarse aquí como dueño: el
 * rol lo pone siempre la nube.
 */
export function AccessPanel() {
  const { online } = useSync();
  const { email: sessionEmail, ready } = useSessionEmail();
  const { run, busy, error } = useAccion();
  const [quien, setQuien] = useState<"dueno" | "empleado" | null>(null);
  const [invitacion, setInvitacion] = useState("");
  const [entrada, setEntrada] = useState<Entrada | null>(null);

  /** Pregunta a la nube quién es, canjea el código si hace falta y entra si no hay nada que decidir. */
  async function continuar(correo: string | null) {
    let e = await consultarEntrada(backend(), correo);
    if (e.estado === "sin_hacienda" && invitacion.trim()) {
      setEntrada(e); // si el código falla, aquí mismo puede corregirlo
      await aceptarInvitacion(invitacion);
      e = await consultarEntrada(backend(), correo);
    }
    if (e.estado === "listo" && (e.locales === 0 || getCuenta())) return entrar(e, false);
    setEntrada(e);
  }

  async function entrar(e: Extract<Entrada, { estado: "listo" }>, vincular: boolean) {
    await activarCuenta(e.cuenta, { vincular, backend: backend() });
    window.location.reload(); // abre la base de esta cuenta
  }

  const sinSenal = !online && <p className="rounded-xl bg-sol-100 p-3 text-base">Para entrar por primera vez necesitas señal.</p>;
  const campoCodigo = (hint?: string) => (
    <Field label="Código de invitación" htmlFor="invitacion" hint={hint}>
      <input
        id="invitacion"
        autoCapitalize="characters"
        autoComplete="off"
        placeholder="XXXX-XXXX-XXXX"
        value={invitacion}
        onChange={(e) => setInvitacion(e.target.value)}
        className={inputClass}
      />
    </Field>
  );

  if (!ready) return null;

  if (!sessionEmail) {
    return (
      <section className="flex flex-col gap-3 tarjeta p-4">
        {sinSenal}
        {quien === null ? (
          <>
            <p className="text-base">Entra para guardar una copia en la nube y trabajar con tu hacienda.</p>
            <Button Icon={Tractor} onClick={() => setQuien("dueno")}>
              Soy el dueño
            </Button>
            <Button variant="secundario" Icon={HardHat} onClick={() => setQuien("empleado")}>
              Soy empleado
            </Button>
          </>
        ) : (
          <>
            <p className="text-base">
              {quien === "dueno"
                ? "Escribe tu correo. Te llega un código de 6 números para entrar."
                : "Escribe el código que te dio el dueño y tu correo. Al correo te llega otro código, de 6 números, para entrar."}
            </p>
            {quien === "empleado" && campoCodigo("Si ya te uniste antes, déjalo vacío.")}
            <LoginForm busy={busy} online={online} run={run} onDone={continuar} />
            {error}
            <Button
              variant="suave"
              Icon={ArrowLeft}
              disabled={busy}
              onClick={() => {
                setInvitacion("");
                setQuien(null);
              }}
            >
              Volver
            </Button>
          </>
        )}
      </section>
    );
  }

  const listo = entrada?.estado === "listo" ? entrada : null;
  return (
    <section className="flex flex-col gap-3 tarjeta p-4">
      <p className="text-base">
        Entraste como <strong>{sessionEmail}</strong>
      </p>
      {sinSenal}
      {listo?.cuenta.rol === "empleado" ? (
        <>
          <p className="rounded-xl bg-sol-100 p-3 text-base">
            Este teléfono tiene {registros(listo.locales)} de antes. No se suben a la hacienda ni se borran: los verás otra vez al cerrar sesión.
          </p>
          <Button disabled={busy} onClick={() => run(() => entrar(listo, false))}>
            Entrar a {listo.cuenta.hacienda ?? "la hacienda"}
          </Button>
        </>
      ) : entrada?.estado === "sin_hacienda" ? (
        <>
          <p className="text-base">Este correo todavía no está en ninguna hacienda.</p>
          {campoCodigo("Lo crea el dueño en Respaldo, Empleados.")}
          <Button disabled={busy || !online || !invitacion.trim()} onClick={() => run(() => continuar(sessionEmail))}>
            Unirme como empleado
          </Button>
          <p className="text-sm text-tenue">
            ¿Eres el dueño? Las haciendas no se crean desde la app: quien la instaló debe activar tu correo. Después vuelve y toca Comprobar.
          </p>
          <Button variant="secundario" disabled={busy || !online} onClick={() => run(() => continuar(sessionEmail))}>
            Comprobar
          </Button>
        </>
      ) : entrada?.estado === "desactivado" ? (
        <p className="rounded-xl bg-alerta-100 p-3 text-base font-semibold text-alerta-900">El dueño desactivó tu acceso.</p>
      ) : (
        <Button disabled={busy || !online} onClick={() => run(() => continuar(sessionEmail))}>
          {busy ? "Entrando…" : "Continuar"}
        </Button>
      )}
      {!(listo?.cuenta.rol === "dueno") && error}
      <Button
        variant="suave"
        Icon={LogOut}
        disabled={busy}
        onClick={() =>
          run(async () => {
            await signOut();
            setEntrada(null);
            setQuien(null);
            setInvitacion("");
          })
        }
      >
        Usar otro correo
      </Button>

      {/* Primera vez del dueño en un teléfono con datos: se pregunta siempre, nunca se vincula solo */}
      <Sheet open={listo?.cuenta.rol === "dueno"} title="Datos sin respaldo" onClose={() => !busy && setEntrada(null)}>
        {listo && (
          <>
            <p className="text-base">
              Este teléfono tiene <strong>{registros(listo.locales)}</strong> de antes de entrar, sin copia en la nube. ¿Son de{" "}
              <strong>{listo.cuenta.hacienda ?? "tu hacienda"}</strong>?
            </p>
            <p className="text-base">Si los vinculas, se suben y tus empleados también los verán, menos los precios y gastos.</p>
            {error}
            <Button Icon={Link2} disabled={busy || !online} onClick={() => run(() => entrar(listo, true))}>
              {busy ? "Un momento…" : "Sí, vincularlos"}
            </Button>
            <Button variant="secundario" disabled={busy} onClick={() => run(() => entrar(listo, false))}>
              No, dejarlos aparte
            </Button>
            <p className="text-sm text-tenue">Si los dejas aparte no se borran. Puedes vincularlos después en Respaldo.</p>
          </>
        )}
      </Sheet>
    </section>
  );
}

/** Correo y código de 6 números. `fijo` = solo ese correo (para renovar la sesión). */
export function LoginForm({
  busy,
  online,
  run,
  onDone,
  fijo,
}: {
  busy: boolean;
  online: boolean;
  run: Run;
  onDone: (email: string) => Promise<void>;
  fijo?: string | null;
}) {
  const [email, setEmail] = useState(fijo ?? "");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"correo" | "codigo">("correo");
  // Verificación anti-robots, solo si está configurada (NEXT_PUBLIC_TURNSTILE_SITE_KEY)
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [casilla, setCasilla] = useState(0);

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
        {TURNSTILE_SITE_KEY && online && <Turnstile key={casilla} siteKey={TURNSTILE_SITE_KEY} onToken={setCaptcha} />}
        <Button
          Icon={Mail}
          disabled={busy || !email.includes("@") || !online || (!!TURNSTILE_SITE_KEY && !captcha)}
          onClick={() =>
            run(async () => {
              try {
                await sendLoginCode(email, captcha);
                setStep("codigo");
              } finally {
                // Cada token sirve una vez: si hay que pedir otro código, casilla nueva
                setCaptcha(null);
                setCasilla((n) => n + 1);
              }
            })
          }
        >
          Enviar código
        </Button>
      </>
    );
  }
  return (
    <>
      <Field label="Código del correo" htmlFor="codigo" hint={`Revisa el correo ${email}`}>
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
