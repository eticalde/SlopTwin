import type { Segment } from "../data";
import { pointAt, type PointOnLine } from "../geo";
import { controlDelay, GATE_MARK_M, type MicroNet, TURN_LEFT, TURN_STRAIGHT } from "./network";

/** Acceso marcado en el terreno: el tramo que eligió el modelo y el punto de la calle que tiene al frente. */
export interface GateSpot {
  u: number;
  v: number;
  /** Id del tramo, con su sentido. */
  seg: string;
  street: string;
}

/** Viajes en auto de un proyecto: de dónde salen y por dónde llegan, para simularlos auto por auto. */
export interface ProjectTrips {
  /** Vértices del terreno, en unidades del mapa. */
  plot: { u: number; v: number }[];
  /** Calle por la que entran y salen los autos. */
  street: string;
  /** Punto de esa calle donde el modelo carga los viajes; el portón queda lo más cerca posible. */
  near: { u: number; v: number } | null;
  /** Entrada y salida marcadas en el terreno: los autos llegan a una y parten de la otra. */
  gates: { in: GateSpot; out: GateSpot } | null;
  /** Autos por hora que llegan y que salen, en cada hora del día. */
  arrive: number[];
  leave: number[];
}

export interface TripGate {
  link: number;
  x: number;
  side: number;
  u: number;
  v: number;
}

/** Rutas de los autos de un proyecto sobre la red. */
export interface TripPlan {
  trips: ProjectTrips;
  /** Portón por el que entran los autos y portón por el que salen; son el mismo si no se marcaron por separado. */
  gate: TripGate;
  gateOut: TripGate;
  /** Por destino, el arco que sigue desde cada arco. El destino 0 es la entrada del proyecto; los demás, salidas de la red. */
  hops: Int32Array[];
  /** Entradas a la red desde las que se llega al proyecto, con su peso acumulado. */
  entries: Int32Array;
  entryCum: Float32Array;
  /** Salidas de la red a las que se llega desde el proyecto: la salida k es el destino k + 1. */
  exits: Int32Array;
  exitCum: Float32Array;
}

const NONE = -1;
const GATE_STEP_M = 4;
const GATE_SPAN_M = 16;
// Segundos que cuesta virar, para que las rutas prefieran seguir derecho.
const TURN_S = 4;
const LEFT_TURN_S = 12;
const MAX_EXITS = 40;

const p: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

/** Distancia de un punto al borde del terreno, en unidades del mapa. */
export function distToPlot(plot: ProjectTrips["plot"], u: number, v: number): number {
  let best = Infinity;
  for (let i = 0; i < plot.length; i++) {
    const a = plot[i];
    const b = plot[(i + 1) % plot.length];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const len2 = du * du + dv * dv || 1;
    const f = Math.min(Math.max(((u - a.u) * du + (v - a.v) * dv) / len2, 0), 1);
    best = Math.min(best, Math.hypot(u - (a.u + f * du), v - (a.v + f * dv)));
  }
  return best;
}

/**
 * El portón del proyecto: sobre su calle de acceso, junto al acceso del modelo o, si no hay, al terreno.
 * Con un acceso marcado va en el tramo que eligió el modelo, lo más cerca posible de su punto.
 */
function placeGate(net: MicroNet, trips: ProjectTrips, spot: GateSpot | null = null): TripGate | null {
  const segs = net.data.segments;
  const mpu = net.data.mpu;
  const cu = trips.plot.reduce((sum, q) => sum + q.u, 0) / trips.plot.length;
  const cv = trips.plot.reduce((sum, q) => sum + q.v, 0) / trips.plot.length;
  const street = (spot ? spot.street : trips.street).trim().toLowerCase();
  const near = spot ?? trips.near;
  const search = (allow: (seg: Segment) => boolean): TripGate | null => {
    let best: TripGate | null = null;
    let bestCost = Infinity;
    for (let l = 0; l < net.nLinks; l++) {
      const seg = segs[net.seg[l]];
      if (net.rank[l] >= 5 || !allow(seg)) continue;
      const span = net.len[l] - net.a[l] - net.b[l];
      const lo = net.a[l] + Math.max(6, Math.min(30, span / 3));
      const hi = net.len[l] - net.b[l] - 10;
      if (span < GATE_SPAN_M || hi < lo) continue;
      const curb = seg.laneLines[seg.laneLines.length - 1];
      for (let x = lo; x <= hi; x += GATE_STEP_M) {
        pointAt(curb, net.s0[l] + x, p);
        const right = (cu - p.u) * -p.dv + (cv - p.v) * p.du >= 0;
        // En una calle de dos sentidos sirve el sentido que deja el terreno a la derecha.
        const away = near
          ? Math.hypot(near.u - p.u, near.v - p.v)
          : distToPlot(trips.plot, p.u, p.v) + 0.02 * Math.hypot(cu - p.u, cv - p.v);
        const cost = away * mpu + (right || seg.oneway ? 0 : 40);
        if (cost >= bestCost) continue;
        bestCost = cost;
        best = { link: l, x, side: right || !seg.oneway ? 1 : -1, u: 0, v: 0 };
      }
    }
    return best;
  };
  const gate =
    (spot ? search((seg) => seg.id === spot.seg) : null) ??
    (street ? search((seg) => seg.name.toLowerCase().includes(street)) : null) ??
    search(() => true);
  if (!gate) return null;
  const lines = segs[net.seg[gate.link]].laneLines;
  pointAt(gate.side > 0 ? lines[lines.length - 1] : lines[0], net.s0[gate.link] + gate.x, p);
  const off = (gate.side * GATE_MARK_M) / mpu;
  gate.u = p.u - p.dv * off;
  gate.v = p.v + p.du * off;
  return gate;
}

/** Arco que sigue desde cada arco para llegar a `dest` por el camino más rápido; NONE donde no se llega. */
function hopsTo(net: MicroNet, preds: Int32Array[], time: Float64Array, dest: number): Int32Array {
  const cost = new Float64Array(net.nLinks).fill(Infinity);
  const hop = new Int32Array(net.nLinks).fill(NONE);
  const heapCost: number[] = [0];
  const heapLink: number[] = [dest];
  cost[dest] = 0;
  while (heapLink.length) {
    const c = heapCost[0];
    const j = heapLink[0];
    const lastCost = heapCost.pop()!;
    const lastLink = heapLink.pop()!;
    if (heapLink.length) {
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= heapLink.length) break;
        if (child + 1 < heapLink.length && heapCost[child + 1] < heapCost[child]) child++;
        if (heapCost[child] >= lastCost) break;
        heapCost[i] = heapCost[child];
        heapLink[i] = heapLink[child];
        i = child;
      }
      heapCost[i] = lastCost;
      heapLink[i] = lastLink;
    }
    if (c > cost[j]) continue;
    const list = preds[j];
    for (let q = 0; q < list.length; q += 2) {
      const l = list[q];
      const kind = net.turnKind[list[q + 1]];
      const cand = c + time[l] + (kind === TURN_STRAIGHT ? 0 : kind === TURN_LEFT ? LEFT_TURN_S : TURN_S);
      if (cand >= cost[l]) continue;
      cost[l] = cand;
      hop[l] = j;
      let i = heapLink.length;
      heapCost.push(cand);
      heapLink.push(l);
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heapCost[parent] <= cand) break;
        heapCost[i] = heapCost[parent];
        heapLink[i] = heapLink[parent];
        i = parent;
      }
      heapCost[i] = cand;
      heapLink[i] = l;
    }
  }
  return hop;
}

function cumulative(weights: number[]): Float32Array {
  const total = weights.reduce((sum, w) => sum + w, 0) || 1;
  let acc = 0;
  const cum = Float32Array.from(weights, (w) => (acc += w / total));
  return cum;
}

/**
 * Prepara las rutas de los autos de un proyecto: llegan desde las entradas de la red hasta su
 * portón de entrada y salen por el de salida hacia las salidas de la red, en proporción a los autos
 * que mueve cada una al día.
 */
export function planTrips(net: MicroNet, trips: ProjectTrips, v0: Float32Array): TripPlan | null {
  if (trips.plot.length < 3) return null;
  const marked = trips.gates;
  const gate = placeGate(net, trips, marked?.in);
  if (!gate) return null;
  const apart = marked && (marked.out.seg !== marked.in.seg || marked.out.u !== marked.in.u || marked.out.v !== marked.in.v);
  const gateOut = (apart ? placeGate(net, trips, marked.out) : null) ?? gate;
  const segs = net.data.segments;
  const time = new Float64Array(net.nLinks);
  const daily = new Float64Array(net.nLinks);
  for (let l = 0; l < net.nLinks; l++) {
    const flow = segs[net.seg[l]].baseFlow;
    let sum = 0;
    for (let b = 0; b < flow.length; b++) sum += flow[b];
    daily[l] = sum / flow.length;
    time[l] = net.len[l] / v0[l] + controlDelay(net, l, daily[l]);
  }
  const incoming: number[][] = Array.from({ length: net.nLinks }, () => []);
  for (let l = 0; l < net.nLinks; l++) {
    for (let k = net.turnStart[l]; k < net.turnStart[l + 1]; k++) incoming[net.turnTo[k]].push(l, k);
  }
  const preds = incoming.map((list) => Int32Array.from(list));

  const toGate = hopsTo(net, preds, time, gate.link);
  const entries: number[] = [];
  for (let l = 0; l < net.nLinks; l++) if (net.entry[l] && toGate[l] !== NONE) entries.push(l);

  const candidates: number[] = [];
  for (let l = 0; l < net.nLinks; l++) if (net.exit[l] && l !== gateOut.link) candidates.push(l);
  candidates.sort((a, b) => daily[b] - daily[a]);
  const hops = [toGate];
  const exits: number[] = [];
  for (const exit of candidates) {
    if (exits.length >= MAX_EXITS) break;
    const hop = hopsTo(net, preds, time, exit);
    if (hop[gateOut.link] === NONE) continue;
    hops.push(hop);
    exits.push(exit);
  }
  if (!entries.length || !exits.length) return null;
  return {
    trips,
    gate,
    gateOut,
    hops,
    entries: Int32Array.from(entries),
    entryCum: cumulative(entries.map((l) => daily[l] + 1)),
    exits: Int32Array.from(exits),
    exitCum: cumulative(exits.map((l) => daily[l] + 1)),
  };
}

/** Lo que una tipología dice de sus viajes: cuántos por hora respecto de la punta y qué parte llega. */
export interface TripProfile {
  perfil?: Record<string, number>;
  cuota_entrada?: number | Record<string, number>;
}

function arrivingShare(hour: number, share: TripProfile["cuota_entrada"]): number {
  if (typeof share === "number") return share;
  if (share) return share[hour] ?? 0.5;
  return hour < 15 ? 0.6 : hour < 20 ? 0.5 : 0.35;
}

/** Reparte la punta de viajes en auto del proyecto en las horas del día, con las reglas del modelo. */
export function tripsOf(
  peak: number,
  type: TripProfile | undefined,
  street: string,
  plot: ProjectTrips["plot"],
  near: ProjectTrips["near"] = null,
  gates: ProjectTrips["gates"] = null,
): ProjectTrips | null {
  const profile = type?.perfil;
  if (!profile || peak <= 0 || plot.length < 3) return null;
  const top = Math.max(...Object.values(profile), 1e-6);
  const arrive = new Array<number>(24).fill(0);
  const leave = new Array<number>(24).fill(0);
  for (const [key, factor] of Object.entries(profile)) {
    const hour = Number(key);
    const cars = (peak * factor) / top;
    const share = arrivingShare(hour, type.cuota_entrada);
    arrive[hour] = cars * share;
    leave[hour] = cars * (1 - share);
  }
  return { plot, street, near, gates, arrive, leave };
}
