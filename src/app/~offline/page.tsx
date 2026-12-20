import { CloudOff } from "lucide-react";
import Link from "next/link";

export const metadata = { title: "Sin internet · Mi Ganado" };

/** Se muestra solo si se abre una página que nunca se guardó en el teléfono. */
export default function OfflinePage() {
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <CloudOff aria-hidden className="size-16 text-tierra-700" strokeWidth={2} />
      <h1 className="text-3xl font-bold">Sin internet</h1>
      <p className="text-lg">
        Esta pantalla todavía no está guardada en el teléfono. Tus registros siguen a salvo y se subirán cuando
        vuelva la señal.
      </p>
      <Link href="/" className="min-h-13 rounded-2xl bg-pasto-700 px-8 py-4 text-base font-semibold text-white">
        Ir al inicio
      </Link>
    </main>
  );
}
