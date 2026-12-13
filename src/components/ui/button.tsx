import Link from "next/link";
import type { LucideIcon } from "lucide-react";

type Variant = "primario" | "secundario" | "peligro" | "suave";

const STYLES: Record<Variant, string> = {
  primario: "bg-pasto-700 text-white border-pasto-900",
  secundario: "bg-white text-tinta border-pasto-900",
  peligro: "bg-alerta-700 text-white border-alerta-900",
  suave: "bg-pasto-100 text-pasto-900 border-transparent",
};

const BASE =
  "inline-flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 px-5 text-lg font-bold transition-transform active:scale-[0.97] disabled:opacity-50 disabled:active:scale-100";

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
      {Icon && <Icon aria-hidden className="size-6 shrink-0" strokeWidth={2.5} />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "primario", Icon, className = "", children }: Common & { href: string }) {
  return (
    <Link href={href} className={`${BASE} ${STYLES[variant]} ${className}`}>
      {Icon && <Icon aria-hidden className="size-6 shrink-0" strokeWidth={2.5} />}
      {children}
    </Link>
  );
}
