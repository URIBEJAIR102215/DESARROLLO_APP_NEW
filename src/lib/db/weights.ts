import type { WeightRecord } from "./types";

/** Cómo se obtuvo el peso, en palabras. Los estimados son de antes: Peso IA ya no guarda. */
export function methodLabel(w: Pick<WeightRecord, "method" | "formula">) {
  if (w.method === "bascula") return "Báscula";
  return w.formula === "schaeffer_cinta" ? "Estimado con cinta" : "Estimado con fotos";
}
