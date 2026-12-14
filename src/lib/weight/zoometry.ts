/**
 * Estimación de peso por zoometría (medidas del cuerpo).
 *
 * Flujo: en cada foto se marca la vara de referencia (largo conocido) para
 * saber cuántos píxeles hay por centímetro. Con esa escala se miden:
 *  - foto LATERAL: largo del cuerpo (punta del hombro → punta del isquion)
 *    y alto del tórax (cruz detrás del hombro → pecho/cinchera)
 *  - foto TRASERA: ancho del tórax (costilla a costilla)
 * El perímetro torácico se aproxima como una elipse (alto × ancho).
 *
 * Fórmulas:
 *  - Schaeffer: peso(lb) = perímetro(pulg)² × largo(pulg) / 300
 *  - Quetelet:  peso(kg) = perímetro(m)² × largo(m) × 87.5
 *
 * Es una ESTIMACIÓN: la fórmula con cinta métrica ya tiene un error típico de
 * varios puntos porcentuales, y marcar en una foto agrega más. Por eso siempre
 * se devuelve un margen y la interfaz lo muestra.
 */
import { LB_PER_KG } from "@/lib/units/weight";

export interface Point {
  x: number;
  y: number;
}
export type Segment = [Point, Point];

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Error base de la fórmula aunque se mida con cinta (aprox. ±8 %). */
export const FORMULA_BASE_ERROR = 0.08;

/** Perímetro de una elipse (Ramanujan). a y b son los semiejes. */
export function ellipsePerimeter(a: number, b: number) {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

export function schaefferKg(girthCm: number, lengthCm: number) {
  const g = girthCm / 2.54;
  const l = lengthCm / 2.54;
  return (g * g * l) / 300 / LB_PER_KG;
}

export function queteletKg(girthCm: number, lengthCm: number) {
  return (girthCm / 100) ** 2 * (lengthCm / 100) * 87.5;
}

export interface WeightEstimate {
  weightKg: number;
  /** Margen ± en kg */
  marginKg: number;
  marginPct: number;
  girthCm: number;
  lengthCm: number;
  queteletKg: number;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Revisa que las medidas tengan sentido para un bovino. */
export function checkMeasures(girthCm: number, lengthCm: number): string | null {
  if (!(girthCm >= 60 && girthCm <= 300)) return "El perímetro torácico no parece real (debe estar entre 60 y 300 cm). Revisa los puntos.";
  if (!(lengthCm >= 40 && lengthCm <= 260)) return "El largo del cuerpo no parece real (debe estar entre 40 y 260 cm). Revisa los puntos.";
  return null;
}

/** Cuando el usuario midió con cinta: solo el error de la fórmula. */
export function estimateFromTape(girthCm: number, lengthCm: number): WeightEstimate {
  const w = schaefferKg(girthCm, lengthCm);
  return {
    weightKg: round1(w),
    marginKg: round1(w * FORMULA_BASE_ERROR),
    marginPct: Math.round(FORMULA_BASE_ERROR * 100),
    girthCm: round1(girthCm),
    lengthCm: round1(lengthCm),
    queteletKg: round1(queteletKg(girthCm, lengthCm)),
  };
}

export interface PhotoMarks {
  /** Largo real de la vara en cm */
  referenceCm: number;
  side: { reference: Segment; length: Segment; depth: Segment; imageWidth: number };
  rear: { reference: Segment; width: Segment; imageWidth: number };
  /** Error al tocar con el dedo, como fracción del ancho de la foto (por defecto 1 %) */
  tapError?: number;
}

/**
 * Peso a partir de los puntos marcados en las 2 fotos.
 * El margen combina el error de la fórmula con el error de marcar
 * (cada punto puede caer ±1 % del ancho de la foto).
 */
export function estimateFromPhotos(m: PhotoMarks): WeightEstimate {
  const tap = m.tapError ?? 0.01;
  const sideRefPx = dist(...m.side.reference);
  const rearRefPx = dist(...m.rear.reference);
  if (sideRefPx < 5 || rearRefPx < 5) throw new Error("Marca bien los dos extremos de la vara en cada foto.");

  const sideScale = sideRefPx / m.referenceCm; // px por cm
  const rearScale = rearRefPx / m.referenceCm;
  const lengthCm = dist(...m.side.length) / sideScale;
  const depthCm = dist(...m.side.depth) / sideScale;
  const widthCm = dist(...m.rear.width) / rearScale;
  const girthCm = ellipsePerimeter(depthCm / 2, widthCm / 2);

  // Error relativo de una distancia marcada con 2 toques, más el de la escala
  const eSide = tap * m.side.imageWidth;
  const eRear = tap * m.rear.imageWidth;
  const rel = (px: number, e: number) => (Math.SQRT2 * e) / Math.max(px, 1);
  const sideScaleRel = rel(sideRefPx, eSide);
  const rearScaleRel = rel(rearRefPx, eRear);
  const lengthRel = Math.hypot(rel(dist(...m.side.length), eSide), sideScaleRel);
  const depthRel = Math.hypot(rel(dist(...m.side.depth), eSide), sideScaleRel);
  const widthRel = Math.hypot(rel(dist(...m.rear.width), eRear), rearScaleRel);
  const girthRel = Math.hypot(depthRel, widthRel) / 2;
  const totalRel = Math.hypot(2 * girthRel, lengthRel, FORMULA_BASE_ERROR);

  const w = schaefferKg(girthCm, lengthCm);
  return {
    weightKg: round1(w),
    marginKg: round1(w * totalRel),
    marginPct: Math.round(totalRel * 100),
    girthCm: round1(girthCm),
    lengthCm: round1(lengthCm),
    queteletKg: round1(queteletKg(girthCm, lengthCm)),
  };
}

/**
 * Calibración: compara estimaciones por foto con pesos de báscula del mismo
 * animal tomados con máximo `maxDays` días de diferencia. Devuelve cuánto
 * se suelen desviar (ej. 1.06 = la báscula da 6 % más que la estimación).
 */
export function calibrationFactor(
  records: { method: "ia_foto" | "bascula"; weight_kg: number; recorded_at: string; animal_id: string }[],
  maxDays = 7,
): { factor: number; pairs: number } | null {
  const ratios: number[] = [];
  const est = records.filter((r) => r.method === "ia_foto");
  const scale = records.filter((r) => r.method === "bascula");
  for (const e of est) {
    const t = new Date(e.recorded_at).getTime();
    let best: { r: number; d: number } | null = null;
    for (const s of scale) {
      if (s.animal_id !== e.animal_id) continue;
      const d = Math.abs(new Date(s.recorded_at).getTime() - t) / 86_400_000;
      if (d <= maxDays && (!best || d < best.d)) best = { r: s.weight_kg / e.weight_kg, d };
    }
    if (best) ratios.push(best.r);
  }
  if (ratios.length === 0) return null;
  const factor = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  return { factor: Math.round(factor * 1000) / 1000, pairs: ratios.length };
}
