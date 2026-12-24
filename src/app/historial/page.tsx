"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useSync } from "@/components/sync-provider";
import { Button } from "@/components/ui/button";
import { useCuenta } from "@/lib/auth/session";
import { CAMBIOS_POR_PAGINA, describir, leerHistorial, leerPersonas, type Cambio } from "@/lib/sync/historial";

const ACCION: Record<Cambio["accion"], string> = { creo: "registró", cambio: "cambió", borro: "eliminó" };
const cuando = (iso: string) =>
  new Date(iso).toLocaleString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Quién cambió qué. Vive en la nube y solo lo ve el dueño. Con ?animal= muestra solo ese animal. */
function Historial() {
  const animalId = useSearchParams().get("animal");
  const { online } = useSync();
  const cuenta = useCuenta();
  const [lista, setLista] = useState<Cambio[] | null>(null);
  const [personas, setPersonas] = useState(new Map<string, string>());
  const [hayMas, setHayMas] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const puede = cuenta?.rol === "dueno";

  useEffect(() => {
    if (!online || !puede) return;
    let vigente = true;
    Promise.all([leerHistorial({ animalId }), leerPersonas()]).then(
      ([cambios, p]) => {
        if (!vigente) return;
        setLista(cambios);
        setPersonas(p);
        setHayMas(cambios.length === CAMBIOS_POR_PAGINA);
        setError(null);
      },
      (e: unknown) => vigente && setError(e instanceof Error ? e.message : "Algo falló"),
    );
    return () => {
      vigente = false;
    };
  }, [online, puede, animalId]);

  async function verMas() {
    setBusy(true);
    setError(null);
    try {
      const mas = await leerHistorial({ animalId, antesDe: lista!.at(-1)!.id });
      setLista([...lista!, ...mas]);
      setHayMas(mas.length === CAMBIOS_POR_PAGINA);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Algo falló");
    } finally {
      setBusy(false);
    }
  }

  const quien = (id: string | null) => (!id ? "La nube" : id === cuenta?.user_id ? "Tú" : (personas.get(id) ?? "Una cuenta borrada"));
  const verbo = (c: Cambio) => (c.user_id && c.user_id === cuenta?.user_id ? { creo: "registraste", cambio: "cambiaste", borro: "eliminaste" }[c.accion] : ACCION[c.accion]);

  return (
    <AppShell
      title="Historial"
      action={
        <Link href={animalId ? `/ganado/ficha?id=${animalId}` : "/cuenta"} aria-label="Volver" className="boton-redondo">
          <ArrowLeft aria-hidden className="size-6" strokeWidth={2.25} />
        </Link>
      }
    >
      {!puede ? (
        <p className="tarjeta p-4 text-base">El historial de cambios se guarda en la nube y solo lo ve el dueño con su cuenta.</p>
      ) : (
        <>
          {!online && <p className="rounded-xl bg-sol-100 p-3 text-base">Necesitas señal para ver el historial.</p>}
          {error && (
            <p role="alert" className="text-base font-semibold text-alerta-700">
              {error}
            </p>
          )}
          {online && !lista && !error && <p className="text-base text-tenue">Cargando…</p>}
          {lista?.length === 0 && <p className="tarjeta p-4 text-base">Todavía no hay cambios anotados.</p>}
          {lista && lista.length > 0 && (
            <ul aria-label="Cambios" className="tarjeta divide-y divide-linea px-4">
              {lista.map((c) => {
                const { titulo, detalle } = describir(c);
                return (
                  <li key={c.id} className="flex flex-col gap-0.5 py-3 text-base">
                    <p className="font-semibold">{titulo}</p>
                    {detalle.map((d) => (
                      <p key={d} className="break-words">
                        {d}
                      </p>
                    ))}
                    <p className="text-tenue">
                      {quien(c.user_id)} {verbo(c)}, {cuando(c.hecho_at)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
          {hayMas && (
            <Button variant="secundario" disabled={busy || !online} onClick={() => void verMas()}>
              {busy ? "Cargando…" : "Ver más"}
            </Button>
          )}
        </>
      )}
    </AppShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Historial />
    </Suspense>
  );
}
