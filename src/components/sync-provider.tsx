"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { limpiarRestos } from "@/lib/auth/access";
import { useCuenta } from "@/lib/auth/session";
import { getPendingSummary } from "@/lib/db/repository";
import { createSupabaseBackend } from "@/lib/sync/supabase-backend";
import { runSync, type SyncRunResult } from "@/lib/sync/sync-engine";

interface SyncContextValue {
  online: boolean;
  syncing: boolean;
  pending: { total: number; records: number; photos: number; errors: number };
  lastResult: SyncRunResult | null;
  lastSyncAt: Date | null;
  syncNow: () => Promise<void>;
}

const EMPTY = { total: 0, records: 0, photos: 0, errors: 0 };
const SyncContext = createContext<SyncContextValue | null>(null);

/** Reintento automático mientras haya pendientes y señal (cada 60 s). */
const AUTO_SYNC_MS = 60_000;
/** Con una cuenta, cada cuánto se buscan cambios de los demás aunque no haya nada por subir. */
const AUTO_PULL_MS = 5 * 60_000;

/** true si los datos de este teléfono quedan protegidos de la limpieza automática del navegador. */
export async function pedirGuardadoPermanente() {
  const s = typeof navigator !== "undefined" ? navigator.storage : undefined;
  if (!s?.persist) return false;
  try {
    return (await s.persisted?.()) || (await s.persist());
  } catch {
    return false;
  }
}

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<SyncRunResult | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const pending = useLiveQuery(() => getPendingSummary(), [], EMPTY);

  const userId = useCuenta()?.user_id ?? null;

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await runSync(createSupabaseBackend());
      setLastResult(result);
      if (result.state === "ok") setLastSyncAt(new Date());
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    const goOnline = () => {
      update();
      void syncNow(); // apenas vuelve la señal, sube lo pendiente
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", update);
    };
  }, [syncNow]);

  // Pide que el navegador no borre los datos del teléfono aunque falte espacio.
  // El navegador decide (en iPhone suele aceptarlo si la app está en la pantalla de inicio).
  const hayDatos = Boolean(userId) || pending.total > 0;
  useEffect(() => {
    if (hayDatos) void pedirGuardadoPermanente();
  }, [hayDatos]);

  // Si otra pestaña cambia de cuenta, esta se recarga para no mostrar datos de la anterior
  useEffect(() => {
    void limpiarRestos().catch(() => {});
    const alCambiar = (e: StorageEvent) => {
      const usuario = (t: string | null) => {
        try {
          return t ? (JSON.parse(t) as { user_id: string }).user_id : null;
        } catch {
          return null;
        }
      };
      if (e.key === "mi-ganado:cuenta" && usuario(e.oldValue) !== usuario(e.newValue)) window.location.reload();
    };
    window.addEventListener("storage", alCambiar);
    return () => window.removeEventListener("storage", alCambiar);
  }, []);

  // Con cuenta: revisa el acceso y baja lo nuevo al abrir, al volver a la app y cada 5 minutos
  useEffect(() => {
    if (!online || !userId) return;
    const alVolver = () => document.visibilityState === "visible" && void syncNow();
    const first = setTimeout(() => void syncNow(), 1500);
    const timer = setInterval(() => void syncNow(), AUTO_PULL_MS);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [online, userId, syncNow]);

  useEffect(() => {
    if (!online || pending.total === 0) return;
    const first = setTimeout(() => void syncNow(), 1500);
    const timer = setInterval(() => void syncNow(), AUTO_SYNC_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [online, pending.total, syncNow]);

  const value = useMemo(
    () => ({ online, syncing, pending, lastResult, lastSyncAt, syncNow }),
    [online, syncing, pending, lastResult, lastSyncAt, syncNow],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync() {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error("useSync debe usarse dentro de <SyncProvider>");
  return ctx;
}
