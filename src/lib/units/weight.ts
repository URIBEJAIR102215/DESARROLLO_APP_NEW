/**
 * Conversión de peso. Regla del proyecto: la BD guarda SOLO kg
 * (weight_kg) y la interfaz siempre muestra kg y lb a la vez.
 */
export const LB_PER_KG = 2.20462;

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function kgToLb(kg: number): number {
  return round2(kg * LB_PER_KG);
}

/** Para cuando la báscula marca en libras: convierte a kg antes de guardar. */
export function lbToKg(lb: number): number {
  return round2(lb / LB_PER_KG);
}

const fmt = new Intl.NumberFormat("es-EC", { maximumFractionDigits: 2 });

/** "320 kg / 705.48 lb" */
export function formatWeight(kg: number | null | undefined): string {
  if (kg == null || !Number.isFinite(kg)) return "—";
  return `${fmt.format(round2(kg))} kg / ${fmt.format(kgToLb(kg))} lb`;
}

/** Valida que un peso ingresado tenga sentido para un bovino. */
export function isValidWeightKg(kg: number): boolean {
  return Number.isFinite(kg) && kg > 0 && kg < 2000;
}
