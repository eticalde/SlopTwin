import type { TwinData } from "./data";
import { uToLon, vToLat } from "./geo";
import type { AccessGate, MarkedAccess, MarkedAccessEffect } from "./project";
import { distToPlot, type GateSpot, insidePlot } from "./sim/trips";
import { type Snap, snapToStreet, type WorkPoint } from "./works";

export type AccessSide = "entrada" | "salida";

export const ACCESS_SIDES: AccessSide[] = ["entrada", "salida"];

/** Puntos del terreno por donde entran y por donde salen los autos. Un lado sin marcar usa la calle del otro. */
export type AccessMarks = Partial<Record<AccessSide, WorkPoint>>;

/** Calle que cada acceso marcado tiene al frente; null si ninguna queda a su alcance. */
export type AccessFronts = Partial<Record<AccessSide, Snap | null>>;

export const NO_ACCESS: AccessMarks = {};

// Igual que el modelo: un acceso toma la calle que pase a esta distancia de su punto.
const STREET_REACH_M = 80;
// Un acceso se marca dentro del terreno o pegado a su borde.
const PLOT_REACH_M = 40;
const UNNAMED = "una calle sin nombre";

const integer = new Intl.NumberFormat("es-CL");

/** Calle que cada acceso marcado tiene al frente en la red del mapa. */
export function accessFronts(data: TwinData, marks: AccessMarks): AccessFronts {
  const fronts: AccessFronts = {};
  for (const side of ACCESS_SIDES) {
    const mark = marks[side];
    if (mark) fronts[side] = snapToStreet(data, mark.u, mark.v, STREET_REACH_M);
  }
  return fronts;
}

/** Por qué un clic no sirve para marcar un acceso, o null si sirve. */
export function accessProblem(data: TwinData, plot: WorkPoint[], mark: WorkPoint): string | null {
  const onPlot = insidePlot(plot, mark.u, mark.v) || distToPlot(plot, mark.u, mark.v) * data.mpu <= PLOT_REACH_M;
  if (!onPlot) return "Eso queda fuera del terreno. Haz clic en el borde del terreno que da a la calle.";
  if (!snapToStreet(data, mark.u, mark.v, STREET_REACH_M)) return "Ahí no hay una calle cerca. Haz clic en el borde del terreno que da a una calle.";
  return null;
}

/** Los accesos como los pide el modelo, o undefined si no se marcó ninguno. */
export function markedAccess(marks: AccessMarks): MarkedAccess | undefined {
  const request: MarkedAccess = {};
  for (const side of ACCESS_SIDES) {
    const mark = marks[side];
    if (mark) request[side] = { lon: uToLon(mark.u), lat: vToLat(mark.v) };
  }
  return request.entrada || request.salida ? request : undefined;
}

/** Marca de un acceso sobre el mapa: dónde se marcó y el punto de la calle que tiene al frente. */
export interface GateMark extends WorkPoint {
  lado: AccessSide | "ambas";
  calle: WorkPoint;
}

export function gateMarks(marks: AccessMarks, fronts: AccessFronts): GateMark[] {
  const sides = ACCESS_SIDES.filter((side) => marks[side]);
  return sides.map((side) => {
    const mark = marks[side]!;
    const front = fronts[side];
    return { u: mark.u, v: mark.v, lado: sides.length === 1 ? "ambas" : side, calle: front ? { u: front.u, v: front.v } : mark };
  });
}

/**
 * Dónde quedan los portones de la simulación y por dónde cruzan los autos el borde del terreno.
 *
 * Args:
 *   marks: lo marcado en el mapa.
 *   fronts: calle que cada acceso tiene al frente en la red del mapa.
 *   effect: lo que hizo el modelo con los accesos; undefined si no los leyó o todavía no responde.
 *   at: paso de longitud y latitud a unidades del mapa.
 *
 * Returns:
 *   El portón de entrada y el de salida, o null si no hay accesos marcados o no tienen una calle al frente.
 */
export function gateSpots(
  marks: AccessMarks,
  fronts: AccessFronts,
  effect: MarkedAccessEffect | undefined,
  at: (p: { lon: number; lat: number }) => WorkPoint,
): { in: GateSpot; out: GateSpot } | null {
  const other = (side: AccessSide): AccessSide => (side === "entrada" ? "salida" : "entrada");
  // Un lado sin marcar pasa por el punto del otro.
  const door = (side: AccessSide) => marks[side] ?? marks[other(side)];
  if (!door("entrada")) return null;
  if (effect) {
    const { entrada, salida } = effect;
    if (!entrada || !salida) return null;
    const spot = (gate: AccessGate, side: AccessSide): GateSpot => ({ ...at(gate.punto), seg: gate.tramo, street: gate.calle, door: door(side) });
    return { in: spot(entrada, "entrada"), out: spot(salida, "salida") };
  }
  // Sin la respuesta del modelo, los autos del mapa pasan por la calle que cada punto tiene al frente.
  const local = (side: AccessSide): GateSpot | null => {
    const front = fronts[side] ?? fronts[other(side)];
    return front ? { u: front.u, v: front.v, seg: "", street: front.name, door: door(side) } : null;
  };
  const entry = local("entrada");
  const exit = local("salida");
  return entry && exit ? { in: entry, out: exit } : null;
}

/** Cómo nombrar el acceso del proyecto cuando el modelo usó la entrada y la salida marcadas; null si no las usó. */
export function accessSummary(effect: MarkedAccessEffect | undefined): string | null {
  if (!effect?.entrada || !effect.salida) return null;
  const { entrada, salida } = effect;
  if (entrada.tramo === salida.tramo) return `acceso por ${entrada.calle || UNNAMED}`;
  return `entrada por ${entrada.calle || UNNAMED} y salida por ${salida.calle || UNNAMED}`;
}

export interface AccessItem {
  side: AccessSide;
  label: string;
  /** Lo que hizo en el último cálculo; null si el proyecto no se ha simulado o el modelo no leyó los accesos. */
  effect: string | null;
}

function load(gate: AccessGate, limitPct: number): string {
  const { hoy, con_proyecto: after } = gate.saturacion_pct;
  if (after === hoy) return `Su calle sigue en ${hoy} % de saturación.`;
  return `Su calle pasa del ${hoy} % al ${after} % de saturación${after > limitPct ? `, sobre el tope del ${limitPct} %` : ""}.`;
}

function cars(gate: AccessGate): string {
  return integer.format(gate.veh_h_punta);
}

/**
 * Los accesos marcados, como se listan en el panel.
 *
 * Args:
 *   marks: lo marcado en el mapa.
 *   fronts: calle que cada uno tiene al frente en la red del mapa.
 *   effect: lo que el modelo hizo con ellos, si el proyecto ya se simuló y el modelo los leyó.
 *   limitPct: saturación máxima que aceptan los criterios, en porcentaje.
 */
export function accessItems(marks: AccessMarks, fronts: AccessFronts, effect: MarkedAccessEffect | undefined, limitPct: number): AccessItem[] {
  const sides = ACCESS_SIDES.filter((side) => marks[side]);
  const single = sides.length === 1;
  return sides.map((side): AccessItem => {
    const name = single ? "Entrada y salida" : side === "entrada" ? "Entrada" : "Salida";
    if (effect?.sin_calle.includes(side)) {
      return { side, label: `${name} sin calle al frente`, effect: "El modelo no encontró una calle junto a ese punto. Muévela al borde del terreno que da a una calle." };
    }
    const gate = effect?.[side];
    const label = `${name} por ${(gate ? gate.calle : fronts[side]?.name) || UNNAMED}`;
    if (!effect || !gate) return { side, label, effect: null };
    const flow = single
      ? `Entran hasta ${cars(effect.entrada ?? gate)} autos por hora y salen hasta ${cars(effect.salida ?? gate)}.`
      : `${side === "entrada" ? "Entran" : "Salen"} hasta ${cars(gate)} autos por hora.`;
    return { side, label, effect: `${flow} ${load(gate, limitPct)}` };
  });
}
