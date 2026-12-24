/**
 * Subir un cambio sin pisar el de otra persona. Se mandan solo los campos que
 * cambió este teléfono. Si otra persona cambió el mismo campo y lo hizo después,
 * queda lo suyo y se avisa. La escritura solo entra si la fila no cambió desde
 * que se leyó; si cambió, se vuelve a leer.
 */
import { igual } from "@/lib/db/repository";
import type { SyncQueueItem } from "@/lib/db/types";

type Fila = Record<string, unknown>;

export interface Lectora {
  leer(table: string, id: string): Promise<Fila | null>;
  actualizarSi(table: string, id: string, cambios: Fila, serverAt: string): Promise<Fila | null>;
}

const INTENTOS = 5;

/** null = la fila no existe en la nube (hay que crearla entera). */
export async function juntar(backend: Lectora, item: SyncQueueItem, local: Fila): Promise<{ fila: Fila; perdidos: string[] } | null> {
  let intentada: string | null = null;
  for (let i = 0; i < INTENTOS; i++) {
    const nube = await backend.leer(item.table, item.record_id);
    if (!nube) return null;
    // La escritura no entró y nadie cambió la fila: la nube no deja cambiarla
    if (intentada !== null && String(nube.server_updated_at) === intentada) throw new Error("La nube no permitió guardar este cambio.");
    const suyaMasNueva = Date.parse(String(nube.updated_at)) > Date.parse(String(local.updated_at));
    const envio: Fila = {};
    const perdidos: string[] = [];
    for (const c of item.campos ?? []) {
      if (igual(nube[c], local[c])) continue;
      const otroLoCambio = !igual(nube[c], item.antes?.[c]);
      if (otroLoCambio && suyaMasNueva) perdidos.push(c);
      else envio[c] = local[c] ?? null;
    }
    if (Object.keys(envio).length === 0) return { fila: nube, perdidos };
    intentada = String(nube.server_updated_at);
    const fila = await backend.actualizarSi(item.table, item.record_id, envio, intentada);
    if (fila) return { fila, perdidos };
  }
  throw new Error("Otra persona está cambiando este registro al mismo tiempo. Se intenta otra vez luego.");
}

const NOMBRES: Record<string, string> = {
  name: "nombre", sex: "sexo", birth_date: "fecha de nacimiento", nacimiento_aprox: "fecha de nacimiento",
  mother_id: "madre", photo_url: "foto", thumbnail_url: "foto", foto_url: "foto", miniatura_url: "foto", notes: "notas", notas: "notas",
  weight_kg: "peso", recorded_at: "fecha", event_date: "fecha", expense_date: "fecha", fecha: "fecha", amount: "valor", litros: "litros",
  status: "estado", status_date: "fecha de baja", motivo_baja: "motivo de la baja", origin: "origen", completed_at: "control hecho",
  category: "categoría", categoria: "categoría", nombre: "nombre", activo: "activo", producto_id: "producto", next_category: "qué toca después",
  bull_name_or_id: "toro o pajilla", metodo_servicio: "método", calf_id: "cría", animal_id: "animal", method: "método", batch_lot: "lote",
  precio_litro: "precio por litro", precio_frasco: "precio del frasco", ml_frasco: "ml del frasco", vigente_desde: "vale desde",
  next_due_date: "próximo control", product_name: "producto", dosis_ml: "dosis", event_type: "tipo", estimated_birth_date: "fecha de parto",
};
export const nombresCampos = (campos: string[]) => [...new Set(campos.map((c) => NOMBRES[c] ?? "otros datos"))].join(", ");
