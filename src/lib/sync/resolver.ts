/**
 * El dueño aprueba o rechaza una solicitud de baja. Lo decide la nube en un
 * solo paso (estado + animal), por eso necesita señal.
 */
import { getCuenta, getRol } from "@/lib/auth/session";
import { quitarAnimal, tablasDeAnimal } from "@/lib/db/borrar";
import { getDB, type GanaderiaDB } from "@/lib/db/dexie";
import { enqueue } from "@/lib/db/repository";
import { resolverEnNube } from "./empleados";
import { createSupabaseBackend } from "./supabase-backend";
import { runSync, type SyncRunResult } from "./sync-engine";

export interface Respuesta {
  aprobar: boolean;
  nota?: string | null;
}

interface Nube {
  sincronizar: () => Promise<SyncRunResult>;
  resolver: typeof resolverEnNube;
}

const NUBE: Nube = { sincronizar: () => runSync(createSupabaseBackend()), resolver: resolverEnNube };

/** Devuelve "ya_resuelta" si otra persona (u otro teléfono) respondió antes. */
export async function resolverSolicitud(
  id: string,
  { aprobar, nota }: Respuesta,
  db: GanaderiaDB = getDB(),
  nube: Nube = NUBE,
): Promise<"ok" | "ya_resuelta"> {
  if (getRol() !== "dueno") throw new Error("Solo el dueño puede responder solicitudes.");
  const conCuenta = getCuenta() !== null;

  if (conCuenta) {
    // Primero se sube lo pendiente: una edición atrasada del animal no debe deshacer la baja
    const r = await nube.sincronizar();
    if (r.state === "sin_internet") throw new Error("Necesitas señal para responder.");
    if (r.state === "error") throw new Error(`La nube respondió con un error: ${r.message}`);
    if (r.state !== "ok") throw new Error("Revisa tu sesión en Respaldo y vuelve a intentar.");
  }
  const s = await db.solicitudes_baja.get(id);
  if (!s || s.estado !== "pendiente") return "ya_resuelta";
  const animal = s.animal_id ? await db.animals.get(s.animal_id) : undefined;
  if (aprobar && !animal) throw new Error("El animal ya no existe: rechaza la solicitud.");
  if (aprobar && s.motivo !== "error_registro" && animal!.status !== "activo")
    throw new Error("El animal ya estaba dado de baja: rechaza la solicitud.");
  if (conCuenta) {
    if (animal && (await db.sync_queue.where("[table+record_id]").equals(["animals", animal.id]).count()))
      throw new Error(`${animal.name} tiene cambios que no se pudieron subir. Revísalos en Respaldo.`);
    await nube.resolver(id, aprobar, nota);
  }

  // Lo mismo aquí, para que se vea al instante. La próxima descarga lo confirma.
  await db.transaction("rw", tablasDeAnimal(db), async () => {
    await db.solicitudes_baja.update(id, {
      estado: aprobar ? "aprobada" : "rechazada",
      nota_dueno: nota?.trim() || null,
      resuelta_at: new Date().toISOString(),
    });
    if (!aprobar || !animal) return;
    if (s.motivo === "error_registro") {
      await quitarAnimal(db, animal.id);
      if (!conCuenta) await enqueue(db, "delete", "animals", animal.id);
      return;
    }
    await db.animals.update(animal.id, {
      status: s.motivo === "venta" ? "vendido" : "fallecido",
      status_date: s.fecha,
      motivo_baja: s.nota?.trim() || s.motivo,
    });
    if (!conCuenta) await enqueue(db, "upsert", "animals", animal.id);
  });
  return "ok";
}
