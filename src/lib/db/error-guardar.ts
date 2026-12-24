import Dexie from "dexie";

/**
 * Texto para la persona cuando algo no se pudo guardar. Los avisos de la app ya
 * vienen en español; los del navegador vienen en inglés y no le dicen nada.
 */
export function textoError(e: unknown): string {
  const general = "No se pudo guardar. Inténtalo otra vez.";
  if (!(e instanceof Error) || !e.message) return general;
  if (!(e instanceof Dexie.DexieError) && !(typeof DOMException !== "undefined" && e instanceof DOMException)) return e.message;
  console.warn("No se pudo guardar en el teléfono:", e);
  if (/quota/i.test(`${e.name} ${e.message}`)) return "El teléfono no tiene espacio. Libera un poco y vuelve a intentarlo.";
  return "El teléfono no pudo guardar. Cierra la app, ábrela otra vez y vuelve a intentarlo. Si estás en una pestaña privada, usa una normal.";
}
