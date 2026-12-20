/**
 * Etapa aproximada según el peso. NO es la edad exacta: dos animales de la
 * misma edad pueden pesar muy distinto según la raza y la comida.
 *
 * Fuente: Penn State Extension, "Growth Charts for Dairy Heifers" (National
 * Dairy Heifer Evaluation Project, EE. UU., 1991-92), libras por mes de edad:
 *  - RÁPIDO: Holstein, percentil 95 (los que más crecen)
 *  - LENTO: Jersey, percentil 50 (raza pequeña)
 * https://extension.psu.edu/growth-charts-for-dairy-heifers
 * En pastoreo el ganado suele crecer más lento, y la interfaz lo avisa.
 */
import { LB_PER_KG } from "@/lib/units/weight";

const RAPIDO = [143, 238, 284, 339, 411, 480, 542, 603, 705, 776, 776, 843, 913, 1026, 1067, 1096, 1191, 1191, 1279, 1302, 1372, 1420, 1420, 1545];
const LENTO = [93, 122, 155, 183, 233, 259, 303, 335, 373, 391, 428, 471, 500, 535, 565, 583, 609, 639, 651, 698, 719, 758, 760, 790];

export interface EdadEstimada {
  /** Meses. 0 = menos de un mes */
  desde: number;
  /** null = el peso ya no permite poner un máximo */
  hasta: number | null;
  etapa: string;
}

/** Usa el peso con su margen: el extremo liviano da la edad menor y el pesado, la mayor. */
export function edadPorPeso(pesoKg: number, margenKg = 0): EdadEstimada {
  const min = (pesoKg - margenKg) * LB_PER_KG;
  const max = (pesoKg + margenKg) * LB_PER_KG;
  const desde = RAPIDO.filter((lb) => lb <= min).length;
  const i = LENTO.findIndex((lb) => lb >= max);
  const hasta = i < 0 ? null : Math.max(i + 1, desde + 1);
  const etapa =
    hasta === null ? (desde >= 24 ? "Adulto" : "Joven o adulto") : hasta <= 10 ? "Ternero" : desde >= 8 ? "Joven" : "Ternero o joven";
  return { desde, hasta, etapa };
}

/** "Entre 5 y 9 meses", "Menos de 2 meses", "1 año o más" */
export function textoEdad({ desde, hasta }: EdadEstimada): string {
  if (hasta !== null) return desde === 0 ? `Menos de ${hasta} ${hasta === 1 ? "mes" : "meses"}` : `Entre ${desde} y ${hasta} meses`;
  if (desde >= 24) return "2 años o más";
  return desde === 12 ? "1 año o más" : `${desde} meses o más`;
}
