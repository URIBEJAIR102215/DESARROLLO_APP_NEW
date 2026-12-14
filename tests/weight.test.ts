import { describe, expect, it } from "vitest";
import { formatWeight, isValidWeightKg, kgToLb, lbToKg } from "@/lib/units/weight";

describe("conversión kg/lb", () => {
  it("320 kg son 705.48 lb (ejemplo del enunciado)", () => {
    expect(kgToLb(320)).toBe(705.48);
  });
  it("ida y vuelta mantiene el valor", () => {
    expect(lbToKg(kgToLb(450))).toBeCloseTo(450, 1);
  });
  it("muestra ambas unidades a la vez", () => {
    expect(formatWeight(320)).toBe("320 kg / 705,48 lb");
    expect(formatWeight(null)).toBe("—");
  });
  it("valida pesos razonables", () => {
    expect(isValidWeightKg(0)).toBe(false);
    expect(isValidWeightKg(350)).toBe(true);
    expect(isValidWeightKg(5000)).toBe(false);
  });
});
