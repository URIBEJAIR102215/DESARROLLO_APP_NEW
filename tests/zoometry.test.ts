import { describe, expect, it } from "vitest";
import {
  checkMeasures, ellipsePerimeter, estimateFromPhotos, estimateFromTape, queteletKg, schaefferKg,
} from "@/lib/weight/zoometry";
import { edadPorPeso, textoEdad } from "@/lib/weight/edad";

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
});

describe("edad según el peso", () => {
  it("da un rango, nunca una edad exacta, y más ancho si el margen crece", () => {
    const e = edadPorPeso(100, 8); // 203 a 238 lb
    expect(e).toEqual({ desde: 1, hasta: 6, etapa: "Ternero" });
    expect(textoEdad(e)).toBe("Entre 1 y 6 meses");
    const ancho = edadPorPeso(100, 40);
    expect(ancho.desde).toBeLessThanOrEqual(e.desde);
    expect(ancho.hasta!).toBeGreaterThan(e.hasta!);
  });
  it("con un animal grande no inventa un máximo", () => {
    const e = edadPorPeso(448.4, 35.9);
    expect(e).toEqual({ desde: 12, hasta: null, etapa: "Joven o adulto" });
    expect(textoEdad(e)).toBe("1 año o más");
    expect(textoEdad(edadPorPeso(900, 70))).toBe("2 años o más");
    expect(textoEdad(edadPorPeso(35, 3))).toBe("Menos de 1 mes");
  });
  it("el rango siempre tiene sentido", () => {
    for (let kg = 20; kg < 1200; kg += 5) {
      const e = edadPorPeso(kg, kg * 0.1);
      if (e.hasta !== null) expect(e.hasta).toBeGreaterThan(e.desde);
    }
  });
});
