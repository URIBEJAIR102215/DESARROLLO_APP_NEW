"use client";

import { CalendarDays, Check, House, Inbox, LogOut, Mail, MailCheck, Pause, RefreshCw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { guardarSuperadmin, useSuperadmin } from "@/lib/auth/session";
import { signOut } from "@/lib/sync/auth";
import {
  borrarCorreos,
  borrarFotosEliminadas,
  eliminarHacienda,
  leerTodo,
  mismoNombre,
  resolverSolicitud,
  suspenderHacienda,
  type DatosAdmin,
  type HaciendaResumen,
  type SolicitudRecibida,
} from "@/lib/sync/superadmin";
import { backend, useAccion } from "./access-panel";
import { cuantos, Dato, Estado, fecha, Letrero, Pestanas, TarjetaHacienda, Telefono, Vacio } from "./admin-piezas";
import { CerrarOtras } from "./cerrar-otras";

type Vista = "solicitudes" | "haciendas" | "correos";
/** Lo que se está por confirmar en la hoja de abajo */
type Paso =
  | { que: "aceptar" | "rechazar"; s: SolicitudRecibida }
  | { que: "suspender" | "eliminar"; h: HaciendaResumen }
  | { que: "borrar"; ids: string[] };

const TITULO: Record<Paso["que"], string> = {
  aceptar: "Aceptar solicitud",
  rechazar: "Rechazar solicitud",
  suspender: "Suspender hacienda",
  eliminar: "Eliminar hacienda",
  borrar: "Borrar correos sin uso",
};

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
  /** Nombre de la hacienda que hay que escribir para poder eliminarla */
  const [escrito, setEscrito] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    // La sesión venció o se cerró en otra pestaña: vuelve a la pantalla de entrada
    if ((await backend().getUserId()) !== admin?.user_id) return guardarSuperadmin(null);
    setDatos(await leerTodo());
    // Si al eliminar una hacienda se cortó la señal, aquí se terminan de borrar sus fotos
    void borrarFotosEliminadas().catch(() => {});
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
    setEscrito("");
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
          <h1 className="text-3xl font-extrabold">Administrador</h1>
          <p className="truncate text-base text-tenue">{admin?.email}</p>
        </div>
        <button type="button" aria-label="Actualizar" disabled={bloqueado} onClick={() => void run(cargar)} className="boton-redondo">
          <RefreshCw aria-hidden className={`size-6 ${busy ? "animate-spin" : ""}`} strokeWidth={2.25} />
        </button>
      </header>

      <Pestanas<Vista>
        value={vista}
        onChange={(v) => {
          setAviso(null);
          setVista(v);
        }}
        options={[
          { value: "solicitudes", label: "Solicitudes", total: datos ? pendientes.length : null, atencion: pendientes.length > 0 },
          { value: "haciendas", label: "Haciendas", total: datos?.haciendas.length ?? null },
          { value: "correos", label: "Correos", total: datos?.correos.length ?? null },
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
          <section className="flex flex-col gap-3">
            <h2 className="text-xl font-bold">Por responder</h2>
            {pendientes.length === 0 ? (
              <Vacio Icon={Inbox} titulo="No hay solicitudes nuevas">
                Cuando alguien pida ser dueño, sale aquí.
              </Vacio>
            ) : (
              <ul aria-label="Solicitudes por responder" className="flex flex-col gap-4">
                {pendientes.map((s) => (
                  <li key={s.id} className="flex flex-col gap-3 tarjeta p-4">
                    <Letrero nombre={s.hacienda} persona={s.nombre} />
                    <div className="flex flex-col gap-2">
                      <Dato Icon={Mail}>{s.correo}</Dato>
                      <Dato Icon={CalendarDays}>Enviada el {fecha(s.enviada_at)}</Dato>
                      <Telefono numero={s.telefono} />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        variant="secundario"
                        Icon={X}
                        className="px-3"
                        disabled={bloqueado}
                        aria-label={`Rechazar ${s.hacienda}`}
                        onClick={() => abrir({ que: "rechazar", s })}
                      >
                        Rechazar
                      </Button>
                      <Button Icon={Check} className="px-3" disabled={bloqueado} aria-label={`Aceptar ${s.hacienda}`} onClick={() => abrir({ que: "aceptar", s })}>
                        Aceptar
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {respondidas.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">Últimas respondidas</h2>
              <ul aria-label="Solicitudes respondidas" className="divide-y divide-linea tarjeta px-4">
                {respondidas.map((s) => (
                  <li key={s.id} className="flex flex-col gap-1 py-3 wrap-anywhere">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-base font-bold">{s.hacienda}</p>
                      <Estado tono={s.estado === "aprobada" ? "bien" : "mal"}>{s.estado === "aprobada" ? "Aceptada" : "Rechazada"}</Estado>
                    </div>
                    <p className="text-sm text-tenue">
                      {s.nombre}, {s.correo}
                      {s.resuelta_at && `, ${fecha(s.resuelta_at)}`}
                    </p>
                    {s.motivo && <p className="text-sm">Motivo: {s.motivo}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {datos && vista === "haciendas" &&
        (datos.haciendas.length === 0 ? (
          <Vacio Icon={House} titulo="Todavía no hay haciendas">
            Se crean al aceptar una solicitud.
          </Vacio>
        ) : (
          <ul aria-label="Haciendas" className="flex flex-col gap-4">
            {datos.haciendas.map((h) => (
              <TarjetaHacienda
                key={h.id}
                h={h}
                bloqueado={bloqueado}
                onSuspender={() => abrir({ que: "suspender", h })}
                onEliminar={() => abrir({ que: "eliminar", h })}
                onReactivar={() =>
                  void hacer(async () => {
                    await suspenderHacienda(h.id, false);
                    return `${h.nombre} está activa otra vez.`;
                  })
                }
              />
            ))}
          </ul>
        ))}

      {datos && vista === "correos" && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-bold">Correos sin uso</h2>
          <p className="text-base text-tenue">
            Salen los que pidieron un código hace más de 1 día y nunca lo escribieron, y los que entraron pero llevan 7 días sin hacienda ni solicitud
            pendiente.
          </p>
          {datos.correos.length === 0 ? (
            <Vacio Icon={MailCheck} titulo="No hay nada que limpiar" />
          ) : (
            <>
              <ul aria-label="Correos sin uso" className="divide-y divide-linea tarjeta px-4">
                {datos.correos.map((c) => (
                  <li key={c.id} className="flex items-start gap-3 py-3">
                    <Mail aria-hidden className="mt-0.5 size-5 shrink-0 text-tenue" strokeWidth={2} />
                    <div className="min-w-0 wrap-anywhere">
                      <p className="text-base font-semibold leading-snug">{c.correo}</p>
                      <p className="text-sm text-tenue">
                        {c.confirmado ? "Entró, pero no tiene hacienda" : "Nunca escribió el código"}, desde el {fecha(c.creado_at)}
                      </p>
                    </div>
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
        </section>
      )}

      {/* La cuenta del administrador, aparte de lo que se revisa arriba */}
      <div className="mt-auto flex flex-col gap-3 border-t border-linea pt-5">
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
      </div>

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
        {paso?.que === "eliminar" && (
          <>
            <div className="flex flex-col gap-2 rounded-xl bg-alerta-100 p-4 text-base text-alerta-900">
              <p className="font-bold">Esto no se puede deshacer y no hay copia para recuperarlo.</p>
              <p>
                Se borra <strong>{paso.h.nombre}</strong> con todos sus animales, salud, pesos, leche, gastos, historial y fotos. También las cuentas del dueño
                y de sus colaboradores.
              </p>
            </div>
            <p className="text-base">
              Lo que sus teléfonos tengan sin subir ya no se podrá guardar. Si solo quieres cortarles el acceso por un tiempo, usa Suspender.
            </p>
            <Field label={`Escribe ${paso.h.nombre} para confirmar`} htmlFor="confirmar-nombre">
              <input
                id="confirmar-nombre"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={escrito}
                onChange={(e) => setEscrito(e.target.value)}
                className={inputClass}
              />
            </Field>
            {error}
            <Button
              variant="peligro"
              Icon={Trash2}
              disabled={bloqueado || !mismoNombre(escrito, paso.h.nombre)}
              onClick={() =>
                hacer(async () => {
                  const completo = await eliminarHacienda(paso.h, escrito);
                  return completo
                    ? `${paso.h.nombre} se eliminó con todo lo suyo.`
                    : `${paso.h.nombre} se eliminó. Faltan algunas fotos: se terminan de borrar al volver a abrir este panel con señal.`;
                })
              }
            >
              {busy ? "Eliminando…" : "Eliminar para siempre"}
            </Button>
            <Button variant="secundario" disabled={busy} onClick={() => setPaso(null)}>
              Cancelar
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
