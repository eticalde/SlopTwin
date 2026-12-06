import { clock, formatClock } from "../../sim/clock";
import { decimal, integer } from "../ResultsPanel";

export { decimal, integer };

/** Hasta un decimal, sin «,0» en los enteros: «2 horas», «2,5 horas». */
export const short = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

export function binClock(bin: number, binS: number): string {
  return formatClock(bin * binS);
}

/**
 * Lleva el reloj al centro del bin y recuerda la hora anterior.
 *
 * Args:
 *   bin: Bin de destino.
 *   binS: Segundos por bin.
 *   reason: Qué pidió el salto, para anunciarlo.
 */
export function goToBin(bin: number, binS: number, reason: string): void {
  clock.jump((bin + 0.5) * binS, reason);
}

const PESOS_ROUNDING = 1_000;
const MILLION = 1_000_000;

/** Pesos como se leen en una tarjeta: «$19.000», o «$1,2 millones» desde el millón. */
export function formatPesos(clp: number): string {
  if (Math.abs(clp) >= MILLION) return `$${decimal.format(clp / MILLION)} millones`;
  const rounded = Math.abs(clp) >= PESOS_ROUNDING ? Math.round(clp / PESOS_ROUNDING) * PESOS_ROUNDING : Math.round(clp);
  return `$${integer.format(rounded)}`;
}
