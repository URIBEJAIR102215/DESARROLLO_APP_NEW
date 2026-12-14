"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<SyncRunResult | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const pending = useLiveQuery(() => getPendingSummary(), [], EMPTY);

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
