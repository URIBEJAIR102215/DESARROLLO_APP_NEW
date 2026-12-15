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
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-pasto-900 bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map(({ href, label, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-base font-bold transition-colors active:scale-[0.97] ${
                  active ? "bg-pasto-700 text-white" : "text-tinta"
                }`}
              >
                <Icon aria-hidden className="size-7" strokeWidth={active ? 2.75 : 2.25} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
