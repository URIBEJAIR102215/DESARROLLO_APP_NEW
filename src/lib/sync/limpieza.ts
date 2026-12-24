/**
 * Orden de las fotos, una vez al día y después de sincronizar:
 *  - en el teléfono, de las fotos ya subidas hace días queda solo la miniatura;
 *  - en la nube, el dueño borra las que ya ningún registro usa.
 */
import type { Rol } from "@/lib/auth/session";
import type { GanaderiaDB } from "@/lib/db/dexie";
import { isLocalPhotoRef, photoIdFromRef } from "@/lib/db/repository";
import { aGuardar } from "@/lib/images/bytes";
import type { SyncBackend } from "./sync-engine";

const DIA_MS = 24 * 60 * 60 * 1000;
/** Días que la foto grande se queda en el teléfono después de tomarla. */
export const DIAS_COMPLETA = 7;
const ULTIMA = "limpieza:fotos";
/** Tandas de 100 fotos por día: si hay más, siguen al otro día. */
const TANDAS = 5;

export async function limpiarFotos(
  db: GanaderiaDB,
  backend: Pick<SyncBackend, "fotosSinUso" | "borrarFotos">,
  rol: Rol,
  seguir: () => void = () => {},
  ahora = Date.now(),
) {
  const pasado = ahora - Number((await db.meta.get(ULTIMA))?.value ?? 0);
  if (pasado >= 0 && pasado < DIA_MS) return;
  await aligerarFotos(db, seguir, ahora);
  for (let i = 0; rol === "dueno" && i < TANDAS; i++) {
    seguir();
    const rutas = await backend.fotosSinUso();
    if (rutas.length === 0) break;
    await backend.borrarFotos(rutas);
  }
  await db.meta.put({ key: ULTIMA, value: String(ahora) });
}

/** Solo toca fotos que ya están completas en la nube y cuyo registro no tiene nada pendiente. */
export async function aligerarFotos(db: GanaderiaDB, seguir: () => void = () => {}, ahora = Date.now()) {
  for (const id of await db.photos.toCollection().primaryKeys()) {
    seguir();
    // De una en una: son lo pesado
    const foto = await db.photos.get(id);
    if (!foto?.remote_path || (foto.thumbnail && !foto.thumbnail_remote_path)) continue;
    const tabla = db.table(foto.table);
    await db.transaction("rw", db.photos, db.sync_queue, tabla, async () => {
      if (await db.sync_queue.where("[table+record_id]").equals([foto.table, foto.record_id]).count()) return;
      const fila = (await tabla.get(foto.record_id)) as Record<string, unknown> | undefined;
      const enUso = Object.values(fila ?? {}).some(
        (v) => v === foto.remote_path || (v && v === foto.thumbnail_remote_path) || (isLocalPhotoRef(v) && photoIdFromRef(v).startsWith(id)),
      );
      if (!enUso) await db.photos.delete(id); // se cambió por otra foto
      else if (foto.thumbnail && !foto.liviana && ahora - Date.parse(foto.created_at) > DIAS_COMPLETA * DIA_MS)
        await db.photos.update(id, { blob: aGuardar(foto.thumbnail), liviana: true });
    });
  }
}
