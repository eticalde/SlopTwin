import type { Ocupacion } from "../movilidad";
import type { ProjectResult } from "../project";
import type { Rule } from "../regulations";
import {
  IMIV_CHECKLIST_ID,
  IMIV_FACTS_ID,
  IMIV_MIN_TRIPS,
  imivFacts,
  imivItems,
  PERIODOS_EXIGIDOS,
  requiresImiv,
  taskCounts,
} from "./ImivChecklist";
import type { NearbyCounts } from "./ImivSection";
import { readBarrio } from "./movilidad/MovilidadSection";
import { ruleVerdicts, TRAFFIC_RULE } from "./NormasList";
import type { PageId } from "./pages";
import { integer, signed } from "./ResultsPanel";
import { countByVerdict, TASK_TO_LABEL, type Verdict, VERDICT_TO_LABEL, worstOf } from "./status";
import { nearLimitInWorstPeriod, trafficFigures } from "./verdict";

/** Puntos que revisa la SEREMI antes de recibir un IMIV, en su orden. */
export const READINESS_POINTS = ["requiere", "normas", "zona", "aprobados", "vial", "barrio", "mitigacion", "informe"] as const;

export type ReadinessPointId = (typeof READINESS_POINTS)[number];

/** Un punto para ingresar el IMIV: su estado, la palabra que lo reemplaza si hace falta y el dato que lo explica. */
export interface ReadinessPoint {
  id: ReadinessPointId;
  /** null cuando el punto da un dato sin juicio, como la categoría del IMIV; cuenta como listo. */
  verdict: Verdict | null;
  label?: string;
  line: string;
}

/** Dónde se lee un punto: una página de la evaluación y, dentro de la del trámite, la parte que lo trata. */
export interface ReadinessTarget {
  page: PageId;
  anchor?: string;
}

/** Algo que impide ingresar el IMIV y la página donde se lee. */
export interface Blocker {
  name: string;
  page: PageId;
}

/** Cómo cuenta un punto en el resumen: impide ingresar, queda a revisar o está listo. */
export type Tally = Extract<Verdict, "falla" | "revisar" | "cumple">;

export const TALLIES: Tally[] = ["falla", "revisar", "cumple"];

export const TALLY_TO_WORDS: Record<Tally, [one: string, many: string]> = {
  falla: ["no cumple", "no cumplen"],
  revisar: ["a revisar", "a revisar"],
  cumple: ["listo", "listos"],
};

export const POINT_TO_TITLE: Record<ReadinessPointId, string> = {
  requiere: "¿Requiere IMIV?",
  normas: "Normas y permisos",
  zona: "Zona y horas estudiadas",
  aprobados: "Proyectos aprobados cerca",
  vial: "Tránsito · DS 30",
  barrio: "Barrio",
  mitigacion: "Mitigación",
  informe: "Qué debe traer el IMIV",
};

export const POINT_TO_TARGET: Record<ReadinessPointId, ReadinessTarget> = {
  requiere: { page: "tramite", anchor: IMIV_FACTS_ID },
  normas: { page: "normas" },
  zona: { page: "calculo" },
  aprobados: { page: "aprobados" },
  vial: { page: "transito" },
  barrio: { page: "barrio" },
  mitigacion: { page: "ajustar" },
  informe: { page: "tramite", anchor: IMIV_CHECKLIST_ID },
};

const NOT_APPLICABLE = "No aplica";

const VERDICT_TO_RULE_WORDS: Record<Verdict, [one: string, many: string]> = {
  falla: ["no cumple", "no cumplen"],
  revisar: ["a revisar", "a revisar"],
  sin_evaluar: ["próximamente", "próximamente"],
  cumple: ["cumple", "cumplen"],
};

function plural(n: number, [one, many]: [string, string]) {
  return `${n} ${n === 1 ? one : many}`;
}

function requiere(result: ProjectResult): ReadinessPoint {
  const m = result.metricas;
  const trips = `${integer.format(m.viajes_auto_punta)} autos/h en su punta`;
  if (!requiresImiv(result)) return { id: "requiere", verdict: null, label: "No requiere", line: `${trips}, bajo ${IMIV_MIN_TRIPS}` };
  const facts = imivFacts(m.categoria_imiv);
  return { id: "requiere", verdict: null, label: `IMIV ${m.categoria_imiv.toLowerCase()}`, line: `${trips} · lo revisa ${facts.revisa} en ${facts.dias} días` };
}

// Cuenta como la fila y la página de Normas y permisos: todas las normas evaluadas, también la de impacto vial.
function normas(rules: Rule[]): ReadinessPoint {
  const verdicts = ruleVerdicts(rules);
  const failing = rules.filter((r) => r.estado === "falla").map((r) => r.nombre);
  const others = countByVerdict(verdicts.filter((v) => v !== "falla")).map(({ verdict, n }) => plural(n, VERDICT_TO_RULE_WORDS[verdict]));
  return { id: "normas", verdict: worstOf(verdicts) ?? "sin_evaluar", line: [...failing, ...others].join(" · ") || "Sin normas evaluadas" };
}

function zona(result: ProjectResult): ReadinessPoint {
  const m = result.metricas;
  const simulated = Object.keys(result.periodos).length;
  const area = `${integer.format(m.tramos_area)} cuadras`;
  if (!requiresImiv(result)) return { id: "zona", verdict: null, label: NOT_APPLICABLE, line: `${area} · ${simulated} períodos simulados` };
  const required = PERIODOS_EXIGIDOS[m.categoria_imiv] ?? simulated;
  const partial = simulated < required;
  return {
    id: "zona",
    verdict: partial ? "revisar" : "cumple",
    label: TASK_TO_LABEL[partial ? "parte" : "listo"],
    line: `${area} · ${simulated} de ${required} períodos`,
  };
}

function aprobados(result: ProjectResult, nearby: NearbyCounts | null): ReadinessPoint {
  if (!requiresImiv(result)) return { id: "aprobados", verdict: null, label: NOT_APPLICABLE, line: "Sin informe no hay situación base" };
  if (!nearby) return { id: "aprobados", verdict: "sin_evaluar", line: "Sin informes cercanos cargados" };
  const partial = nearby.summed < nearby.summable;
  const parts = [
    plural(nearby.total, ["informe", "informes"]),
    `${nearby.summable} sumables`,
    plural(nearby.summed, ["sumado", "sumados"]),
    nearby.rejected > 0 && plural(nearby.rejected, ["rechazado", "rechazados"]),
  ].filter(Boolean);
  return { id: "aprobados", verdict: partial ? "revisar" : "cumple", label: TASK_TO_LABEL[partial ? "parte" : "listo"], line: parts.join(" · ") };
}

function vial(result: ProjectResult): ReadinessPoint {
  const f = trafficFigures(result);
  const near = result.metricas.cumple && nearLimitInWorstPeriod(result);
  return {
    id: "vial",
    verdict: result.metricas.cumple ? "cumple" : "falla",
    label: near ? "Cumple por poco" : undefined,
    line: `Demora total ${signed.format(f.costPct)} % (máx. ${f.costLimitPct} %) · ${plural(f.atLimit, ["cuadra", "cuadras"])} al límite`,
  };
}

function barrio(result: ProjectResult, ocupacion: Ocupacion): ReadinessPoint {
  if (!result.movilidad) return { id: "barrio", verdict: "sin_evaluar", line: "El modelo no entregó los indicadores del barrio" };
  const reading = readBarrio(result.movilidad, ocupacion, result.overlay.bin_s);
  if (reading.toReview) return { id: "barrio", verdict: "revisar", line: reading.headline };
  return { id: "barrio", verdict: null, label: "Sin puntos a revisar", line: reading.headline };
}

function mitigacion(result: ProjectResult, works: number): ReadinessPoint {
  const drawn = works > 0 ? ` · ${plural(works, ["obra dibujada", "obras dibujadas"])}` : "";
  if (!requiresImiv(result)) return { id: "mitigacion", verdict: null, label: NOT_APPLICABLE, line: `No requiere medidas${drawn}` };
  if (result.metricas.cumple) return { id: "mitigacion", verdict: "cumple", label: TASK_TO_LABEL.listo, line: `Bastan las medidas obligatorias${drawn}` };
  return { id: "mitigacion", verdict: "revisar", label: "Faltan medidas", line: `Hay que proponer obras hasta cumplir${drawn}` };
}

function informe(result: ProjectResult): ReadinessPoint {
  const permits = plural(result.permisos.length, ["permiso", "permisos"]);
  if (!requiresImiv(result)) return { id: "informe", verdict: null, label: NOT_APPLICABLE, line: `Sin informe · ${permits} después` };
  const items = imivItems(result);
  const n = taskCounts(items);
  return {
    id: "informe",
    verdict: n.listo < items.length ? "revisar" : "cumple",
    label: `${n.listo} de ${items.length} listos`,
    line: `${n.parte} en parte · ${n.falta} faltan · ${permits} después`,
  };
}

/**
 * Los 8 puntos para ingresar el IMIV, con su estado y el dato que lo explica.
 *
 * Args:
 *   result: el resultado de la simulación.
 *   rules: normas evaluadas con el resultado.
 *   nearby: informes aprobados cerca, contados; null si no hay terreno.
 *   works: obras dibujadas en el proyecto.
 *   ocupacion: personas por auto y pasajeros por bus.
 *
 * Returns:
 *   Los puntos, en el orden en que los revisa la SEREMI.
 */
export function readinessPoints(result: ProjectResult, rules: Rule[], nearby: NearbyCounts | null, works: number, ocupacion: Ocupacion): ReadinessPoint[] {
  return [requiere(result), normas(rules), zona(result), aprobados(result, nearby), vial(result), barrio(result, ocupacion), mitigacion(result, works), informe(result)];
}

/**
 * Cómo cuenta un punto en el resumen; «Sin evaluar» nunca cuenta como listo.
 *
 * Args:
 *   point: el punto.
 *
 * Returns:
 *   Si impide ingresar, queda a revisar o está listo.
 */
export function tallyOf(point: ReadinessPoint): Tally {
  if (point.verdict === null) return "cumple";
  return point.verdict === "sin_evaluar" ? "revisar" : point.verdict;
}

/**
 * Cuántos puntos impiden ingresar, quedan a revisar o están listos.
 *
 * Args:
 *   points: los puntos.
 *
 * Returns:
 *   La cuenta de cada uno.
 */
export function tallyPoints(points: ReadinessPoint[]): Record<Tally, number> {
  const counts: Record<Tally, number> = { falla: 0, revisar: 0, cumple: 0 };
  for (const p of points) counts[tallyOf(p)]++;
  return counts;
}

/**
 * Palabra del estado de un punto: la suya propia o la del estado.
 *
 * Args:
 *   point: el punto.
 *
 * Returns:
 *   La palabra, como «En parte» o «IMIV mayor».
 */
export function pointLabel(point: ReadinessPoint): string {
  return point.label ?? (point.verdict ? VERDICT_TO_LABEL[point.verdict] : "");
}

/**
 * Lo que impide ingresar: cada norma del terreno que no cumple y el tránsito si no cumple el DS 30.
 *
 * Args:
 *   result: el resultado de la simulación.
 *   rules: normas evaluadas con el resultado.
 *
 * Returns:
 *   Los nombres con su página, en el orden de la revisión.
 */
export function readinessBlockers(result: ProjectResult, rules: Rule[]): Blocker[] {
  const failing: Blocker[] = rules.filter((r) => r.id !== TRAFFIC_RULE && r.estado === "falla").map((r) => ({ name: r.nombre, page: "normas" }));
  return result.metricas.cumple ? failing : [...failing, { name: POINT_TO_TITLE.vial, page: "transito" }];
}
