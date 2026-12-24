"use client";

import { Copy, Share2, UserPlus, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Section } from "@/components/ficha/section";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import {
  cambiarActivo,
  crearInvitacion,
  listarEmpleados,
  listarInvitaciones,
  revocarInvitacion,
  type Empleado,
  type Invitacion,
  type InvitacionNueva,
} from "@/lib/sync/empleados";

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric" });
const texto = (e: unknown) => (e instanceof Error ? e.message : "Algo falló");
const enlace = "inline-flex min-h-12 shrink-0 items-center px-2 text-base font-semibold disabled:text-tenue";

async function leer() {
  const [empleados, invitaciones] = await Promise.all([listarEmpleados(), listarInvitaciones()]);
  return { empleados, invitaciones };
}

/** Solo para el dueño con cuenta. Todo esto vive en la nube: necesita señal. */
export function EmpleadosPanel() {
  const { online } = useSync();
  const [lista, setLista] = useState<{ empleados: Empleado[]; invitaciones: Invitacion[] } | null>(null);
  const [invitar, setInvitar] = useState(false);
  const [nombre, setNombre] = useState("");
  const [nueva, setNueva] = useState<(InvitacionNueva & { nombre: string }) | null>(null);
  const [quitar, setQuitar] = useState<Empleado | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (online) leer().then(setLista, (e) => setError(texto(e)));
  }, [online]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setLista(await leer());
    } catch (e) {
      setError(texto(e));
    } finally {
      setBusy(false);
    }
  }

  const mensaje = nueva
    ? `${nueva.nombre}, entra a Mi Ganado en ${window.location.origin}, toca "Es mi primera vez" y "Soy colaborador", escribe tu correo, crea tu contraseña y, cuando te lo pida, escribe este código: ${nueva.codigo}. Sirve una sola vez y vence el ${fecha(nueva.vence_at)}.`
    : "";

  const aviso = error && (
    <p role="alert" className="text-base font-semibold text-alerta-700">
      {error}
    </p>
  );

  return (
    <Section title="Colaboradores" Icon={Users}>
      {!online && <p className="rounded-xl bg-sol-100 p-3 text-base">Necesitas señal para ver y cambiar a tus colaboradores.</p>}
      {!invitar && !quitar && aviso}
      {online && !lista && !error && <p className="text-base text-tenue">Cargando…</p>}
      {lista && lista.empleados.length === 0 && <p className="text-base">Todavía no tienes colaboradores. Crea un código y envíaselo.</p>}
      {lista && lista.empleados.length > 0 && (
        <ul aria-label="Lista de colaboradores" className="divide-y divide-linea">
          {lista.empleados.map((e) => (
            <li key={e.user_id} className="flex min-h-16 items-center justify-between gap-2 py-1">
              <span className="min-w-0">
                <span className="block truncate text-base font-semibold">{e.nombre ?? "Colaborador sin nombre"}</span>
                <span className={`block text-sm ${e.activo ? "text-tenue" : "font-semibold text-alerta-700"}`}>
                  {e.activo ? `Activo desde el ${fecha(e.created_at)}` : "Desactivado"}
                </span>
              </span>
              <button
                type="button"
                disabled={busy || !online}
                aria-label={`${e.activo ? "Desactivar" : "Activar"} a ${e.nombre ?? "colaborador"}`}
                onClick={() => {
                  setError(null);
                  if (e.activo) setQuitar(e);
                  else void run(() => cambiarActivo(e.user_id, true));
                }}
                className={`${enlace} ${e.activo ? "text-alerta-700" : "text-pasto-700"}`}
              >
                {e.activo ? "Desactivar" : "Activar"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {lista && lista.empleados.length > 0 && (
        <p className="text-sm text-tenue">Si un colaborador cambia de teléfono no necesita otro código: entra con su cédula o correo y su contraseña.</p>
      )}
      {lista && lista.invitaciones.length > 0 && (
        <div>
          <p className="text-base font-semibold">Códigos sin usar</p>
          <ul aria-label="Códigos sin usar" className="divide-y divide-linea">
            {lista.invitaciones.map((i) => (
              <li key={i.id} className="flex min-h-14 items-center justify-between gap-2">
                <span className="min-w-0 truncate text-base">
                  {i.nombre ?? "Sin nombre"}, <span className="text-tenue">vence el {fecha(i.vence_at)}</span>
                </span>
                <button
                  type="button"
                  disabled={busy || !online}
                  aria-label={`Anular el código de ${i.nombre ?? "colaborador"}`}
                  onClick={() => void run(() => revocarInvitacion(i.id))}
                  className={`${enlace} text-alerta-700`}
                >
                  Anular
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button
        Icon={UserPlus}
        disabled={busy || !online}
        onClick={() => {
          setNombre("");
          setNueva(null);
          setCopiado(false);
          setError(null);
          setInvitar(true);
        }}
      >
        Invitar colaborador
      </Button>

      <Sheet open={invitar} title="Invitar colaborador" onClose={() => setInvitar(false)}>
        {nueva ? (
          <>
            <p className="text-base">
              Código para <strong>{nueva.nombre}</strong>:
            </p>
            <p data-testid="codigo" className="select-all rounded-2xl bg-pasto-100 p-4 text-center text-2xl font-bold tracking-wider text-pasto-900">
              {nueva.codigo}
            </p>
            <p className="rounded-xl bg-sol-100 p-3 text-base">
              Cópialo ahora: <strong>no se vuelve a mostrar</strong>. Sirve una sola vez y vence el {fecha(nueva.vence_at)}.
            </p>
            {typeof navigator.share === "function" && (
              <Button Icon={Share2} onClick={() => void navigator.share({ text: mensaje }).catch(() => {})}>
                Enviar
              </Button>
            )}
            <Button
              variant="secundario"
              Icon={Copy}
              onClick={() =>
                navigator.clipboard.writeText(mensaje).then(
                  () => setCopiado(true),
                  () => setError("No se pudo copiar. Anota el código."),
                )
              }
            >
              {copiado ? "Copiado" : "Copiar mensaje"}
            </Button>
            {aviso}
          </>
        ) : (
          <>
            <p className="text-base">Tu colaborador podrá ver y registrar animales, salud, peso y litros de leche. No verá precios ni gastos.</p>
            <Field label="Nombre del colaborador" htmlFor="nempleado">
              <input id="nempleado" value={nombre} onChange={(e) => setNombre(e.target.value)} className={inputClass} autoComplete="off" />
            </Field>
            {aviso}
            <Button
              disabled={busy || !online || !nombre.trim()}
              onClick={() => run(async () => setNueva({ ...(await crearInvitacion(nombre)), nombre: nombre.trim() }))}
            >
              {busy ? "Creando…" : "Crear código"}
            </Button>
          </>
        )}
      </Sheet>

      <Sheet open={quitar !== null} title={`Desactivar a ${quitar?.nombre ?? "colaborador"}`} onClose={() => setQuitar(null)}>
        <p className="text-base">
          Ya no podrá subir ni bajar datos, y la app se le bloquea cuando su teléfono tenga señal. Lo que registró se conserva y puedes activarlo otra
          vez.
        </p>
        {aviso}
        <Button
          variant="peligro"
          disabled={busy || !online}
          onClick={() =>
            run(async () => {
              await cambiarActivo(quitar!.user_id, false);
              setQuitar(null);
            })
          }
        >
          Desactivar
        </Button>
      </Sheet>
    </Section>
  );
}
