import { baseSituationFigures, type ProjectResult } from "../project";
import type { Rule } from "../regulations";
import { PERIOD_LABEL } from "./ResultsPanel";

type Periodos = Record<string, [number, number]>;

// Al buscar el período más cargado, cada cuadra al límite pesa más que la saturación de la cuadra más llena, que va de 0 a 1.
const AT_LIMIT_WEIGHT = 10;

/** Parte del límite dentro de la cual un criterio se considera «al borde», del lado que sea. */
export const NEAR_LIMIT_SHARE = 0.2;

/**
 * ¿Está el valor cerca del límite, dentro de la fracción del límite que NEAR_LIMIT_SHARE define?
 *
 * Args:
 *   value: el valor del criterio.
 *   limit: el límite del criterio.
 *
 * Returns:
 *   true si el valor está dentro de la fracción del límite.
 */
export function nearLimit(value: number, limit: number): boolean {
  return Math.abs(value - limit) <= NEAR_LIMIT_SHARE * limit;
}

/** Un período del análisis, con su nombre en palabras y sus horas. */
export interface Period {
  name: string;
  label: string;
  h0: number;
  h1: number;
}

/**
 * Nombre en palabras de un período, en minúsculas: «punta tarde».
 *
 * Args:
 *   name: código del período que usa el modelo.
 *
 * Returns:
 *   El nombre.
 */
export function periodLabel(name: string): string {
  return (PERIOD_LABEL[name] ?? name).toLowerCase();
}

/**
 * El período del análisis con el mayor puntaje.
 *
 * Args:
 *   periodos: períodos del análisis, en horas [inicio, fin).
 *   score: puntaje de cada período por su nombre.
 *
 * Returns:
 *   El período, con su nombre en minúsculas.
 */
export function worstPeriod(periodos: Periodos, score: (name: string) => number): Period {
  const names = Object.keys(periodos);
  const name = names.reduce((a, b) => (score(b) > score(a) ? b : a), names[0]);
  return { name, label: periodLabel(name), h0: periodos[name][0], h1: periodos[name][1] };
}

/**
 * Período en que el proyecto más sube la demora total en la zona, el que decide el veredicto.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   El período.
 */
export function worstCostPeriod(result: ProjectResult): Period {
  return worstPeriod(result.periodos, (n) => result.metricas.periodos[n].costo_social_delta_pct);
}

/**
 * Período en que el proyecto suma más autos a la red: su hora punta.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   El período.
 */
export function projectPeakPeriod(result: ProjectResult): Period {
  return worstPeriod(result.periodos, (n) => result.metricas.periodos[n].veh_h_adicionales);
}

/** Las dos cifras del DS 30 en su peor período: la demora total en la zona y las cuadras al límite de su capacidad. */
export interface TrafficFigures {
  costPct: number;
  costLimitPct: number;
  costPeriod: Period;
  atLimit: number;
}

/**
 * Las dos cifras del DS 30, cada una en el período en que el proyecto más la empeora.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   Las cifras.
 */
export function trafficFigures(result: ProjectResult): TrafficFigures {
  const m = result.metricas;
  const costPeriod = worstCostPeriod(result);
  const sat = worstPeriod(result.periodos, (n) => m.periodos[n].arcos_sobre_85.length * AT_LIMIT_WEIGHT + m.periodos[n].saturacion_max);
  return {
    costPct: m.periodos[costPeriod.name].costo_social_delta_pct,
    costLimitPct: result.criterios.costo_social_max_pct,
    costPeriod,
    atLimit: m.periodos[sat.name].arcos_sobre_85.length,
  };
}

/**
 * El resultado con el veredicto de tránsito que pide el DS 30: con proyectos aprobados sumados, el proyecto debe cumplir
 * sobre el tránsito de hoy y también sobre la situación base.
 *
 * Args:
 *   result: el resultado como lo entrega el modelo, con el veredicto sobre el tránsito de hoy.
 *
 * Returns:
 *   El mismo resultado, con el veredicto en «no cumple» si falla sobre la situación base.
 */
export function withBaseSituationVerdict(result: ProjectResult): ProjectResult {
  const base = baseSituationFigures(result.situacion_base, result.criterios);
  if (!base || base.complies || !result.metricas.cumple) return result;
  return { ...result, metricas: { ...result.metricas, cumple: false } };
}

function criteriaReasons(costFail: boolean, atLimit: number, costLimitPct: number): string[] {
  return [
    costFail && `la demora total en la zona sube más de ${costLimitPct}\u00a0%`,
    atLimit > 0 && `${atLimit === 1 ? "una cuadra queda" : `${atLimit} cuadras quedan`} al límite de su capacidad`,
  ].filter((reason): reason is string => Boolean(reason));
}

/**
 * ¿Está algún criterio del DS 30 cerca de su límite en su peor período?
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   true si la demora total o la saturación máxima están cerca de su límite en su peor período.
 */
export function nearLimitInWorstPeriod(result: ProjectResult): boolean {
  const m = result.metricas;
  const cost = worstCostPeriod(result);
  const costNear = nearLimit(m.periodos[cost.name].costo_social_delta_pct, result.criterios.costo_social_max_pct);
  const sat = worstPeriod(result.periodos, (n) => m.periodos[n].arcos_sobre_85.length * AT_LIMIT_WEIGHT + m.periodos[n].saturacion_max);
  const satNear = nearLimit(m.periodos[sat.name].saturacion_max, result.criterios.saturacion_max);
  return costNear || satNear;
}

/**
 * Por qué el tránsito cumple o no los dos criterios del DS 30.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   Una frase.
 */
export function trafficReason(result: ProjectResult): string {
  const { metricas: m, criterios, periodos } = result;
  const cost = worstCostPeriod(result);
  const costFail = m.periodos[cost.name].costo_social_delta_pct > criterios.costo_social_max_pct;
  const sat = worstPeriod(periodos, (n) => m.periodos[n].arcos_sobre_85.length);
  const n = m.periodos[sat.name].arcos_sobre_85.length;
  const reasons = criteriaReasons(costFail, n, criterios.costo_social_max_pct);
  if (reasons.length) return `${reasons.join(" y ")} con el proyecto.`;
  const base = baseSituationFigures(result.situacion_base, result.criterios);
  if (base && !base.complies) {
    const baseReasons = criteriaReasons(base.costPct > criterios.costo_social_max_pct, base.atLimit, criterios.costo_social_max_pct);
    return `con los proyectos aprobados sumados, ${baseReasons.join(" y ")}.`;
  }
  return "pasa sus dos criterios: demora total en la zona y cuadras al límite.";
}

/**
 * Respuesta de la evaluación en una frase; nunca mezcla las categorías en un puntaje.
 *
 * Args:
 *   result: el resultado de la simulación.
 *   rules: normas evaluadas.
 *   barrioToReview: puntos del barrio que pasan una referencia del modelo.
 *
 * Returns:
 *   La frase: la primera que aplica entre una norma que falla, el tránsito que no cumple y el barrio con algo que revisar.
 */
export function answerSentence(result: ProjectResult, rules: Rule[], barrioToReview: number): string {
  const failing = rules.filter((r) => r.estado === "falla").map((r) => r.nombre.toLowerCase());
  if (failing.length) {
    const names = failing.length > 1 ? `${failing.slice(0, -1).join(", ")} y ${failing.at(-1)}` : failing[0];
    return `No se puede construir aquí tal como está: no cumple ${names}.`;
  }
  if (!result.metricas.cumple) return `El IMIV no pasaría: ${trafficReason(result)}`;
  if (barrioToReview === 1) return "Cumple, con un punto a revisar en el barrio.";
  if (barrioToReview > 1) return `Cumple, con ${barrioToReview} puntos a revisar en el barrio.`;
  return nearLimitInWorstPeriod(result) ? "Cumple por poco." : "Cumple.";
}
