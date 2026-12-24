"use client";

import { ArrowLeft, HardHat, KeyRound, Link2, LogIn, LogOut, Mail, Tractor, UserPlus, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { activarCuenta, consultarEntrada, type Entrada } from "@/lib/auth/access";
import { validarClave, validarDatos } from "@/lib/auth/cedula";
import { nombreHacienda } from "@/lib/auth/hacienda";
import { getCuenta, guardarSuperadmin, type Rol } from "@/lib/auth/session";
import {
  aceptarInvitacion,
  CedulaNoGuardada,
  entrarConClave,
  guardarDatosAcceso,
  misDatosAcceso,
  sendLoginCode,
  signOut,
  TURNSTILE_SITE_KEY,
  useSessionEmail,
  verifyLoginCode,
  type DatosAcceso,
} from "@/lib/sync/auth";
import { getSupabase } from "@/lib/sync/supabase-client";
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
  /** Un doble toque muy rápido llega antes de que el botón se apague */
  const enCurso = useRef(false);
  async function run(fn: () => Promise<void>) {
    if (enCurso.current) return;
    enCurso.current = true;
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Algo falló");
    } finally {
      enCurso.current = false;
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

/** Acción secundaria como texto: así en cada pantalla hay un solo botón verde. */
export function Enlace({ Icon, className = "text-pasto-700", children, ...rest }: { Icon?: LucideIcon } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-14 items-center justify-center gap-2 self-center rounded-xl px-4 text-base font-semibold active:bg-pasto-100 disabled:text-tenue ${className}`}
      {...rest}
    >
      {Icon && <Icon aria-hidden className="size-5 shrink-0" strokeWidth={2.25} />}
      {children}
    </button>
  );
}
const Titulo = ({ children }: { children: React.ReactNode }) => <h2 className="text-xl font-bold">{children}</h2>;

/** Lo que la persona dijo ser. El rol de verdad lo pone la nube. */
type Quien = Rol | "admin";

/**
 * Entrar a una hacienda. Todos entran con cédula o correo y su contraseña. El código al
 * correo es solo para la primera vez o si la olvidaron. El código de invitación se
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
  /** Cómo quiere entrar: con su contraseña, es nuevo, o pide un código para crear otra */
  const [modo, setModo] = useState<"clave" | "nuevo" | "codigo">("clave");
  /** Le falta crear (o quiere cambiar) su contraseña: lo que ya tiene guardado */
  const [datos, setDatos] = useState<DatosAcceso | null>(null);
  /** Ya se le avisó que su correo tiene el otro rol, y siguió */
  const [avisado, setAvisado] = useState(false);

  /** Pregunta a la nube quién es, canjea el código si hace falta y entra si no hay nada que decidir. */
  async function continuar(correo: string | null, paso: { cambiarClave?: boolean; sinPreguntar?: boolean } = {}) {
    let e = await consultarEntrada(backend(), correo);
    if (!paso.sinPreguntar && (e.estado === "listo" || e.estado === "sin_hacienda")) {
      const d = await misDatosAcceso();
      if (paso.cambiarClave || !d.tiene_clave) {
        setEntrada(e);
        return setDatos(d);
      }
    }
    setDatos(null);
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
    const inicio = quien === null && modo === "clave";
    return (
      <>
        <section className="flex flex-col gap-3 tarjeta p-4">
          {sinSenal}
          {inicio ? (
            <>
              <Titulo>Entra a tu cuenta</Titulo>
              <ClaveForm busy={busy} online={online} run={run} onDone={(correo) => continuar(correo, { sinPreguntar: true })} />
              {error}
              <Enlace disabled={busy} onClick={() => setModo("codigo")}>
                Olvidé o no tengo contraseña
              </Enlace>
            </>
          ) : quien === null && modo === "codigo" ? (
            <>
              <Titulo>Crea tu contraseña</Titulo>
              <p className="text-base">Escribe tu correo. Te llega un código y con él creas tu contraseña. Tus datos no se borran.</p>
              <LoginForm busy={busy} online={online} run={run} onDone={(correo) => continuar(correo, { cambiarClave: true })} />
              {error}
              <Enlace Icon={ArrowLeft} disabled={busy} onClick={() => setModo("clave")}>
                Volver
              </Enlace>
            </>
          ) : quien === null ? (
            <>
              <Titulo>¿Cómo vas a usar Mi Ganado?</Titulo>
              <Button Icon={Tractor} onClick={() => setQuien("dueno")}>
                Soy el dueño
              </Button>
              <Button Icon={HardHat} onClick={() => setQuien("empleado")}>
                Soy colaborador
              </Button>
              <Enlace Icon={ArrowLeft} onClick={() => setModo("clave")}>
                Volver
              </Enlace>
            </>
          ) : (
            <>
              <Titulo>{quien === "admin" ? "Entrar como administrador" : quien === "dueno" ? "Cuenta de dueño" : "Cuenta de colaborador"}</Titulo>
              <p className="text-base">
                Escribe tu correo{quien === "admin" && " de administrador"}. Te llega un código para {quien === "admin" ? "entrar" : "comprobar que es tuyo"}.
                {quien !== "admin" && " Después creas tu contraseña y ya no necesitas más códigos."}
                {quien === "empleado" && " Al final te pedimos el código que te dio el dueño."}
              </p>
              <LoginForm busy={busy} online={online} run={run} onDone={continuar} />
              {error}
              <Enlace Icon={ArrowLeft} disabled={busy} onClick={() => setQuien(null)}>
                Volver
              </Enlace>
            </>
          )}
        </section>
        {inicio && (
          <>
            <Button variant="secundario" Icon={UserPlus} disabled={busy} onClick={() => setModo("nuevo")}>
              Es mi primera vez
            </Button>
            <Enlace className="text-tenue" disabled={busy} onClick={() => setQuien("admin")}>
              Entrar como administrador
            </Enlace>
          </>
        )}
      </>
    );
  }

  if (datos)
    return (
      <section className="flex flex-col gap-3 tarjeta p-4">
        <DatosForm
          email={sessionEmail}
          cedula={datos.cedula}
          busy={busy}
          online={online}
          run={run}
          onDone={() => continuar(sessionEmail, { sinPreguntar: true })}
          // Quien ya estaba en una hacienda no se queda afuera por esto
          onDespues={entrada?.estado === "listo" ? () => continuar(sessionEmail, { sinPreguntar: true }) : undefined}
        />
        {error}
      </section>
    );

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
                hint="Te lo da el dueño y se escribe una sola vez. Después entras con tu cédula o correo y tu contraseña, en cualquier teléfono."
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
      <Enlace
        Icon={LogOut}
        disabled={busy}
        onClick={() =>
          run(async () => {
            await signOut();
            setEntrada(null);
            setAvisado(false);
            setQuien(null);
            setModo("clave");
            setDatos(null);
            setInvitacion("");
          })
        }
      >
        Usar otro correo
      </Enlace>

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

/**
 * Casilla anti-robots, solo si está configurada. Cada token sirve una vez: `usar` lo gasta y
 * pide otra. Si la persona toca el botón antes de que la casilla termine, `usar` la espera.
 */
function useCasilla(online: boolean) {
  const token = useRef<string | null>(null);
  const [n, setN] = useState(0);
  return {
    casilla: TURNSTILE_SITE_KEY && online && <Turnstile key={n} siteKey={TURNSTILE_SITE_KEY} onToken={(t) => void (token.current = t)} />,
    async usar(fn: (captcha: string | null) => Promise<void>) {
      for (let i = 0; TURNSTILE_SITE_KEY && !token.current; i++) {
        if (i === 50) throw new Error("Falta la casilla de verificación. Márcala si te lo pide y toca el botón otra vez.");
        await new Promise((ok) => setTimeout(ok, 200));
      }
      try {
        await fn(token.current);
      } finally {
        token.current = null;
        setN((x) => x + 1);
      }
    },
  };
}

/** Cédula o correo y contraseña. `fijo` = solo ese correo (para renovar la sesión). */
export function ClaveForm({
  busy,
  online,
  run,
  onDone,
  fijo,
}: {
  busy: boolean;
  online: boolean;
  run: Run;
  onDone: (email: string | null) => Promise<void>;
  fijo?: string | null;
}) {
  const [usuario, setUsuario] = useState(fijo ?? "");
  const [clave, setClave] = useState("");
  const { casilla, usar } = useCasilla(online);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          // El botón siempre se ve verde: si falta algo, se dice qué
          if (!usuario.trim()) throw new Error("Escribe tu cédula o tu correo.");
          if (!clave) throw new Error("Escribe tu contraseña.");
          await usar((captcha) => entrarConClave(usuario, clave, captcha));
          await onDone((await getSupabase()?.auth.getSession())?.data.session?.user.email ?? null);
        });
      }}
    >
      <Field label={fijo ? "Correo" : "Cédula o correo"} htmlFor="usuario">
        <input
          id="usuario"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={!!fijo}
          value={usuario}
          onChange={(e) => setUsuario(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Contraseña" htmlFor="clave">
        <input id="clave" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} className={inputClass} />
      </Field>
      {casilla}
      <Button type="submit" Icon={LogIn} disabled={busy || !online}>
        {busy ? "Entrando…" : "Entrar"}
      </Button>
    </form>
  );
}

/** Crear la contraseña y guardar la cédula, justo después de comprobar el correo. */
export function DatosForm({
  email,
  cedula: inicial,
  busy,
  online,
  run,
  onDone,
  onDespues,
}: {
  email: string | null;
  cedula: string | null;
  busy: boolean;
  online: boolean;
  run: Run;
  onDone: () => Promise<void>;
  onDespues?: () => Promise<void>;
}) {
  const [cedula, setCedula] = useState(inicial ?? "");
  const [clave, setClave] = useState("");
  const [repetida, setRepetida] = useState("");
  /** La nube no aceptó esa cédula: puede corregirla o seguir solo con su correo */
  const [sinCedula, setSinCedula] = useState(false);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          try {
            await guardarDatosAcceso(validarDatos(cedula, clave, repetida), clave);
          } catch (e) {
            setSinCedula(e instanceof CedulaNoGuardada);
            throw e;
          }
          await onDone();
        });
      }}
    >
      <Titulo>Crea tu contraseña</Titulo>
      <p className="text-base">
        Desde ahora entras con tu cédula o tu correo y esta contraseña. Si tienes la app abierta en otro teléfono, ahí te la va a pedir; lo que
        registraste no se borra.
      </p>
      {/* Para que el teléfono ofrezca guardar la contraseña con este correo */}
      <input type="email" autoComplete="username" value={email ?? ""} readOnly hidden />
      <Field label="Cédula" htmlFor="cedula" hint="Solo se usa para entrar. No la ven el dueño, los colaboradores ni el administrador.">
        <input id="cedula" inputMode="numeric" autoComplete="off" maxLength={13} value={cedula} onChange={(e) => setCedula(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Contraseña nueva" htmlFor="clave-nueva" hint="Mínimo 8 letras o números.">
        <input id="clave-nueva" type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} className={inputClass} />
      </Field>
      <Field label="Repite la contraseña" htmlFor="clave-repetida">
        <input id="clave-repetida" type="password" autoComplete="new-password" value={repetida} onChange={(e) => setRepetida(e.target.value)} className={inputClass} />
      </Field>
      <Button type="submit" Icon={KeyRound} disabled={busy || !online}>
        {busy ? "Guardando…" : "Guardar y entrar"}
      </Button>
      {sinCedula && (
        <Enlace
          Icon={Mail}
          disabled={busy || !online}
          onClick={() =>
            run(async () => {
              validarClave(clave, repetida);
              await guardarDatosAcceso(null, clave);
              await onDone();
            })
          }
        >
          Seguir solo con mi correo
        </Enlace>
      )}
      {onDespues && (
        <Enlace disabled={busy || !online} onClick={() => run(onDespues)}>
          Dejarlo para después
        </Enlace>
      )}
    </form>
  );
}

/** Correo y código que llega al correo. `fijo` = solo ese correo (para renovar la sesión). */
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
  const { casilla, usar } = useCasilla(online);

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
        {casilla}
        <Button
          Icon={Mail}
          disabled={busy || !online}
          onClick={() =>
            run(async () => {
              if (!email.includes("@")) throw new Error("Escribe tu correo completo.");
              await usar((captcha) => sendLoginCode(email, captcha));
              setStep("codigo");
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
      <Button
        disabled={busy}
        onClick={() =>
          run(async () => {
            if (code.length < 6) throw new Error("Escribe el código completo que te llegó al correo.");
            await verifyLoginCode(email, code);
            await onDone(email.trim());
          })
        }
      >
        Entrar
      </Button>
      <Enlace disabled={busy} onClick={() => setStep("correo")}>
        {fijo ? "Pedir otro código" : "Cambiar correo"}
      </Enlace>
    </>
  );
}
