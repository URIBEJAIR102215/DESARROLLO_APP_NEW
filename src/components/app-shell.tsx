import { BottomNav } from "./bottom-nav";
import { SyncIndicator } from "./sync-indicator";

/** Marco de cada pantalla: título arriba con el indicador de señal, barra inferior abajo. */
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
    <>
      <header className="sticky top-0 z-30 border-b-2 border-pasto-900/15 bg-cal/95 backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-2 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2">
            {action}
            <h1 className="truncate text-2xl font-bold">{title}</h1>
          </div>
          <SyncIndicator />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-5 px-4 pb-28 pt-4">{children}</main>
      <BottomNav />
    </>
  );
}
