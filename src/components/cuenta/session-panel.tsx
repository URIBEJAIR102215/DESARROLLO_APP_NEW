"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { KeyRound, Link2, LogOut } from "lucide-react";
import { useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { activarCuenta, cerrarSesion, consultarEntrada, contarLocales, revisarPendientes, type Pendientes } from "@/lib/auth/access";
import { nombreHacienda } from "@/lib/auth/hacienda";
import { rolDevHabilitado, setRolDev, useCuenta, useRol, type Cuenta, type Rol } from "@/lib/auth/session";
import { misDatosAcceso, type DatosAcceso } from "@/lib/sync/auth";
import { isSupabaseConfigured } from "@/lib/sync/supabase-client";
import { CerrarOtras } from "./cerrar-otras";
import { backend, ClaveForm, DatosForm, LoginForm, registros, useAccion } from "./access-panel";
import { CambiarNombreHacienda } from "./nombre-hacienda";

const ROL_LABEL: Record<Rol, string> = { dueno: "Dueño", empleado: "Colaborador" };

/** Sesión del teléfono: con qué cuenta se trabaja y cerrar sesión. Para entrar está AccessGate. */
export function SessionPanel() {
  const cuenta = useCuenta();
  if (!isSupabaseConfigured()) {
    return (
      <>
        <p className="rounded-2xl bg-sol-100 p-4 text-base">
          La nube todavía no está conectada (faltan las llaves de Supabase en <code>.env.local</code>). Todo se guarda
          en este teléfono sin problema. Para invitar colaboradores hace falta la nube.
        </p>
        {rolDevHabilitado() && <RolDev />}
      </>
    );
  }
  return cuenta && <Sesion cuenta={cuenta} />;
}

function Sesion({ cuenta }: { cuenta: Cuenta }) {
  const { online, lastResult, syncNow } = useSync();
  const { run, busy, error } = useAccion();
  const hacienda = nombreHacienda(cuenta.hacienda);
  /** Entrar con un código en vez de la contraseña: al renovar la sesión o para crear otra */
  const [conCodigo, setConCodigo] = useState(false);
  const [datos, setDatos] = useState<DatosAcceso | null>(null);
  const [salida, setSalida] = useState<Pendientes | null>(null);
  const locales = useLiveQuery(() => contarLocales(), [cuenta.user_id], 0);
  // La sesión venció: se entra otra vez con el mismo correo, sin perder nada
  const vencida = cuenta.sesion_cerrada || (online && lastResult?.state === "sin_sesion");

  const salir = (perderPendientes: boolean) =>
    run(async () => {
      await cerrarSesion({ perderPendientes });
      window.location.reload();
    });

  async function trasCodigo() {
    setDatos(await misDatosAcceso());
  }

  async function renovar(correo: string | null) {
    const e = await consultarEntrada(backend(), correo);
    if (e.estado === "listo") {
      await activarCuenta(e.cuenta, { vincular: false, backend: backend() });
      window.location.reload();
    } else await syncNow(); // sin acceso: la sincronización lo deja marcado
  }

  return (
    <section className="acceso flex flex-col gap-3 tarjeta p-4">
      <p className="text-base">
        Respaldando como <strong>{cuenta.email}</strong>
        <br />
        {ROL_LABEL[cuenta.rol]}
        {hacienda && <> de {hacienda}</>}
      </p>
      {cuenta.rol === "dueno" && cuenta.activo && !vencida && !conCodigo && <CambiarNombreHacienda />}
      {vencida && !conCodigo && (
        <>
          <p className="rounded-xl bg-sol-100 p-3 text-base">
            Tu sesión se cerró. Entra otra vez: lo que registraste sigue aquí.{!online && " Necesitas señal."}
          </p>
          <ClaveForm busy={busy} online={online} run={run} fijo={cuenta.email} onDone={renovar} />
        </>
      )}
      {conCodigo && !datos && (
        <>
          <p className="text-base">Te enviamos un código a tu correo. Con él creas tu contraseña.</p>
          <LoginForm busy={busy} online={online} run={run} fijo={cuenta.email} onDone={trasCodigo} />
        </>
      )}
      {datos && (
        <DatosForm
          email={cuenta.email}
          cedula={datos.cedula}
          busy={busy}
          online={online}
          run={run}
          onDone={() => renovar(cuenta.email)}
          onDespues={() => renovar(cuenta.email)}
        />
      )}
      {!datos && (vencida || cuenta.activo) && (
        <Button variant="secundario" Icon={KeyRound} disabled={busy || !online} onClick={() => setConCodigo(!conCodigo)}>
          {conCodigo ? "Volver" : vencida ? "Olvidé o no tengo contraseña" : "Crear o cambiar contraseña"}
        </Button>
      )}
      {locales > 0 && !vencida && cuenta.rol === "dueno" && cuenta.activo && (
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
      {!vencida && cuenta.activo && (
        <CerrarOtras>
          <p className="text-base">
            Tu cuenta se cierra en todos los teléfonos menos en este. En el perdido, la app se bloquea apenas tenga internet y para abrirla hace falta tu
            contraseña o el código que llega a tu correo.
          </p>
          <p className="text-base text-tenue">
            Si ese teléfono nunca vuelve a tener internet, la app no se entera: ahí lo protege su clave de pantalla.
            {cuenta.rol === "dueno" && " Si el teléfono es de un colaborador, desactívalo en Colaboradores."}
          </p>
        </CerrarOtras>
      )}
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
          Faltan por subir <strong>{salida?.records}</strong> registros y <strong>{salida?.photos}</strong> fotos. Si cierras sesión ahora,{" "}
          <strong>se pierden para siempre</strong>.
        </p>
        <Button onClick={() => setSalida(null)}>No cerrar todavía</Button>
        <Button variant="peligro" disabled={busy} onClick={() => void salir(true)}>
          Cerrar sesión y perderlos
        </Button>
      </Sheet>
    </section>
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
          { value: "empleado", label: "Colaborador" },
        ]}
      />
      <p className="text-sm text-tenue">Cambia lo que se ve. No borra nada.</p>
    </section>
  );
}
