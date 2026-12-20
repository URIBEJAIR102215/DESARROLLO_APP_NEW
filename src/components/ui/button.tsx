import Link from "next/link";
import type { LucideIcon } from "lucide-react";

type Variant = "primario" | "secundario" | "peligro" | "suave";

const STYLES: Record<Variant, string> = {
  primario: "bg-pasto-700 text-white shadow-sm",
  secundario: "bg-white text-pasto-900 shadow-tarjeta",
  peligro: "bg-alerta-700 text-white shadow-sm",
  suave: "bg-pasto-100 text-pasto-900",
};

const BASE =
  "inline-flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition-transform active:scale-[0.97] disabled:bg-piedra disabled:text-tenue disabled:shadow-none disabled:active:scale-100";

interface Common {
  variant?: Variant;
  Icon?: LucideIcon;
  className?: string;
  children: React.ReactNode;
}

/** Botón grande (≥56 px) para usar con el pulgar. */
export function Button({
  variant = "primario",
  Icon,
  className = "",
  children,
  ...rest
}: Common & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`${BASE} ${STYLES[variant]} ${className}`} {...rest}>
      {Icon && <Icon aria-hidden className="size-5.5 shrink-0" strokeWidth={2.25} />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "primario", Icon, className = "", children }: Common & { href: string }) {
  return (
    <Link href={href} className={`${BASE} ${STYLES[variant]} ${className}`}>
      {Icon && <Icon aria-hidden className="size-5.5 shrink-0" strokeWidth={2.25} />}
      {children}
    </Link>
  );
}
