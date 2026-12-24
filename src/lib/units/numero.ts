/**
 * Números escritos a mano. En Ecuador la coma es el decimal y el punto separa
 * los miles, pero mucha gente también usa el punto como decimal: "15.5".
 *
 *   "15,5" → 15.5   "1.500" → 1500   "1.500,50" → 1500.5   "0.450" → 0.45
 *
 * `miles: false` es para datos pequeños con varios decimales (precio del litro,
 * dosis en ml), donde "1.250" quiere decir uno y cuarto.
 * "" → null; texto raro → NaN (lo rechaza la validación).
 */
export function parseDecimal(s: string, { miles = true } = {}): number | null {
  const t = s.replace(/[\s$]/g, "");
  if (t === "") return null;
  if (!/^-?[\d.,]+$/.test(t)) return NaN;
  const coma = t.lastIndexOf(",");
  const punto = t.lastIndexOf(".");
  // Con los dos signos, el último es el decimal
  if (coma >= 0 && punto >= 0) {
    const [grupo, decimal] = coma > punto ? [".", ","] : [",", "."];
    const [entero, resto, ...mas] = t.split(decimal);
    if (mas.length > 0 || !/^-?\d{1,3}(\D\d{3})+$/.test(entero)) return NaN;
    return Number(`${entero.replaceAll(grupo, "")}.${resto}`);
  }
  if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(t) || (miles && /^-?[1-9]\d{0,2}\.\d{3}$/.test(t))) return Number(t.replaceAll(".", ""));
  return Number(t.replace(",", "."));
}
