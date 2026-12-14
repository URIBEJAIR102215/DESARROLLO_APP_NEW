import { describe, expect, it } from "vitest";
import {
  calibrationFactor, checkMeasures, ellipsePerimeter, estimateFromPhotos, estimateFromTape, queteletKg, schaefferKg,
} from "@/lib/weight/zoometry";

describe("zoometría", () => {
  it("Schaeffer: 180 cm de perímetro y 150 cm de largo ≈ 450 kg", () => {
    // (70.87² × 59.06) / 300 = 988.6 lb = 448.4 kg
    expect(schaefferKg(180, 150)).toBeCloseTo(448.4, 0);
  });
  it("Quetelet da un valor del mismo orden", () => {
    expect(queteletKg(180, 150)).toBeCloseTo(425.25, 1);
  });
  it("perímetro de un círculo con la fórmula de la elipse", () => {
    expect(ellipsePerimeter(10, 10)).toBeCloseTo(2 * Math.PI * 10, 6);
  });
  it("con cinta el margen es solo el de la fórmula (8 %)", () => {
    const r = estimateFromTape(180, 150);
    expect(r.marginPct).toBe(8);
    expect(r.marginKg).toBeCloseTo(r.weightKg * 0.08, 0);
  });
  it("desde fotos: escala con la vara y margen mayor que con cinta", () => {
    // vara de 100 cm = 400 px en ambas fotos → 4 px/cm
    const r = estimateFromPhotos({
      referenceCm: 100,
      side: {
        reference: [{ x: 100, y: 900 }, { x: 500, y: 900 }],
        length: [{ x: 200, y: 400 }, { x: 800, y: 400 }], // 150 cm
        depth: [{ x: 300, y: 300 }, { x: 300, y: 580 }], // 70 cm
        imageWidth: 1600,
      },
      rear: {
        reference: [{ x: 100, y: 900 }, { x: 500, y: 900 }],
        width: [{ x: 600, y: 500 }, { x: 800, y: 500 }], // 50 cm
        imageWidth: 1600,
      },
    });
    expect(r.lengthCm).toBe(150);
    expect(r.girthCm).toBeCloseTo(ellipsePerimeter(35, 25), 0);
    expect(r.marginPct).toBeGreaterThan(8);
    expect(r.weightKg).toBeGreaterThan(0);
  });
  it("rechaza medidas imposibles", () => {
    expect(checkMeasures(20, 150)).toMatch(/perímetro/);
    expect(checkMeasures(180, 150)).toBeNull();
  });
  it("calibración contra báscula", () => {
    const c = calibrationFactor([
      { method: "ia_foto", weight_kg: 400, recorded_at: "2026-12-01T12:00:00Z", animal_id: "a" },
      { method: "bascula", weight_kg: 420, recorded_at: "2026-12-03T12:00:00Z", animal_id: "a" },
      { method: "bascula", weight_kg: 999, recorded_at: "2026-12-03T12:00:00Z", animal_id: "b" },
    ]);
    expect(c).toEqual({ factor: 1.05, pairs: 1 });
    expect(calibrationFactor([])).toBeNull();
  });
});
