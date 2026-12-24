"use client";

import { Check, House, Inbox, LogOut, MailX, Pause, Phone, Play, RefreshCw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Section } from "@/components/ficha/section";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Choice, Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { guardarSuperadmin, useSuperadmin } from "@/lib/auth/session";
import { signOut } from "@/lib/sync/auth";
import {
  borrarCorreos,
  leerTodo,
  resolverSolicitud,
  suspenderHacienda,
  type DatosAdmin,
  type HaciendaResumen,
  type SolicitudRecibida,
} from "@/lib/sync/superadmin";
import { backend, useAccion } from "./access-panel";
import { CerrarOtras } from "./cerrar-otras";

type Vista = "solicitudes" | "haciendas" | "correos";
/** Lo que se está por confirmar en la hoja de abajo */
type Paso =
  | { que: "aceptar" | "rechazar"; s: SolicitudRecibida }
  | { que: "suspender"; h: HaciendaResumen }
  | { que: "borrar"; ids: string[] };

const TITULO: Record<Paso["que"], string> = {
  aceptar: "Aceptar solicitud",
  rechazar: "Rechazar solicitud",
  suspender: "Suspender hacienda",
  borrar: "Borrar correos sin uso",
};
const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric" });
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function Telefono({ numero }: { numero: string | null }) {
  if (!numero) return null;
  return (
    <a href={`tel:${numero}`} className="inline-flex min-h-12 items-center gap-1.5 self-start text-base font-semibold text-pasto-700">
      <Phone aria-hidden className="size-5" strokeWidth={2.25} />
      {numero}
    </a>
  );
}

/**
 * Pantalla del superadmin: quién pide ser dueño, qué haciendas hay y qué
 * correos sobran. Todo se lee de la nube cada vez y nada queda en el teléfono.
 */
export function AdminPanel() {
  const admin = useSuperadmin();
  const { online } = useSync();
  const { run, busy, error } = useAccion();
  const [vista, setVista] = useState<Vista>("solicitudes");
  const [datos, setDatos] = useState<DatosAdmin | null>(null);
  const [paso, setPaso] = useState<Paso | null>(null);
  const [motivo, setMotivo] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    // La sesión venció o se cerró en otra pestaña: vuelve a la pantalla de entrada
    if ((await backend().getUserId()) !== admin?.user_id) return guardarSuperadmin(null);
    setDatos(await leerTodo());
  }, [admin?.user_id]);

  useEffect(() => {
    if (!online) return;
    const leer = () => void run(cargar);
    const alVolver = () => document.visibilityState === "visible" && leer();
    const primera = setTimeout(leer, 0);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearTimeout(primera);
      document.removeEventListener("visibilitychange", alVolver);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run cambia en cada dibujo
  }, [online, cargar]);

  const abrir = (p: Paso) => {
    setMotivo("");
    setAviso(null);
    setPaso(p);
  };
  /** Hace el cambio, cierra la hoja, avisa y vuelve a leer. */
  const hacer = (fn: () => Promise<string>) =>
    run(async () => {
      const texto = await fn();
      setPaso(null);
      setAviso(texto);
      await cargar();
    });

  const pendientes = datos?.solicitudes.filter((s) => s.estado === "pendiente") ?? [];
  const respondidas = datos?.solicitudes.filter((s) => s.estado !== "pendiente") ?? [];
  const bloqueado = busy || !online;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 bg-cal px-4 pb-8 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-3xl font-extrabold">Mi Ganado</h1>
          <p className="truncate text-base text-tenue">Superadmin: {admin?.email}</p>
        </div>
        <button type="button" aria-label="Actualizar" disabled={bloqueado} onClick={() => void run(cargar)} className="boton-redondo">
          <RefreshCw aria-hidden className={`size-6 ${busy ? "animate-spin" : ""}`} strokeWidth={2.25} />
        </button>
      </header>

      <Choice<Vista>
        name="Qué ver"
        value={vista}
        onChange={(v) => {
          setAviso(null);
          setVista(v);
        }}
        options={[
          { value: "solicitudes", label: `Solicitudes${pendientes.length ? ` (${pendientes.length})` : ""}` },
          { value: "haciendas", label: "Haciendas" },
          { value: "correos", label: "Correos" },
        ]}
      />

      {!online && <p className="rounded-xl bg-sol-100 p-3 text-base">Necesitas señal para ver y cambiar esto.</p>}
      {aviso && (
        <p role="status" className="rounded-xl bg-pasto-100 p-3 text-base font-semibold text-pasto-900">
          {aviso}
        </p>
      )}
      {!paso && error}
      {!datos && online && !error && <p className="text-base text-tenue">Cargando…</p>}

      {datos && vista === "solicitudes" && (
        <>
          <Section title="Por responder" Icon={Inbox}>
            {pendientes.length === 0 && <p className="text-base">No hay solicitudes nuevas.</p>}
            <ul aria-label="Solicitudes por responder" className="divide-y divide-linea">
              {pendientes.map((s) => (
                <li key={s.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="wrap-anywhere">
                    <p className="text-lg font-bold">{s.hacienda}</p>
                    <p className="text-base">{s.nombre}</p>
                    <p className="text-sm text-tenue">
                      {s.correo}, {fecha(s.enviada_at)}
                    </p>
                  </div>
                  <Telefono numero={s.telefono} />
                  <div className="grid grid-cols-2 gap-2">
                    <Button Icon={Check} disabled={bloqueado} aria-label={`Aceptar ${s.hacienda}`} onClick={() => abrir({ que: "aceptar", s })}>
                      Aceptar
                    </Button>
                    <Button
                      variant="secundario"
                      Icon={X}
                      disabled={bloqueado}
                      aria-label={`Rechazar ${s.hacienda}`}
                      onClick={() => abrir({ que: "rechazar", s })}
                    >
                      Rechazar
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Section>
          {respondidas.length > 0 && (
            <Section title="Últimas respondidas" Icon={Check}>
              <ul aria-label="Solicitudes respondidas" className="divide-y divide-linea">
                {respondidas.map((s) => (
                  <li key={s.id} className="py-2 wrap-anywhere">
                    <p className="text-base font-semibold">
                      {s.hacienda}:{" "}
                      <span className={s.estado === "aprobada" ? "text-pasto-700" : "text-alerta-700"}>
                        {s.estado === "aprobada" ? "aceptada" : "rechazada"}
                      </span>
                    </p>
                    <p className="text-sm text-tenue">
                      {s.nombre}, {s.correo}
                      {s.resuelta_at && `, ${fecha(s.resuelta_at)}`}
                    </p>
                    {s.motivo && <p className="text-sm">Motivo: {s.motivo}</p>}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </>
      )}

      {datos && vista === "haciendas" && (
        <Section title={cuantos(datos.haciendas.length, "hacienda", "haciendas")} Icon={House}>
          <ul aria-label="Haciendas" className="divide-y divide-linea">
            {datos.haciendas.map((h) => (
              <li key={h.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <div className="wrap-anywhere">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-lg font-bold">{h.nombre}</p>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${h.suspendida_at ? "bg-alerta-100 text-alerta-900" : "bg-pasto-100 text-pasto-900"}`}
                    >
                      {h.suspendida_at ? "Suspendida" : "Activa"}
                    </span>
                  </div>
                  <p className="text-base">{h.dueno ?? "Dueño sin nombre"}</p>
                  <p className="text-sm text-tenue">{h.correo ?? "Sin dueño"}</p>
                  <p className="text-sm text-tenue">
                    {cuantos(h.empleados, "colaborador activo", "colaboradores activos")}, desde el {fecha(h.creada_at)}
                  </p>
                </div>
                <Telefono numero={h.telefono} />
                {h.suspendida_at ? (
                  <Button
                    Icon={Play}
                    disabled={bloqueado}
                    aria-label={`Reactivar ${h.nombre}`}
                    onClick={() =>
                      hacer(async () => {
                        await suspenderHacienda(h.id, false);
                        return `${h.nombre} está activa otra vez.`;
                      })
                    }
                  >
                    Reactivar
                  </Button>
                ) : (
                  <Button
                    variant="secundario"
                    Icon={Pause}
                    disabled={bloqueado}
                    aria-label={`Suspender ${h.nombre}`}
                    onClick={() => abrir({ que: "suspender", h })}
                  >
                    Suspender
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {datos && vista === "correos" && (
        <Section title="Correos sin uso" Icon={MailX}>
          <p className="text-base">
            Salen los que pidieron un código hace más de 1 día y nunca lo escribieron, y los que entraron pero llevan 7 días sin hacienda ni solicitud
            pendiente.
          </p>
          {datos.correos.length === 0 ? (
            <p className="text-base font-semibold">No hay nada que limpiar.</p>
          ) : (
            <>
              <ul aria-label="Correos sin uso" className="divide-y divide-linea">
                {datos.correos.map((c) => (
                  <li key={c.id} className="py-2 wrap-anywhere">
                    <p className="text-base font-semibold">{c.correo}</p>
                    <p className="text-sm text-tenue">
                      {c.confirmado ? "Entró, pero no tiene hacienda" : "Nunca escribió el código"}, desde el {fecha(c.creado_at)}
                    </p>
                  </li>
                ))}
              </ul>
              <Button
                variant="peligro"
                Icon={Trash2}
                disabled={bloqueado}
                onClick={() => abrir({ que: "borrar", ids: datos.correos.map((c) => c.id) })}
              >
                Borrar {cuantos(datos.correos.length, "correo", "correos")}
              </Button>
            </>
          )}
        </Section>
      )}

      <CerrarOtras>
        <p className="text-base">Tu cuenta de administrador se cierra en todos los teléfonos menos en este. Para volver a entrar hace falta el código que llega a tu correo.</p>
      </CerrarOtras>
      <Button
        variant="suave"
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
      </Button>

      <Sheet open={paso !== null} title={paso ? TITULO[paso.que] : ""} onClose={() => !busy && setPaso(null)}>
        {paso?.que === "aceptar" && (
          <>
            <p className="text-base">
              Se crea la hacienda <strong>{paso.s.hacienda}</strong> y <strong>{paso.s.nombre}</strong> ({paso.s.correo}) queda como dueño.
            </p>
            {error}
            <Button
              Icon={Check}
              disabled={bloqueado}
              onClick={() =>
                hacer(async () => {
                  await resolverSolicitud(paso.s.id, true);
                  return `${paso.s.hacienda} ya está creada.`;
                })
              }
            >
              {busy ? "Un momento…" : "Crear hacienda"}
            </Button>
          </>
        )}
        {paso?.que === "rechazar" && (
          <>
            <Field label="Motivo" htmlFor="motivo" hint={`${paso.s.nombre} lo va a leer en la app.`}>
              <textarea
                id="motivo"
                rows={3}
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                className={`${inputClass} py-3`}
              />
            </Field>
            {error}
            <Button
              variant="peligro"
              Icon={X}
              disabled={bloqueado || !motivo.trim()}
              onClick={() =>
                hacer(async () => {
                  await resolverSolicitud(paso.s.id, false, motivo);
                  return `Rechazaste la solicitud de ${paso.s.hacienda}.`;
                })
              }
            >
              {busy ? "Un momento…" : "Rechazar"}
            </Button>
          </>
        )}
        {paso?.que === "suspender" && (
          <>
            <p className="text-base">
              Ni el dueño ni los colaboradores de <strong>{paso.h.nombre}</strong> podrán entrar, subir o bajar datos. La app se les bloquea cuando el
              teléfono tenga señal. No se borra nada y puedes reactivarla cuando quieras.
            </p>
            {error}
            <Button
              variant="peligro"
              Icon={Pause}
              disabled={bloqueado}
              onClick={() =>
                hacer(async () => {
                  await suspenderHacienda(paso.h.id, true);
                  return `${paso.h.nombre} quedó suspendida.`;
                })
              }
            >
              {busy ? "Un momento…" : "Suspender"}
            </Button>
          </>
        )}
        {paso?.que === "borrar" && (
          <>
            <p className="text-base">
              Se borran <strong>{cuantos(paso.ids.length, "correo", "correos")}</strong> para siempre. Ninguno es dueño ni colaborador. Si alguien quiere
              volver, pide un código nuevo con su correo.
            </p>
            {error}
            <Button
              variant="peligro"
              Icon={Trash2}
              disabled={bloqueado}
              onClick={() => hacer(async () => `Se borraron ${cuantos(await borrarCorreos(paso.ids), "correo", "correos")}.`)}
            >
              {busy ? "Borrando…" : "Borrar para siempre"}
            </Button>
          </>
        )}
      </Sheet>
    </main>
  );
}
