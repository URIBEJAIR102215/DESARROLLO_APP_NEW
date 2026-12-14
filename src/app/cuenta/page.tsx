"use client";

import { ArrowLeft, CloudUpload, LogOut, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { SyncPanel } from "@/components/sync-panel";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { sendLoginCode, signOut, useSessionEmail, verifyLoginCode } from "@/lib/sync/auth";
import { isSupabaseConfigured } from "@/lib/sync/supabase-client";

/** Respaldo en la nube: estado de la sincronización e inicio de sesión. */
export default function CuentaPage() {
  const { online, pending, syncing, syncNow, lastSyncAt } = useSync();
  const { email: sessionEmail, ready } = useSessionEmail();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"correo" | "codigo">("correo");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Algo falló");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Respaldo"
      action={
        <Link href="/" aria-label="Volver" className="grid size-12 shrink-0 place-items-center rounded-full bg-white">
          <ArrowLeft aria-hidden className="size-7" strokeWidth={2.5} />
        </Link>
      }
    >
      <section className="flex flex-col gap-2 rounded-2xl bg-white p-4 text-lg">
        <p>
          Señal: <strong>{online ? "con internet" : "sin internet"}</strong>
        </p>
        <p>
          Por subir: <strong>{pending.records}</strong> registros y <strong>{pending.photos}</strong> fotos
          {pending.errors > 0 && <span className="font-bold text-alerta-700"> ({pending.errors} con error)</span>}
        </p>
        {lastSyncAt && <p>Última subida: {lastSyncAt.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit" })}</p>}
        <Button Icon={CloudUpload} onClick={() => void syncNow()} disabled={!online || syncing || !sessionEmail}>
          {syncing ? "Subiendo…" : "Subir ahora"}
        </Button>
      </section>

      <SyncPanel />

      {!isSupabaseConfigured() ? (
        <p className="rounded-2xl bg-sol-100 p-4 text-lg">
          La nube todavía no está conectada (faltan las llaves de Supabase en <code>.env.local</code>). Todo se guarda
          en este teléfono sin problema.
        </p>
      ) : !ready ? null : sessionEmail ? (
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-4">
          <p className="text-lg">
            Respaldando como <strong>{sessionEmail}</strong>
          </p>
          <Button variant="secundario" Icon={LogOut} onClick={() => run(signOut)}>
            Cerrar sesión
          </Button>
        </section>
      ) : (
        <section className="flex flex-col gap-3 rounded-2xl bg-white p-4">
          <p className="text-lg">Entra con tu correo para guardar una copia en la nube. Te llega un código de 6 números.</p>
          {step === "correo" ? (
            <>
              <Field label="Correo" htmlFor="correo">
                <input id="correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
              </Field>
              <Button
                Icon={Mail}
                disabled={busy || !email.includes("@") || !online}
                onClick={() => run(async () => { await sendLoginCode(email); setStep("codigo"); })}
              >
                Enviar código
              </Button>
            </>
          ) : (
            <>
              <Field label="Código" htmlFor="codigo" hint={`Revisa el correo ${email}`}>
                <input
                  id="codigo"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className={`${inputClass} text-center text-3xl tracking-[0.4em]`}
                />
              </Field>
              <Button disabled={busy || code.length < 6} onClick={() => run(async () => { await verifyLoginCode(email, code); await syncNow(); })}>
                Entrar
              </Button>
              <Button variant="suave" onClick={() => setStep("correo")}>
                Cambiar correo
              </Button>
            </>
          )}
          {msg && <p className="text-lg font-bold text-alerta-700">{msg}</p>}
        </section>
      )}
    </AppShell>
  );
}
