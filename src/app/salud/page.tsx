import { HeartPulse } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Salud · Mi Ganado" };

export default function SaludPage() {
  return (
    <AppShell title="Salud">
      <ComingSoon Icon={HeartPulse} phase={3}>
        Aquí vas a registrar desparasitaciones, vacunas, vitaminas y tratamientos, uno por uno o en grupo, con el
        próximo control que tú definas.
      </ComingSoon>
    </AppShell>
  );
}
