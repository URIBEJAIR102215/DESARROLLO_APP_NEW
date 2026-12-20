"use client";

import { HeartPulse, House, Milk, PawPrint, Scale } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Inicio", Icon: House },
  { href: "/peso", label: "Peso IA", Icon: Scale },
  { href: "/ganado", label: "Ganado", Icon: PawPrint },
  { href: "/salud", label: "Salud", Icon: HeartPulse },
  { href: "/leche", label: "Leche", Icon: Milk },
] as const;

/** Barra inferior fija con las 5 pestañas. Íconos grandes + palabra corta. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-md border-t border-linea bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="grid grid-cols-5">
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-[0.8rem] transition-transform active:scale-[0.96] ${
                  active ? "font-bold text-pasto-700" : "font-medium text-tenue"
                }`}
              >
                {/* Píldora suave detrás del ícono: marca la pestaña sin pintar todo el bloque */}
                <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${active ? "bg-pasto-200" : ""}`}>
                  <Icon aria-hidden className="size-6" strokeWidth={active ? 2.5 : 2} />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
