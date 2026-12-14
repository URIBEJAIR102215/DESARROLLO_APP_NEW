/**
 * "Firma visual" muy simple para la búsqueda por foto:
 *  - histograma de color (4x4x4 = 64 casillas)
 *  - huella de forma (dHash 8x8 = 64 bits sobre la imagen en grises)
 * No es reconocimiento facial de vacas: solo ordena el inventario por
 * parecido de colores y manchas. Por eso la interfaz dice "coincidencias
 * aproximadas" y el usuario siempre confirma.
 */
export interface VisualSignature {
  hist: number[]; // 64 valores que suman 1
  hash: number[]; // 64 bits (0/1)
}

const SIZE = 32;

export function signatureFromPixels(rgba: Uint8ClampedArray, width: number, height: number): VisualSignature {
  const hist = new Array(64).fill(0);
  const gray = new Float64Array(width * height);
  let count = 0;
  for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    hist[(r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)]++;
    gray[p] = 0.299 * r + 0.587 * g + 0.114 * b;
    count++;
  }
  for (let i = 0; i < 64; i++) hist[i] /= count || 1;

  // dHash: reduce a 9x8 y compara cada píxel con el de su derecha
  const cell = (x: number, y: number) => {
    const x0 = Math.floor((x * width) / 9), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / 9));
    const y0 = Math.floor((y * height) / 8), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / 8));
    let s = 0, n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { s += gray[yy * width + xx]; n++; }
    return s / (n || 1);
  };
  const hash: number[] = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) hash.push(cell(x, y) > cell(x + 1, y) ? 1 : 0);
  return { hist, hash };
}

/** Parecido entre 0 y 1 (1 = idénticas). */
export function similarity(a: VisualSignature, b: VisualSignature): number {
  let inter = 0;
  for (let i = 0; i < 64; i++) inter += Math.min(a.hist[i], b.hist[i]);
  let same = 0;
  for (let i = 0; i < 64; i++) if (a.hash[i] === b.hash[i]) same++;
  return 0.65 * inter + 0.35 * (same / 64);
}

/** Calcula la firma de una foto en el navegador. */
export async function computeSignature(blob: Blob): Promise<VisualSignature> {
  const bitmap = await createImageBitmap(blob);
  // Recorta el centro (el animal suele estar al medio) y reduce a 32x32
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2, sy = (bitmap.height - side) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  return signatureFromPixels(data, SIZE, SIZE);
}
