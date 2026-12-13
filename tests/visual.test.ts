import { describe, expect, it } from "vitest";
import { signatureFromPixels, similarity } from "@/lib/images/visual-signature";

function image(fn: (x: number, y: number) => [number, number, number], size = 32) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const [r, g, b] = fn(x, y);
      data.set([r, g, b, 255], (y * size + x) * 4);
    }
  return signatureFromPixels(data, size, size);
}

describe("búsqueda por foto", () => {
  const negraConMancha = image((x, y) => (x > 10 && x < 20 && y > 8 && y < 16 ? [240, 240, 240] : [20, 20, 20]));
  const parecida = image((x, y) => (x > 11 && x < 21 && y > 8 && y < 17 ? [230, 235, 230] : [30, 25, 20]));
  const cafe = image(() => [150, 90, 40]);

  it("una foto es idéntica a sí misma", () => {
    expect(similarity(negraConMancha, negraConMancha)).toBeCloseTo(1, 5);
  });
  it("una vaca parecida puntúa más que una de otro color", () => {
    expect(similarity(negraConMancha, parecida)).toBeGreaterThan(similarity(negraConMancha, cafe));
  });
});
