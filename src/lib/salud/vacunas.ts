/**
 * Vacunas que se sugieren al escribir. Se puede escribir cualquier otra.
 *
 * Para cambiar la lista, edita solo este arreglo. Revísala con la lista vigente
 * de Agrocalidad (https://www.agrocalidad.gob.ec) o tu veterinario: por ejemplo,
 * Ecuador dejó de vacunar contra la fiebre aftosa en enero de 2026, pero se
 * deja aquí para registrar vacunas pasadas.
 */
export const VACUNAS = [
  "Fiebre Aftosa",
  "Brucelosis bovina",
  "Rabia bovina (paralítica)",
  "Carbunco sintomático (Pierna negra)",
  "Carbunco bacteridiano (Ántrax)",
  "Septicemia hemorrágica / Clostridiosis",
] as const;

export const claveVacuna = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

/** Misma vacuna aunque cambien las mayúsculas, las tildes o los espacios. */
export const mismaVacuna = (a: string, b: string) => claveVacuna(a) === claveVacuna(b);
