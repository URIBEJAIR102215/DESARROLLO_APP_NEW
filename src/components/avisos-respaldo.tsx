"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";
import { getDB } from "@/lib/db/dexie";
import { borrarAvisos, leerAvisos } from "@/lib/sync/sync-engine";

/** Desde cuántos días sin subir se avisa. */
export const DIAS_SIN_SUBIR = 3;
const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * Avisos que no deben pasar desapercibidos: datos que llevan días sin subir
 * (el teléfono podría perderlos) y cambios que no quedaron porque otra persona
 * cambió lo mismo después.
 */
export function AvisosRespaldo() {
  const avisos = useLiveQuery(() => leerAvisos(), [], []);
  // Si la app queda abierta varios días, el conteo igual avanza
  const [hora, setHora] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setHora((h) => h + 1), 60 * 60 * 1000);
    return () => clearInterval(t);
  }, []);
  // Días que lleva sin subir lo más viejo de la cola (se calcula al leer la cola, no al pintar)
  const dias = useLiveQuery(async () => {
    const masViejo = (await getDB().sync_queue.orderBy("seq").first())?.created_at;
    return masViejo ? Math.floor((Date.now() - Date.parse(masViejo)) / DIA_MS) : 0;
  }, [hora], 0);

  if (avisos.length === 0 && dias < DIAS_SIN_SUBIR) return null;
  return (
    <div className="flex flex-col gap-3">
      {dias >= DIAS_SIN_SUBIR && (
        <p role="alert" className="rounded-2xl bg-alerta-100 p-4 text-base text-alerta-900">
          Tienes datos sin subir desde hace <strong>{dias} días</strong>. Busca señal y abre la app para respaldarlos: si el teléfono se
          daña o se llena, se pierden.
        </p>
      )}
      {avisos.length > 0 && (
        <section aria-labelledby="conflictos" className="flex flex-col gap-2 rounded-2xl bg-sol-100 p-4 text-base">
          <h2 id="conflictos" className="font-bold">
            Otra persona cambió lo mismo después que tú
          </h2>
          <p>Quedó su versión en:</p>
          <ul className="list-disc pl-5">
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => void borrarAvisos()}
            className="min-h-12 self-start rounded-xl bg-white px-4 font-semibold shadow-tarjeta"
          >
            Entendido
          </button>
        </section>
      )}
    </div>
  );
}
