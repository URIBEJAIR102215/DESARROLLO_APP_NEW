import { AvisoPrivado } from "./aviso-privado";
import { BottomNav } from "./bottom-nav";
import { ClientOnly } from "./client-only";
import { SyncIndicator } from "./sync-indicator";

/**
 * Marco de cada pantalla: título arriba con el indicador de señal, barra inferior abajo.
 * Todo vive en una sola columna centrada (max-w-md); en escritorio queda fondo neutro a los lados.
 */
export function AppShell({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col bg-cal">
      <header className="sticky top-0 z-30 border-b border-linea bg-cal/95 backdrop-blur pt-[env(safe-area-inset-top)]">
        {/* Alto fijo: con o sin botón de volver, y con títulos de dos líneas, mide lo mismo */}
        <div className="flex h-17 items-center justify-between gap-2 px-4">
          <div className="flex min-w-0 items-center gap-2">
            {action}
            <h1 className="line-clamp-2 text-2xl max-[359px]:text-lg font-extrabold leading-[1.1]">{title}</h1>
          </div>
          <SyncIndicator />
        </div>
      </header>
      <main className="flex w-full flex-1 flex-col gap-5 px-4 pb-28 pt-4">
        {/* El contenido depende de la fecha de hoy y de los datos del teléfono: se dibuja allá */}
        <ClientOnly fallback={<p className="text-base text-tenue">Cargando…</p>}>
          <AvisoPrivado />
          {children}
        </ClientOnly>
      </main>
      <BottomNav />
    </div>
  );
}
