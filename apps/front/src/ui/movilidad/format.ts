import { clock, formatClock } from "../../sim/clock";
import { decimal, integer } from "../ResultsPanel";

export { decimal, integer };

/** Hasta un decimal, sin «,0» en los enteros: «2 horas», «2,5 horas». */
export const short = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

export function binClock(bin: number, binS: number): string {
  return formatClock(bin * binS);
}

/** Lleva el reloj al centro del bin. */
export function goToBin(bin: number, binS: number): void {
  clock.setTime((bin + 0.5) * binS);
}

/** Pesos en miles o millones, como se leen en una tarjeta. */
export function formatClp(clp: number): { value: string; unit: string } {
  if (Math.abs(clp) >= 1_000_000) return { value: decimal.format(clp / 1_000_000), unit: "M CLP" };
  if (Math.abs(clp) >= 1_000) return { value: integer.format(clp / 1_000), unit: "mil CLP" };
  return { value: integer.format(clp), unit: "CLP" };
}
