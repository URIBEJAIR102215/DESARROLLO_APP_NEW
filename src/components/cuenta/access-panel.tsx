"use client";

import { ArrowLeft, HardHat, Link2, LogOut, Mail, Tractor } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { activarCuenta, consultarEntrada, type Entrada } from "@/lib/auth/access";
import { nombreHacienda } from "@/lib/auth/hacienda";
import { getCuenta, guardarSuperadmin, type Rol } from "@/lib/auth/session";
import { aceptarInvitacion, sendLoginCode, signOut, TURNSTILE_SITE_KEY, useSessionEmail, verifyLoginCode } from "@/lib/sync/auth";
import { createSupabaseBackend } from "@/lib/sync/supabase-backend";
import { SolicitudHacienda } from "./solicitud-hacienda";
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
/** Lo que la persona dijo ser. El rol de verdad lo pone la nube. */
type Quien = Rol | "admin";

/**
 * Entrar a una hacienda. Todos entran con su correo; el código de invitación se
 * pide solo si ese correo todavía no está en ninguna hacienda. Para ser dueño se
 * manda una solicitud que acepta el superadmin, y cada correo tiene un solo rol: lo pone la
 * nube, no el botón que se tocó.
 */
export function AccessPanel() {
  const { online } = useSync();
  const { email: sessionEmail, ready } = useSessionEmail();
  const { run, busy, error } = useAccion();
  const [quien, setQuien] = useState<Quien | null>(null);
  const [invitacion, setInvitacion] = useState("");
  const [entrada, setEntrada] = useState<Entrada | null>(null);
  /** Ya se le avisó que su correo tiene el otro rol, y siguió */
  const [avisado, setAvisado] = useState(false);

  /** Pregunta a la nube quién es, canjea el código si hace falta y entra si no hay nada que decidir. */
  async function continuar(correo: string | null) {
    let e = await consultarEntrada(backend(), correo);
    if (e.estado === "sin_hacienda" && invitacion.trim()) {
      setEntrada(e); // si el código falla, aquí mismo puede corregirlo
      await aceptarInvitacion(invitacion);
      e = await consultarEntrada(backend(), correo);
    }
    if (e.estado === "superadmin") return guardarSuperadmin(e.admin); // AccessGate abre su panel
    const otroRol = e.estado === "listo" && quien !== null && quien !== e.cuenta.rol;
    if (e.estado === "listo" && !otroRol && (e.locales === 0 || getCuenta())) return entrar(e, false);
    setEntrada(e);
  }

  async function entrar(e: Extract<Entrada, { estado: "listo" }>, vincular: boolean) {
    await activarCuenta(e.cuenta, { vincular, backend: backend() });
    window.location.reload(); // abre la base de esta cuenta
  }

  const sinSenal = !online && <p className="rounded-xl bg-sol-100 p-3 text-base">Para entrar por primera vez necesitas señal.</p>;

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
              Soy colaborador
            </Button>
            <button
              type="button"
              onClick={() => setQuien("admin")}
              className="min-h-14 self-center px-4 text-base text-tenue underline underline-offset-4"
            >
              Entrar como administrador
            </button>
          </>
        ) : (
          <>
            <p className="text-base">
              Escribe tu correo{quien === "admin" && " de administrador"}. Te llega un código de 6 números para entrar.
              {quien === "empleado" && " Si es tu primera vez, después te pedimos el código que te dio el dueño."}
            </p>
            <LoginForm busy={busy} online={online} run={run} onDone={continuar} />
            {error}
            <Button variant="suave" Icon={ArrowLeft} disabled={busy} onClick={() => setQuien(null)}>
              Volver
            </Button>
          </>
        )}
      </section>
    );
  }

  const listo = entrada?.estado === "listo" ? entrada : null;
  const rol = listo?.cuenta.rol;
  const otroRol = !!rol && quien !== null && quien !== rol;
  const preguntarDatos = rol === "dueno" && (!otroRol || avisado);
  const hacienda = nombreHacienda(listo?.cuenta.hacienda) ?? "la hacienda";
  return (
    <section className="flex flex-col gap-3 tarjeta p-4">
      <p className="text-base">
        Entraste como <strong>{sessionEmail}</strong>
      </p>
      {sinSenal}
      {listo ? (
        <>
          {otroRol && (
            <p role="alert" className="rounded-xl bg-sol-100 p-3 text-base">
              {quien === "admin" ? (
                <>
                  Este correo no es de administrador. Está registrado como <strong>{rol === "empleado" ? "colaborador" : "dueño"}</strong> de {hacienda}.
                </>
              ) : rol === "empleado" ? (
                <>
                  Este correo está registrado como <strong>colaborador</strong> de {hacienda}. No puede entrar como dueño.
                </>
              ) : (
                <>
                  Este correo es del <strong>dueño</strong> de {hacienda}. No puede entrar como colaborador.
                </>
              )}
            </p>
          )}
          {rol === "empleado" && listo.locales > 0 && (
            <p className="rounded-xl bg-sol-100 p-3 text-base">
              Este teléfono tiene {registros(listo.locales)} de antes. No se suben a la hacienda ni se borran: quedan guardados aparte en este teléfono.
            </p>
          )}
          <Button
            disabled={busy}
            onClick={() => (rol === "dueno" && listo.locales > 0 ? setAvisado(true) : void run(() => entrar(listo, false)))}
          >
            {otroRol ? `Entrar como ${rol === "empleado" ? "colaborador" : "dueño"}` : `Entrar a ${hacienda}`}
          </Button>
        </>
      ) : entrada?.estado === "sin_hacienda" && quien === "admin" ? (
        <p role="alert" className="rounded-xl bg-sol-100 p-3 text-base">
          Este correo no es de administrador. Para volver a empezar, toca Usar otro correo.
        </p>
      ) : entrada?.estado === "sin_hacienda" ? (
        <>
          {!(quien !== "empleado" && entrada.solicitud) && <p className="text-base">Este correo todavía no está en ninguna hacienda.</p>}
          {/* Quien ya mandó una solicitud ve cómo va, aunque vuelva a abrir la app */}
          {(quien === "dueno" || (quien === null && entrada.solicitud)) && (
            <SolicitudHacienda solicitud={entrada.solicitud} onCambio={() => continuar(sessionEmail)} />
          )}
          {(quien === "empleado" || (quien === null && !entrada.solicitud)) && (
            <>
              <Field
                label="Código de invitación"
                htmlFor="invitacion"
                hint="Te lo da el dueño y se escribe una sola vez. Después entras solo con tu correo, en cualquier teléfono."
              >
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
              <Button disabled={busy || !online || !invitacion.trim()} onClick={() => run(() => continuar(sessionEmail))}>
                Unirme como colaborador
              </Button>
            </>
          )}
          {quien === "dueno" || (quien === null && entrada.solicitud) ? (
            <Button variant="secundario" Icon={HardHat} disabled={busy} onClick={() => setQuien("empleado")}>
              Soy colaborador y tengo un código
            </Button>
          ) : (
            <Button variant="secundario" Icon={Tractor} disabled={busy} onClick={() => setQuien("dueno")}>
              Soy el dueño
            </Button>
          )}
        </>
      ) : entrada?.estado === "suspendida" ? (
        <p className="rounded-xl bg-alerta-100 p-3 text-base font-semibold text-alerta-900">
          {nombreHacienda(entrada.hacienda) ?? "Tu hacienda"} está suspendida. Los datos no se borraron: siguen guardados y vuelven cuando se reactive.
        </p>
      ) : entrada?.estado === "desactivado" ? (
        <p className="rounded-xl bg-alerta-100 p-3 text-base font-semibold text-alerta-900">El dueño desactivó tu acceso.</p>
      ) : (
        <Button disabled={busy || !online} onClick={() => run(() => continuar(sessionEmail))}>
          {busy ? "Entrando…" : "Continuar"}
        </Button>
      )}
      {!preguntarDatos && error}
      <Button
        variant="suave"
        Icon={LogOut}
        disabled={busy}
        onClick={() =>
          run(async () => {
            await signOut();
            setEntrada(null);
            setAvisado(false);
            setQuien(null);
            setInvitacion("");
          })
        }
      >
        Usar otro correo
      </Button>

      {/* Primera vez del dueño en un teléfono con datos: se pregunta siempre, nunca se vincula solo */}
      <Sheet
        open={preguntarDatos}
        title="Datos sin respaldo"
        onClose={() => {
          if (busy) return;
          setEntrada(null);
          setAvisado(false);
        }}
      >
        {listo && (
          <>
            <p className="text-base">
              Este teléfono tiene <strong>{registros(listo.locales)}</strong> de antes de entrar, sin copia en la nube. ¿Son de{" "}
              <strong>{nombreHacienda(listo.cuenta.hacienda) ?? "tu hacienda"}</strong>?
            </p>
            <p className="text-base">Si los vinculas, se suben y tus colaboradores también los verán, menos los precios y gastos.</p>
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
