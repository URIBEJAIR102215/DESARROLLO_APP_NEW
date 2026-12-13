import type { LucideIcon } from "lucide-react";

/** Aviso honesto para una pestaña que todavía no se construye (sin botones falsos). */
export function ComingSoon({ Icon, phase, children }: { Icon: LucideIcon; phase: number; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed border-pasto-900/40 bg-white p-6 text-center">
      <Icon aria-hidden className="size-16 text-pasto-700" strokeWidth={2} />
      <p className="text-2xl font-bold">Llega en la Fase {phase}</p>
      <div className="text-lg">{children}</div>
    </div>
  );
}
