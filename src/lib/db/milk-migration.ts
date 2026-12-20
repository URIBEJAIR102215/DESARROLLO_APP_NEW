/**
 * Paso de la base local de v3 a v4: la leche se divide en litros
 * (registros_leche) y precio (precios_leche, solo cuando cambia), igual que
 * en supabase/schema.sql. milk_records no se toca: queda como copia.
 */
import type { Transaction } from "dexie";
import type { LegacyMilkRecord, LocalPhoto, PrecioLeche, RegistroLeche, SyncedTableName, SyncQueueItem } from "./types";

const CAMPO: Record<string, string> = { photo_url: "foto_url", thumbnail_url: "miniatura_url" };

export async function separarLeche(tx: Transaction) {
  const filas = (await tx.table("milk_records").toArray()) as LegacyMilkRecord[];
  const cola = tx.table<SyncQueueItem>("sync_queue");

  // Un registro por día: si hubiera repetidos, el más reciente
  const porDia = new Map<string, LegacyMilkRecord>();
  for (const f of filas.sort((a, b) => a.updated_at.localeCompare(b.updated_at))) porDia.set(f.record_date, f);
  const dias = [...porDia.values()].sort((a, b) => a.record_date.localeCompare(b.record_date));

  // Lo que estaba en cola pasa a la tabla nueva, con sus fotos
  const vieja = (x: { table: string }) => x.table === "milk_records";
  await cola.filter(vieja).modify({ table: "registros_leche" });
  await tx
    .table<LocalPhoto>("photos")
    .filter(vieja)
    .modify((p) => {
      p.table = "registros_leche";
      p.field = CAMPO[p.field] ?? p.field;
      p.thumbnail_field = p.thumbnail_field ? (CAMPO[p.thumbnail_field] ?? p.thumbnail_field) : null;
    });

  const encolar = async (table: SyncedTableName, record_id: string) => {
    const ya = await cola.where("[table+record_id]").equals([table, record_id]).filter((q) => q.op !== "photo").count();
    if (ya) return;
    const ts = new Date().toISOString();
    await cola.add({
      op: "upsert", table, record_id, photo_id: null, status: "pending", attempts: 0, last_error: null, created_at: ts, updated_at: ts,
    });
  };

  let precio: number | null = null;
  for (const d of dias) {
    const registro: RegistroLeche = {
      id: d.id,
      fecha: d.record_date,
      litros: d.liters,
      foto_url: d.photo_url ?? null,
      miniatura_url: d.thumbnail_url ?? null,
      foto_tomada_at: d.photo_taken_at ?? null,
      notas: d.notes ?? null,
      created_at: d.created_at,
      updated_at: d.updated_at,
    };
    await tx.table("registros_leche").put(registro);
    await encolar("registros_leche", d.id);

    if (d.price_per_liter != null && d.price_per_liter !== precio) {
      precio = d.price_per_liter;
      const fila: PrecioLeche = {
        id: crypto.randomUUID(),
        precio_litro: precio,
        vigente_desde: d.record_date,
        created_at: d.created_at,
        updated_at: d.updated_at,
      };
      await tx.table("precios_leche").put(fila);
      await encolar("precios_leche", fila.id);
    }
  }
}
