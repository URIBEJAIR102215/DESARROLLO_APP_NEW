import { Scale } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Peso IA · Mi Ganado" };

export default function PesoPage() {
  return (
    <AppShell title="Peso IA">
      <ComingSoon Icon={Scale} phase={4}>
        Aquí vas a estimar el peso con 2 fotos y una vara de referencia. Mientras tanto, el peso de báscula se anota
        en la ficha de cada animal.
      </ComingSoon>
    </AppShell>
  );
}
