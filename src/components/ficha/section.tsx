import type { LucideIcon } from "lucide-react";

/** Bloque de la ficha con título, ícono y una acción opcional a la derecha. */
export function Section({
  title,
  Icon,
  action,
  children,
}: {
  title: string;
  Icon: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 tarjeta p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Icon aria-hidden className="size-5.5 text-pasto-500" strokeWidth={2.25} />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Botón pequeño (pero ≥48 px) para la esquina de cada sección. */
export function SectionButton({ onClick, children, Icon }: { onClick: () => void; children: React.ReactNode; Icon?: LucideIcon }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-12 items-center gap-1.5 rounded-xl bg-pasto-100 px-3.5 text-sm font-semibold text-pasto-900 active:scale-[0.97]"
    >
      {Icon && <Icon aria-hidden className="size-5" strokeWidth={2.75} />}
      {children}
    </button>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-tenue">{children}</p>;
}
