/**
 * Safari no deja guardar archivos (Blob) en IndexedDB en una pestaña privada.
 * Ahí la foto se guarda como bytes sueltos y al leerla vuelve a ser un Blob,
 * así el resto de la app no nota la diferencia.
 */
interface EnBytes {
  bytes: ArrayBuffer;
  tipo: string;
}

/** Bytes ya leídos de cada foto: leerlos es asíncrono y cortaría la transacción de Dexie. */
const leidos = new WeakMap<Blob, EnBytes>();

let prueba: Promise<boolean> | null = null;

/** Prueba real, una vez por visita: intenta guardar un Blob diminuto en una base aparte. */
export function guardaBlobs(): Promise<boolean> {
  prueba ??= new Promise<boolean>((listo) => {
    const NOMBRE = "mi-ganado-prueba";
    try {
      const abrir = indexedDB.open(NOMBRE, 1);
      abrir.onupgradeneeded = () => abrir.result.createObjectStore("x");
      abrir.onerror = () => listo(true); // el problema es otro: no se culpa a las fotos
      abrir.onsuccess = () => {
        const db = abrir.result;
        const fin = (ok: boolean) => {
          db.close();
          indexedDB.deleteDatabase(NOMBRE);
          listo(ok);
        };
        const fallo = (e: DOMException | null) => fin(e?.name === "QuotaExceededError"); // sin espacio no es lo mismo
        try {
          const tx = db.transaction("x", "readwrite");
          tx.oncomplete = () => fin(true);
          tx.onabort = () => fallo(tx.error);
          tx.objectStore("x").put(new Blob(["x"]), 1);
        } catch (e) {
          fallo(e as DOMException);
        }
      };
    } catch {
      listo(true);
    }
  });
  return prueba;
}

/** Llamar al preparar la foto, antes de abrir la transacción que la guarda. */
export async function prepararParaGuardar(...fotos: Blob[]) {
  if (await guardaBlobs()) return;
  for (const f of fotos) leidos.set(f, { bytes: await f.arrayBuffer(), tipo: f.type });
}

/** Lo que va a la base: el Blob, o sus bytes si este navegador no guarda Blobs. */
export const aGuardar = (foto: Blob): Blob => (leidos.get(foto) as unknown as Blob | undefined) ?? foto;

/** Lo que salió de la base, siempre como Blob. */
export function aBlob<T>(v: T): T | Blob {
  const b = v as Partial<EnBytes> | null | undefined;
  if (!b || typeof b !== "object" || v instanceof Blob || !b.bytes) return v;
  const foto = new Blob([b.bytes], { type: b.tipo });
  leidos.set(foto, b as EnBytes); // por si hay que volver a guardarla
  return foto;
}

/** Solo para pruebas: olvida o fija el resultado de la prueba. */
export const __fijarGuardaBlobs = (v: boolean | null) => {
  prueba = v === null ? null : Promise.resolve(v);
};
