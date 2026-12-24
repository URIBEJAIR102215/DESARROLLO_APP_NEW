import { CalendarDays, Mail, Pause, Phone, Play, Trash2, UsersRound, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { HaciendaResumen } from "@/lib/sync/superadmin";

/** Piezas del panel del superadmin: solo cómo se ve. Los cambios se piden en admin-panel.tsx */

export const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric" });
export const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Las tres vistas con su total, en el mismo bloque verde que "Ganado activo" en Inicio. */
export function Pestanas<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; total: number | null; atencion?: boolean }[];
}) {
  return (
    <div role="radiogroup" aria-label="Qué ver" className="grid grid-cols-3 gap-1 rounded-[1.25rem] bg-pasto-700 p-1.5 shadow-sm">
      {options.map((o) => {
        const activa = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={activa}
            onClick={() => onChange(o.value)}
            className={`relative flex min-h-20 min-w-0 flex-col items-start justify-center rounded-2xl px-3 text-left transition-colors focus-visible:outline-white ${
              activa ? "bg-white text-pasto-900" : "text-white active:bg-pasto-900"
            }`}
          >
            <span className="text-3xl font-bold leading-tight tabular-nums">{o.total ?? "…"}</span>
            <span className={`text-sm max-[359px]:text-xs ${activa ? "font-bold" : "font-medium text-pasto-100"}`}>{o.label}</span>
            {o.atencion && <span aria-hidden className="absolute right-3 top-3 size-3 rounded-full bg-sol-500" />}
          </button>
        );
      })}
    </div>
  );
}

/** Dato con su ícono, alineado en columna. */
export function Dato({ Icon, children }: { Icon: LucideIcon; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 text-base leading-snug">
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-tenue" strokeWidth={2} />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}

export function Telefono({ numero }: { numero: string | null }) {
  if (!numero) return null;
  return (
    <a href={`tel:${numero}`} className="-my-1 inline-flex min-h-12 items-center gap-2.5 self-start text-base font-semibold text-pasto-700">
      <Phone aria-hidden className="size-5" strokeWidth={2.25} />
      {numero}
    </a>
  );
}

/** Inicial de la hacienda y su nombre, como el letrero de la entrada. */
export function Letrero({ nombre, persona, apagado = false, children }: { nombre: string; persona: string; apagado?: boolean; children?: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden
        className={`grid size-12 shrink-0 place-items-center rounded-xl text-xl font-extrabold ${apagado ? "bg-piedra text-tenue" : "bg-pasto-100 text-pasto-700"}`}
      >
        {[...nombre.trim()][0]?.toLocaleUpperCase("es") ?? "?"}
      </span>
      {/* Si el nombre es largo o el teléfono angosto, el estado baja a su propia línea */}
      <div className="flex min-w-0 flex-1 flex-wrap items-start gap-2">
        <div className="min-w-0 flex-[1_1_8rem] wrap-anywhere">
          <h3 className="text-xl font-bold leading-tight">{nombre}</h3>
          <p className="text-base leading-snug text-tenue">{persona}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Estado({ tono, children }: { tono: "bien" | "mal"; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-semibold ${
        tono === "bien" ? "bg-pasto-100 text-pasto-900" : "bg-alerta-100 text-alerta-900"
      }`}
    >
      <span aria-hidden className={`size-2 rounded-full ${tono === "bien" ? "bg-pasto-500" : "bg-alerta-500"}`} />
      {children}
    </span>
  );
}

/** Cuando una lista está vacía. */
export function Vacio({ Icon, titulo, children }: { Icon: LucideIcon; titulo: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-[1.125rem] border border-dashed border-borde/60 px-6 py-8 text-center">
      <Icon aria-hidden className="size-9 text-pasto-500" strokeWidth={1.75} />
      <p className="text-lg font-bold">{titulo}</p>
      {children && <p className="text-base text-tenue">{children}</p>}
    </div>
  );
}

const ACCION = "inline-flex min-h-14 items-center justify-center gap-2 px-2 text-base font-semibold transition-colors disabled:text-tenue disabled:opacity-60";

export function TarjetaHacienda({
  h,
  bloqueado,
  onSuspender,
  onReactivar,
  onEliminar,
}: {
  h: HaciendaResumen;
  bloqueado: boolean;
  onSuspender: () => void;
  onReactivar: () => void;
  onEliminar: () => void;
}) {
  const suspendida = Boolean(h.suspendida_at);
  return (
    <li className="overflow-hidden tarjeta">
      <div className="flex flex-col gap-3 p-4">
        <Letrero nombre={h.nombre} persona={h.dueno ?? "Dueño sin nombre"} apagado={suspendida}>
          <Estado tono={suspendida ? "mal" : "bien"}>{suspendida ? "Suspendida" : "Activa"}</Estado>
        </Letrero>
        <div className="flex flex-col gap-2">
          <Dato Icon={Mail}>{h.correo ?? "Sin dueño"}</Dato>
          <Dato Icon={UsersRound}>{cuantos(h.empleados, "colaborador activo", "colaboradores activos")}</Dato>
          <Dato Icon={CalendarDays}>Desde el {fecha(h.creada_at)}</Dato>
          <Telefono numero={h.telefono} />
        </div>
      </div>
      <div className="grid grid-cols-2 divide-x divide-linea border-t border-linea">
        {suspendida ? (
          <button type="button" disabled={bloqueado} aria-label={`Reactivar ${h.nombre}`} onClick={onReactivar} className={`${ACCION} text-pasto-700 active:bg-pasto-100`}>
            <Play aria-hidden className="size-5" strokeWidth={2.25} />
            Reactivar
          </button>
        ) : (
          <button type="button" disabled={bloqueado} aria-label={`Suspender ${h.nombre}`} onClick={onSuspender} className={`${ACCION} text-pasto-900 active:bg-pasto-100`}>
            <Pause aria-hidden className="size-5" strokeWidth={2.25} />
            Suspender
          </button>
        )}
        <button type="button" disabled={bloqueado} aria-label={`Eliminar ${h.nombre}`} onClick={onEliminar} className={`${ACCION} text-alerta-700 active:bg-alerta-100`}>
          <Trash2 aria-hidden className="size-5" strokeWidth={2.25} />
          Eliminar
        </button>
      </div>
    </li>
  );
}

