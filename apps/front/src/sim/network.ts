import type { Source, SourceKind, TwinData } from "../data";
import { latToV, lonToU, pointAt, type PointOnLine } from "../geo";
import { CLASS_RANK } from "../scale";

export const GREEN = 0;
export const YELLOW = 1;
export const RED = 2;

export const CTRL_FREE = 0;
export const CTRL_SIGNAL = 1;
export const CTRL_YIELD = 2;
export const CTRL_EQUAL = 3;

export const TURN_STRAIGHT = 0;
export const TURN_RIGHT = 1;
export const TURN_LEFT = 2;

const CYCLE_S = 90;
const YELLOW_S = 3;
const ALL_RED_S = 2;
const PED_GREEN_S = 14;
// Velocidad de la onda verde entre semáforos de un mismo eje.
const PROGRESSION_MS = 11;
const SIGNAL_RADIUS_M = 32;
const MIDBLOCK_M = 12;
// Una calle nueva empalma con las que pasan a esta distancia de su extremo.
const JOIN_M = 1;
const SHORT_APPROACH_M = 28;
// Semáforos unidos por un tramo más corto que esto son un mismo cruce y comparten programa.
const SAME_JUNCTION_M = 45;
// Cuánto pesa parecerse al flujo de los datos frente a conservar los autos en cada arco.
const PULL = 0.02;
const PULL_MEASURED = 0.3;
// Cuánto pesa mantener el reparto de giros de cada cruce, y no pasar la capacidad del arco.
const TURN_PULL = 0.5;
const CAP_PULL = 1;
// Cuánto pesa que cada fuente mueva los autos que le tocan a esa hora.
const GATE_PULL = 0.02;
const BALANCE_SWEEPS = 600;
const BALANCE_RELAX = 1.6;
const DUAL_EVERY = 20;
const FURNESS_ROUNDS = 6;
// Una fuente mueve hasta este múltiplo de su flujo punta estimado.
const GATE_FACTOR = 1.5;
// Un nodo suelto a menos de esto del borde del área es orilla de la red: por ahí entran y salen autos.
const EDGE_M = 80;
// El portón de una fuente queda sobre el eje de su calle; la cuadra tiene que dar para entrar y salir.
const GATE_SNAP_M = 6;
const GATE_SPAN_M = 16;
const GATE_SHIFT_M = 60;
// Casas: autos por hora que mueve en su punta cada metro de cuadra, y la clase de calle más grande que las lleva.
const HOUSE_CARS_PER_M = 0.02;
const HOUSE_RANK = 1;
// La marca del portón va en la vereda, a esta distancia del eje de la pista del borde.
export const GATE_MARK_M = 6.5;

function day(night: number, ...spans: [number, number, number][]): Float32Array {
  const levels = new Float32Array(24).fill(night);
  for (const [from, to, level] of spans) for (let h = from; h < to; h++) levels[h] = level;
  return levels;
}

/** Parte de su flujo punta que mueve cada tipo de recinto a cada hora del día. */
const ACTIVITY: Record<SourceKind, Float32Array> = {
  parking: day(0.1, [6, 23, 1]),
  retail: day(0.05, [8, 10, 0.4], [10, 21, 1], [21, 23, 0.4]),
  industry: day(0.15, [6, 20, 1]),
  school: day(0.03, [6, 9, 1], [9, 12, 0.2], [12, 18, 0.7], [18, 19, 0.3]),
  health: day(0.25, [7, 21, 1]),
  fuel: day(0.3, [6, 23, 1]),
  sport: day(0.03, [7, 17, 0.4], [17, 23, 1]),
  housing: day(0.2, [5, 23, 1]),
  building: day(0.1, [7, 21, 1]),
};

/** Parte de los viajes de un recinto que son salidas: en la mañana se sale de la casa y se llega al trabajo. */
function outShare(kind: SourceKind, hour: number): number {
  if (kind === "retail" || kind === "fuel" || kind === "sport") return 0.5;
  const share = hour < 12 ? 0.2 : hour >= 16 ? 0.8 : 0.5;
  return kind === "housing" ? 1 - share : share;
}

// Autos por hora y pista que evacúa una línea de detención con verde permanente, y sin cruce.
const SATURATION_VPH = 1500;
const FREE_VPH = 1750;
// Autos por hora que evacúa en total un cruce entre calles iguales, sin semáforo.
const EQUAL_NODE_VPH = 1000;
// Se carga cada cruce hasta esta parte de su capacidad, para que las colas se vacíen.
const LOAD_FACTOR = 0.9;

export interface SignalPlan {
  id: string;
  u: number;
  v: number;
  cycle: number;
  offset: number;
  green: [number, number];
  approaches: number[];
}

/** Demanda de un intervalo de 15 minutos, ya repartida en giros, entradas y salidas. */
export interface Demand {
  /** Autos por hora en cada arco, ajustados para conservar el flujo en los cruces. */
  flow: Float32Array;
  /** Probabilidad acumulada de cada giro entre los autos que llegan al final del arco. */
  cum: Float32Array;
  /** 1 si el que llega al final del arco sale ahí de la red. */
  sink: Uint8Array;
  /** Parte de los autos que entran al arco y terminan su viaje en una de sus fuentes. */
  ends: Float32Array;
  /** Autos por segundo que entran por el inicio del arco, desde la orilla de la red. */
  src: Float32Array;
  srcLinks: Int32Array;
  /** Autos por segundo que salen de las fuentes del arco. */
  gate: Float32Array;
  gateLinks: Int32Array;
}

/** Por dónde entran y salen los autos de una fuente. */
export interface Gate {
  /** Índice de la fuente entre las de la red. */
  source: number;
  /** Es el portón de las casas de una cuadra de barrio, y no el de un recinto marcado. */
  house: boolean;
  link: number;
  /** Posición a lo largo del arco. */
  x: number;
  /** 1 si el recinto queda a la derecha de la calle; -1 si queda a la izquierda. */
  side: number;
  /** Dónde va su marca en el mapa: en la vereda, frente al portón. */
  u: number;
  v: number;
}

export interface MicroNet {
  data: TwinData;
  nLinks: number;
  nNodes: number;
  nLanes: number;
  seg: Int32Array;
  from: Int32Array;
  to: Int32Array;
  /** Dónde parte el arco sobre el eje de su tramo, en metros. */
  s0: Float64Array;
  len: Float64Array;
  lanes: Uint8Array;
  laneBase: Int32Array;
  /** Largo del cruce al entrar al arco. */
  a: Float32Array;
  /** La línea de detención queda en len - b. */
  b: Float32Array;
  hx0: Float32Array;
  hy0: Float32Array;
  hx1: Float32Array;
  hy1: Float32Array;
  rank: Uint8Array;
  rev: Int32Array;
  ctrl: Uint8Array;
  signal: Int32Array;
  group: Uint8Array;
  /** Acceso de frente en el mismo cruce, que no estorba. */
  opposite: Int32Array;
  /** Arco de la cuadra anterior que sigue derecho hacia este. */
  feeder: Int32Array;
  /** Accesos con preferencia que cruzan a este. */
  conflicts: Int32Array[];
  /** Accesos con preferencia que se juntan con este sin cruzarlo. */
  merges: Int32Array[];
  /** Todos los accesos que cruzan a este, con o sin preferencia. */
  crossers: Int32Array[];
  bbox: Float64Array;
  nodeU: Float64Array;
  nodeV: Float64Array;
  ins: number[][];
  outs: number[][];
  free: Uint8Array;
  /** Nodos de la orilla de la red: por ahí entran y salen autos. */
  edge: Uint8Array;
  /** Arcos por cuyo inicio entran autos desde la orilla, y por cuyo fin salen. */
  entry: Uint8Array;
  exit: Uint8Array;
  /** Fuentes de autos: los recintos marcados en los datos y, después, las casas de cada cuadra de barrio. */
  sources: Source[];
  /** Portones de las fuentes de autos y, por arco, los que dan a él. */
  gates: Gate[];
  gatesOf: (Int32Array | null)[];
  turnStart: Int32Array;
  turnTo: Int32Array;
  turnSeed: Float32Array;
  turnKind: Uint8Array;
  turnSpeed: Float32Array;
  /** Pistas desde las que se puede hacer cada giro, de turnLo a turnHi. */
  turnLo: Uint8Array;
  turnHi: Uint8Array;
  /** Giros por los que puede pasar un auto que viene de la orilla o de una fuente y va a otra. */
  turnLive: Uint8Array;
  signals: SignalPlan[];
  demand: Map<number, Demand>;
  /** Demanda del intervalo que viene, a medio calcular. */
  pending: Balance | null;
}

interface Cut {
  s: number;
  node: number;
}

const scratch: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

/** Estado de la luz de un grupo de accesos a la hora t. */
export function signalState(plan: SignalPlan, group: number, t: number): number {
  let tau = (t - plan.offset) % plan.cycle;
  if (tau < 0) tau += plan.cycle;
  const [gA, gB] = plan.green;
  if (group === 0) return tau < gA ? GREEN : tau < gA + YELLOW_S ? YELLOW : RED;
  const startB = gA + YELLOW_S + ALL_RED_S;
  if (tau < startB) return RED;
  return tau < startB + gB ? GREEN : tau < startB + gB + YELLOW_S ? YELLOW : RED;
}

/**
 * Segundo del ciclo, contado desde el desfase del plan, en que se enciende el verde de un grupo de accesos.
 *
 * Args:
 *   plan: el plan del semáforo.
 *   group: el grupo de accesos, 0 o 1.
 *
 * Returns:
 *   Segundos desde el inicio del ciclo.
 */
export function greenStart(plan: SignalPlan, group: number): number {
  return group === 0 ? 0 : plan.green[0] + YELLOW_S + ALL_RED_S;
}

/** Segundos que le quedan a la luz amarilla del grupo; 0 si no está en amarillo. */
export function yellowLeft(plan: SignalPlan, group: number, t: number): number {
  let tau = (t - plan.offset) % plan.cycle;
  if (tau < 0) tau += plan.cycle;
  const [gA, gB] = plan.green;
  const end = group === 0 ? gA + YELLOW_S : gA + 2 * YELLOW_S + ALL_RED_S + gB;
  return tau >= end - YELLOW_S && tau < end ? end - tau : 0;
}

function halfWidth(data: TwinData, seg: number): number {
  const s = data.segments[seg];
  return s.oneway ? s.bandWidth / 2 + 0.5 : s.bandWidth + 0.8;
}

export function buildNet(data: TwinData): MicroNet {
  const segs = data.segments;
  const mpu = data.mpu;

  // Vértices que comparten dos calles distintas: ahí se cortan los tramos.
  const firstWay = new Map<string, number>();
  const shared = new Set<string>();
  for (const seg of segs) {
    const { u, v } = seg.center;
    for (let i = 0; i < u.length; i++) {
      const key = `${u[i]},${v[i]}`;
      const prev = firstWay.get(key);
      if (prev === undefined) firstWay.set(key, seg.osm_id);
      else if (prev !== seg.osm_id) shared.add(key);
    }
  }

  const nodeIndex = new Map<string, number>();
  const nodeUs: number[] = [];
  const nodeVs: number[] = [];
  const nodeOf = (key: string, u: number, v: number) => {
    let n = nodeIndex.get(key);
    if (n === undefined) {
      n = nodeUs.length;
      nodeIndex.set(key, n);
      nodeUs.push(u);
      nodeVs.push(v);
    }
    return n;
  };

  const cuts: Cut[][] = segs.map((seg) => {
    const { u, v, cum } = seg.center;
    const list: Cut[] = [];
    for (let i = 0; i < u.length; i++) {
      const key = `${u[i]},${v[i]}`;
      if (i === 0 || i === u.length - 1 || shared.has(key)) list.push({ s: cum[i], node: nodeOf(key, u[i], v[i]) });
    }
    return list;
  });

  // Una calle nueva puede empalmar a media cuadra: ahí también se cortan las calles que toca.
  segs.forEach((seg) => {
    if (!seg.obra || seg.dir !== "fwd") return;
    const ends = seg.center;
    const pad = JOIN_M / mpu;
    for (const i of [0, ends.u.length - 1]) {
      const pu = ends.u[i];
      const pv = ends.v[i];
      const key = `${pu},${pv}`;
      if (shared.has(key)) continue;
      segs.forEach((other, oi) => {
        if (other.osm_id === seg.osm_id) return;
        const [u0, v0, u1, v1] = other.center.bbox;
        if (pu < u0 - pad || pu > u1 + pad || pv < v0 - pad || pv > v1 + pad) return;
        const { u, v, cum } = other.center;
        let best = Infinity;
        let bestS = 0;
        for (let j = 0; j + 1 < u.length; j++) {
          const du = u[j + 1] - u[j];
          const dv = v[j + 1] - v[j];
          const len2 = du * du + dv * dv || 1;
          const f = Math.min(Math.max(((pu - u[j]) * du + (pv - v[j]) * dv) / len2, 0), 1);
          const d = Math.hypot(pu - (u[j] + f * du), pv - (v[j] + f * dv)) * mpu;
          if (d < best) {
            best = d;
            bestS = cum[j] + f * (cum[j + 1] - cum[j]);
          }
        }
        if (best <= JOIN_M) cuts[oi].push({ s: bestS, node: nodeOf(key, pu, pv) });
      });
    }
  });

  // Cruces de verdad: nodos donde se juntan calles que no van en la misma línea.
  const dirs: number[][] = nodeUs.map(() => []);
  segs.forEach((seg, si) => {
    for (const cut of cuts[si]) {
      for (const ds of [-1, 1]) {
        const s = cut.s + ds;
        if (s < 0 || s > seg.center.length) continue;
        pointAt(seg.center, s, scratch);
        dirs[cut.node].push(scratch.du, scratch.dv);
      }
    }
  });
  const crossing = dirs.map((d) => {
    for (let i = 0; i < d.length; i += 2) {
      for (let j = i + 2; j < d.length; j += 2) if (Math.abs(d[i] * d[j + 1] - d[i + 1] * d[j]) > 0.35) return true;
    }
    return false;
  });

  // Semáforos: cada uno toma los cruces cercanos; si no hay ninguno, es un paso peatonal a media cuadra.
  const nodeSignal: number[] = nodeUs.map(() => -1);
  const nodeSignalDist: number[] = nodeUs.map(() => Infinity);
  const claim = (node: number, signal: number, dist: number) => {
    if (dist >= nodeSignalDist[node]) return;
    nodeSignal[node] = signal;
    nodeSignalDist[node] = dist;
  };
  data.signals.forEach((sig, k) => {
    const radius = Math.min(SIGNAL_RADIUS_M + 3 * Math.max(0, sig.heads - 4), 48);
    const near: number[] = [];
    let found = false;
    for (let n = 0; n < nodeUs.length; n++) {
      const d = Math.hypot(nodeUs[n] - sig.u, nodeVs[n] - sig.v) * mpu;
      if (d > radius) continue;
      near.push(n, d);
      if (crossing[n]) found = true;
    }
    if (found) {
      for (let q = 0; q < near.length; q += 2) claim(near[q], k, near[q + 1]);
      return;
    }
    const pad = MIDBLOCK_M / mpu;
    segs.forEach((seg, si) => {
      const [u0, v0, u1, v1] = seg.center.bbox;
      if (sig.u < u0 - pad || sig.u > u1 + pad || sig.v < v0 - pad || sig.v > v1 + pad) return;
      const { u, v, cum } = seg.center;
      let best = Infinity;
      let bestS = 0;
      for (let i = 0; i + 1 < u.length; i++) {
        const du = u[i + 1] - u[i];
        const dv = v[i + 1] - v[i];
        const len2 = du * du + dv * dv || 1;
        const f = Math.min(Math.max(((sig.u - u[i]) * du + (sig.v - v[i]) * dv) / len2, 0), 1);
        const d = Math.hypot(sig.u - (u[i] + f * du), sig.v - (v[i] + f * dv)) * mpu;
        if (d < best) {
          best = d;
          bestS = cum[i] + f * (cum[i + 1] - cum[i]);
        }
      }
      if (best > MIDBLOCK_M) return;
      const near = cuts[si].find((c) => Math.abs(c.s - bestS) < 8);
      if (near) {
        claim(near.node, k, best);
        return;
      }
      pointAt(seg.center, bestS, scratch);
      const node = nodeOf(`mid:${sig.id}:${seg.osm_id}`, scratch.u, scratch.v);
      if (node === nodeSignal.length) {
        nodeSignal.push(-1);
        nodeSignalDist.push(Infinity);
      }
      claim(node, k, best);
      cuts[si].push({ s: bestS, node });
    });
  });

  const nNodes = nodeUs.length;
  const linkSeg: number[] = [];
  const linkFrom: number[] = [];
  const linkTo: number[] = [];
  const linkS0: number[] = [];
  const linkLen: number[] = [];
  segs.forEach((_, si) => {
    const list = cuts[si].sort((p, q) => p.s - q.s);
    for (let i = 0; i + 1 < list.length; i++) {
      const length = list[i + 1].s - list[i].s;
      if (length < 0.05) continue;
      linkSeg.push(si);
      linkFrom.push(list[i].node);
      linkTo.push(list[i + 1].node);
      linkS0.push(list[i].s);
      linkLen.push(length);
    }
  });

  const nLinks = linkSeg.length;
  const net: MicroNet = {
    data,
    nLinks,
    nNodes,
    nLanes: 0,
    seg: Int32Array.from(linkSeg),
    from: Int32Array.from(linkFrom),
    to: Int32Array.from(linkTo),
    s0: Float64Array.from(linkS0),
    len: Float64Array.from(linkLen),
    lanes: new Uint8Array(nLinks),
    laneBase: new Int32Array(nLinks),
    a: new Float32Array(nLinks),
    b: new Float32Array(nLinks),
    hx0: new Float32Array(nLinks),
    hy0: new Float32Array(nLinks),
    hx1: new Float32Array(nLinks),
    hy1: new Float32Array(nLinks),
    rank: new Uint8Array(nLinks),
    rev: new Int32Array(nLinks).fill(-1),
    ctrl: new Uint8Array(nLinks),
    signal: new Int32Array(nLinks).fill(-1),
    group: new Uint8Array(nLinks),
    opposite: new Int32Array(nLinks).fill(-1),
    feeder: new Int32Array(nLinks).fill(-1),
    conflicts: [],
    merges: [],
    crossers: [],
    bbox: new Float64Array(nLinks * 4),
    nodeU: Float64Array.from(nodeUs),
    nodeV: Float64Array.from(nodeVs),
    ins: Array.from({ length: nNodes }, () => []),
    outs: Array.from({ length: nNodes }, () => []),
    free: new Uint8Array(nNodes),
    edge: new Uint8Array(nNodes),
    entry: new Uint8Array(nLinks),
    exit: new Uint8Array(nLinks),
    sources: [],
    gates: [],
    gatesOf: [],
    turnStart: new Int32Array(nLinks + 1),
    turnTo: new Int32Array(0),
    turnSeed: new Float32Array(0),
    turnKind: new Uint8Array(0),
    turnSpeed: new Float32Array(0),
    turnLo: new Uint8Array(0),
    turnHi: new Uint8Array(0),
    turnLive: new Uint8Array(0),
    signals: [],
    demand: new Map(),
    pending: null,
  };

  const byEnds = new Map<string, number>();
  const pad = 25 / mpu;
  for (let l = 0; l < nLinks; l++) {
    const seg = segs[net.seg[l]];
    const length = net.len[l];
    net.lanes[l] = seg.lanes;
    net.laneBase[l] = net.nLanes;
    net.nLanes += seg.lanes;
    net.rank[l] = CLASS_RANK[seg.cls] ?? 1;
    const eps = Math.min(0.5, length * 0.25);
    pointAt(seg.center, net.s0[l] + eps, scratch);
    net.hx0[l] = scratch.du;
    net.hy0[l] = scratch.dv;
    pointAt(seg.center, net.s0[l] + length - eps, scratch);
    net.hx1[l] = scratch.du;
    net.hy1[l] = scratch.dv;
    net.outs[net.from[l]].push(l);
    net.ins[net.to[l]].push(l);
    byEnds.set(`${seg.osm_id}:${net.from[l]}:${net.to[l]}`, l);

    let u0 = Infinity;
    let v0 = Infinity;
    let u1 = -Infinity;
    let v1 = -Infinity;
    const { u, v, cum } = seg.center;
    const grow = (pu: number, pv: number) => {
      if (pu < u0) u0 = pu;
      if (pu > u1) u1 = pu;
      if (pv < v0) v0 = pv;
      if (pv > v1) v1 = pv;
    };
    for (const s of [net.s0[l], net.s0[l] + length]) {
      pointAt(seg.center, s, scratch);
      grow(scratch.u, scratch.v);
    }
    for (let i = 0; i < u.length; i++) if (cum[i] > net.s0[l] && cum[i] < net.s0[l] + length) grow(u[i], v[i]);
    net.bbox.set([u0 - pad, v0 - pad, u1 + pad, v1 + pad], l * 4);
  }
  for (let l = 0; l < nLinks; l++) {
    net.rev[l] = byEnds.get(`${segs[net.seg[l]].osm_id}:${net.to[l]}:${net.from[l]}`) ?? -1;
  }

  // Un acceso muy corto no deja frenar: la línea de detención pasa a la cuadra anterior.
  for (let pass = 0; pass < 3; pass++) {
    for (let l = 0; l < nLinks; l++) {
      const k = nodeSignal[net.to[l]];
      if (k >= 0 && nodeSignal[net.from[l]] < 0 && net.len[l] < SHORT_APPROACH_M && net.ins[net.from[l]].length) nodeSignal[net.from[l]] = k;
    }
  }

  const root = data.signals.map((_, k) => k);
  const find = (k: number): number => (root[k] === k ? k : (root[k] = find(root[k])));
  for (let l = 0; l < nLinks; l++) {
    const k1 = nodeSignal[net.from[l]];
    const k2 = nodeSignal[net.to[l]];
    if (k1 >= 0 && k2 >= 0 && net.len[l] < SAME_JUNCTION_M && find(k1) !== find(k2)) root[find(k2)] = find(k1);
  }
  for (let n = 0; n < nNodes; n++) if (nodeSignal[n] >= 0) nodeSignal[n] = find(nodeSignal[n]);

  buildTurns(net);
  buildSignals(net, nodeSignal);
  buildPriorities(net, nodeSignal);
  buildSetbacks(net);

  for (let n = 0; n < nNodes; n++) {
    const deadEnd = net.ins[n].every((l) => net.turnStart[l + 1] === net.turnStart[l]);
    net.free[n] = !net.ins[n].length || !net.outs[n].length || deadEnd ? 1 : 0;
  }
  markEdge(net);
  buildGates(net);
  markLive(net);
  return net;
}

/** Separa la orilla de la red, por donde entran y salen autos, de las calles sin salida de adentro. */
function markEdge(net: MicroNet) {
  const { data } = net;
  const [west, south, east, north] = data.meta.bbox;
  const pad = EDGE_M / data.mpu;
  const u0 = lonToU(west) + pad;
  const u1 = lonToU(east) - pad;
  const v0 = latToV(north) + pad;
  const v1 = latToV(south) - pad;
  for (let n = 0; n < net.nNodes; n++) {
    const inside = net.nodeU[n] > u0 && net.nodeU[n] < u1 && net.nodeV[n] > v0 && net.nodeV[n] < v1;
    net.edge[n] = net.free[n] && !inside ? 1 : 0;
  }
}

/**
 * Por dónde puede haber tránsito: un auto nace en la orilla o en una fuente y termina en otra, sin
 * girar en U. Una calle que solo lleva a un pasaje sin salida y sin fuentes queda vacía.
 */
function markLive(net: MicroNet) {
  const { nLinks, turnStart, turnTo } = net;
  const nSlots = turnTo.length;
  const slotFrom = new Int32Array(nSlots);
  for (let l = 0; l < nLinks; l++) for (let k = turnStart[l]; k < turnStart[l + 1]; k++) slotFrom[k] = l;
  // Arcos a los que llega tránsito y arcos de los que el tránsito tiene salida.
  const fed = new Uint8Array(nLinks);
  const drains = new Uint8Array(nLinks);
  for (let l = 0; l < nLinks; l++) {
    const gated = net.gatesOf[l] ? 1 : 0;
    fed[l] = gated || net.edge[net.from[l]] ? 1 : 0;
    drains[l] = gated || net.edge[net.to[l]] ? 1 : 0;
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (let k = 0; k < nSlots; k++) {
      const i = slotFrom[k];
      const j = turnTo[k];
      if (fed[i] && !fed[j]) {
        fed[j] = 1;
        changed = true;
      }
      if (drains[j] && !drains[i]) {
        drains[i] = 1;
        changed = true;
      }
    }
  }
  net.turnLive = new Uint8Array(nSlots);
  for (let k = 0; k < nSlots; k++) net.turnLive[k] = fed[slotFrom[k]] && drains[turnTo[k]] ? 1 : 0;
  for (let l = 0; l < nLinks; l++) {
    net.entry[l] = net.edge[net.from[l]] && drains[l] ? 1 : 0;
    net.exit[l] = net.edge[net.to[l]] && fed[l] ? 1 : 0;
  }
}

/** Ubica el portón de cada fuente en el arco que pasa frente a ella, del lado en que queda el recinto. */
function buildGates(net: MicroNet) {
  const { data } = net;
  const segs = data.segments;
  const mpu = data.mpu;
  const linksOf: number[][] = segs.map(() => []);
  for (let l = 0; l < net.nLinks; l++) linksOf[net.seg[l]].push(l);
  const pad = GATE_SNAP_M / mpu;
  const byLink: number[][] = Array.from({ length: net.nLinks }, () => []);
  data.sources.forEach((source, k) => {
    let best: Gate | null = null;
    let bestCost = Infinity;
    segs.forEach((seg, si) => {
      if ((CLASS_RANK[seg.cls] ?? 1) >= 5) return;
      const [u0, v0, u1, v1] = seg.center.bbox;
      if (source.gateU < u0 - pad || source.gateU > u1 + pad || source.gateV < v0 - pad || source.gateV > v1 + pad) return;
      const { u, v, cum } = seg.center;
      let dist = Infinity;
      let at = 0;
      for (let i = 0; i + 1 < u.length; i++) {
        const du = u[i + 1] - u[i];
        const dv = v[i + 1] - v[i];
        const len2 = du * du + dv * dv || 1;
        const f = Math.min(Math.max(((source.gateU - u[i]) * du + (source.gateV - v[i]) * dv) / len2, 0), 1);
        const d = Math.hypot(source.gateU - (u[i] + f * du), source.gateV - (v[i] + f * dv)) * mpu;
        if (d < dist) {
          dist = d;
          at = cum[i] + f * (cum[i + 1] - cum[i]);
        }
      }
      if (dist > GATE_SNAP_M) return;
      pointAt(seg.center, at, scratch);
      const right = (source.u - source.gateU) * -scratch.dv + (source.v - source.gateV) * scratch.du >= 0;
      for (const l of linksOf[si]) {
        // Lejos del inicio de la cuadra, para que el que llega alcance a frenar.
        const span = net.len[l] - net.a[l] - net.b[l];
        const lo = net.a[l] + Math.max(6, Math.min(30, span / 3));
        const hi = net.len[l] - net.b[l] - 10;
        if (span < GATE_SPAN_M || hi < lo) continue;
        const x = Math.min(Math.max(at - net.s0[l], lo), hi);
        const shift = Math.abs(x - (at - net.s0[l]));
        if (shift > GATE_SHIFT_M) continue;
        // En una calle de dos sentidos sirve el sentido que deja el recinto a la derecha.
        const cost = dist + shift + (right || seg.oneway ? 0 : 40);
        if (cost < bestCost) {
          bestCost = cost;
          best = { source: k, house: false, link: l, x, side: right || !seg.oneway ? 1 : -1, u: 0, v: 0 };
        }
      }
    });
    if (!best) return;
    const gate = best as Gate;
    const lines = segs[net.seg[gate.link]].laneLines;
    pointAt(gate.side > 0 ? lines[lines.length - 1] : lines[0], net.s0[gate.link] + gate.x, scratch);
    const off = (gate.side * GATE_MARK_M) / mpu;
    gate.u = scratch.u - scratch.dv * off;
    gate.v = scratch.v + scratch.du * off;
    byLink[gate.link].push(net.gates.length);
    net.gates.push(gate);
  });
  net.sources = [...data.sources];
  // Las casas: en cada cuadra de una calle de barrio, un portón por donde salen y llegan los autos de sus vecinos.
  for (let l = 0; l < net.nLinks; l++) {
    if (net.rank[l] > HOUSE_RANK) continue;
    const span = net.len[l] - net.a[l] - net.b[l];
    const lo = net.a[l] + Math.max(6, Math.min(30, span / 3));
    const hi = net.len[l] - net.b[l] - 10;
    if (span < GATE_SPAN_M || hi < lo) continue;
    // Siempre en el mismo lugar de la cuadra; en una calle de un sentido, a veces del lado izquierdo.
    const where = spread(l);
    const x = lo + (hi - lo) * where;
    const seg = segs[net.seg[l]];
    const side = seg.oneway && spread(l + net.nLinks) < 0.5 ? -1 : 1;
    const lines = seg.laneLines;
    pointAt(side > 0 ? lines[lines.length - 1] : lines[0], net.s0[l] + x, scratch);
    const off = (side * GATE_MARK_M) / mpu;
    const u = scratch.u - scratch.dv * off;
    const v = scratch.v + scratch.du * off;
    byLink[l].push(net.gates.length);
    net.gates.push({ source: net.sources.length, house: true, link: l, x, side, u, v });
    net.sources.push({ id: `casas-${seg.id}-${l}`, kind: "housing", cars: HOUSE_CARS_PER_M * span, u, v, gateU: scratch.u, gateV: scratch.v });
  }
  net.gatesOf = byLink.map((list) => (list.length ? Int32Array.from(list) : null));
}

/** Número entre 0 y 1 que depende solo de `n`, para repartir cosas sin que cambien de una carga a otra. */
function spread(n: number): number {
  return (Math.imul(n + 1, 2654435761) >>> 0) / 4294967296;
}

function buildTurns(net: MicroNet) {
  const segs = net.data.segments;
  const to: number[] = [];
  const from: number[] = [];
  const seed: number[] = [];
  const kind: number[] = [];
  const speed: number[] = [];
  const lo: number[] = [];
  const hi: number[] = [];
  const bestSeed = new Float32Array(net.nLinks);
  for (let l = 0; l < net.nLinks; l++) {
    net.turnStart[l] = to.length;
    const options = net.outs[net.to[l]].filter((j) => j !== net.rev[l]);
    const dotOf = (j: number) => net.hx1[l] * net.hx0[j] + net.hy1[l] * net.hy0[j];
    const sameStreet = (j: number) =>
      net.seg[l] === net.seg[j] || (segs[net.seg[l]].name !== "" && segs[net.seg[l]].name === segs[net.seg[j]].name);
    // La continuación de la misma calle no es un viraje aunque la calle doble.
    let through = -1;
    for (const j of options) if (sameStreet(j) && dotOf(j) > 0.3 && (through < 0 || dotOf(j) > dotOf(through))) through = j;
    if (through < 0) {
      // Si la calle cambia de nombre, sigue por la única salida hacia adelante de su misma jerarquía.
      const ahead = options.filter((j) => dotOf(j) > 0.3 && net.rank[j] >= net.rank[l]);
      if (ahead.length === 1) through = ahead[0];
      else if (options.length === 1 && dotOf(options[0]) > 0) through = options[0];
    }
    for (const j of options) {
      const dot = dotOf(j);
      const cross = net.hx1[l] * net.hy0[j] - net.hy1[l] * net.hx0[j];
      const straight = j === through || dot > 0.82;
      let weight = straight ? 1 : cross > 0 ? 0.4 : 0.3;
      if (sameStreet(j)) weight *= 2;
      if (dot < -0.5) weight *= 0.15;
      const angle = Math.acos(Math.min(Math.max(dot, -1), 1));
      to.push(j);
      from.push(l);
      seed.push(weight);
      kind.push(straight ? TURN_STRAIGHT : cross > 0 ? TURN_RIGHT : TURN_LEFT);
      // Una curva de la misma calle se toma más rápido que un viraje; en ángulo recto se vira a unos 16 km/h.
      if (j === through) speed.push(angle < 0.7 ? Infinity : Math.max(6, 12 - 6 * ((angle - 0.7) / 0.87)));
      else speed.push(angle < 0.35 ? Infinity : Math.max(4.5, 9 - 4.5 * ((angle - 0.35) / 1.22)));
    }
    // Reparto de pistas: si se puede seguir derecho, se vira desde la pista del borde; si no, entre todas.
    const n = net.lanes[l];
    const half = Math.ceil(n / 2);
    const has = [false, false, false];
    for (let k = net.turnStart[l]; k < to.length; k++) if (seed[k] >= 0.25) has[kind[k]] = true;
    for (let k = net.turnStart[l]; k < to.length; k++) {
      if (kind[k] === TURN_RIGHT) {
        lo.push(has[TURN_STRAIGHT] ? n - 1 : has[TURN_LEFT] ? Math.min(half, n - 1) : 0);
        hi.push(n - 1);
      } else if (kind[k] === TURN_LEFT) {
        lo.push(0);
        hi.push(has[TURN_STRAIGHT] ? 0 : has[TURN_RIGHT] ? Math.max(half - 1, 0) : n - 1);
      } else {
        lo.push(0);
        hi.push(n - 1);
      }
    }
  }
  net.turnStart[net.nLinks] = to.length;
  for (let k = 0; k < to.length; k++) {
    if (kind[k] !== TURN_STRAIGHT) continue;
    const j = to[k];
    if (net.feeder[j] < 0 || seed[k] > bestSeed[j]) {
      net.feeder[j] = from[k];
      bestSeed[j] = seed[k];
    }
  }
  net.turnTo = Int32Array.from(to);
  net.turnSeed = Float32Array.from(seed);
  net.turnKind = Uint8Array.from(kind);
  net.turnSpeed = Float32Array.from(speed);
  net.turnLo = Uint8Array.from(lo);
  net.turnHi = Uint8Array.from(hi);
}

function dailyFlow(net: MicroNet, l: number): number {
  const flow = net.data.segments[net.seg[l]].baseFlow;
  let total = 0;
  for (let i = 0; i < flow.length; i++) total += flow[i];
  return total / flow.length;
}

function buildSignals(net: MicroNet, nodeSignal: number[]) {
  const mpu = net.data.mpu;
  const approaches: number[][] = net.data.signals.map(() => []);
  for (let l = 0; l < net.nLinks; l++) {
    const k = nodeSignal[net.to[l]];
    if (k < 0 || nodeSignal[net.from[l]] === k) continue;
    approaches[k].push(l);
  }
  net.data.signals.forEach((sig, k) => {
    const list = approaches[k];
    if (!list.length) return;
    let top = list[0];
    for (const l of list) if (dailyFlow(net, l) > dailyFlow(net, top)) top = l;
    // El eje se orienta siempre igual para que los semáforos de una avenida compartan la onda verde.
    let rx = net.hx1[top];
    let ry = net.hy1[top];
    if (rx < -1e-6 || (Math.abs(rx) <= 1e-6 && ry < 0)) {
      rx = -rx;
      ry = -ry;
    }
    const critical = [0, 0];
    const index = net.signals.length;
    for (const l of list) {
      const group = Math.abs(net.hx1[l] * ry - net.hy1[l] * rx) > 0.7 ? 1 : 0;
      net.ctrl[l] = CTRL_SIGNAL;
      net.signal[l] = index;
      net.group[l] = group;
      critical[group] = Math.max(critical[group], dailyFlow(net, l) / net.lanes[l]);
    }
    const usable = CYCLE_S - 2 * (YELLOW_S + ALL_RED_S);
    let gB = PED_GREEN_S;
    if (critical[1] > 0) {
      const share = Math.min(Math.max(critical[0] / (critical[0] + critical[1]), 0.35), 0.65);
      gB = usable - Math.round(usable * share);
    }
    const along = (sig.u * rx + sig.v * ry) * mpu;
    net.signals.push({
      id: sig.id,
      u: sig.u,
      v: sig.v,
      cycle: CYCLE_S,
      offset: (((along / PROGRESSION_MS) % CYCLE_S) + CYCLE_S) % CYCLE_S,
      green: [usable - gB, gB],
      approaches: list,
    });
  });
}

/**
 * Quién cruza a quién en cada nodo. Sin semáforo cede el paso la calle de menor jerarquía o, entre
 * iguales, la que lleva menos autos.
 */
function buildPriorities(net: MicroNet, nodeSignal: number[]) {
  const none = new Int32Array(0);
  net.conflicts = Array.from({ length: net.nLinks }, () => none);
  net.merges = Array.from({ length: net.nLinks }, () => none);
  net.crossers = Array.from({ length: net.nLinks }, () => none);
  const daily = new Float64Array(net.nLinks);
  for (let l = 0; l < net.nLinks; l++) daily[l] = dailyFlow(net, l);
  for (let n = 0; n < net.nNodes; n++) {
    const ins = net.ins[n];
    if (ins.length < 2) continue;
    const dot = (l: number, k: number) => net.hx1[l] * net.hx1[k] + net.hy1[l] * net.hy1[k];
    const cross = (l: number, k: number) => net.hx1[l] * net.hy1[k] - net.hy1[l] * net.hx1[k];
    for (const l of ins) for (const k of ins) if (k !== l && dot(l, k) < -0.8) net.opposite[l] = k;
    // Tiene preferencia la calle de mayor jerarquía y, entre iguales, la que lleva más autos.
    const weight = (l: number) => net.rank[l] * 1e7 + daily[l] + (net.opposite[l] >= 0 ? daily[net.opposite[l]] : 0);
    for (const l of ins) {
      const others = ins.filter((k) => k !== l && k !== net.opposite[l]);
      if (!others.length) continue;
      const crossing = others.filter((k) => Math.abs(cross(l, k)) > 0.5 || dot(l, k) < 0);
      const merging = others.filter((k) => !crossing.includes(k));
      net.crossers[l] = Int32Array.from(crossing);
      if (nodeSignal[n] >= 0) continue;
      const mine = weight(l);
      const top = Math.max(...others.map(weight));
      if (mine > top) continue;
      const minor = mine < top;
      const first = minor ? (k: number) => weight(k) > mine : (k: number) => weight(k) === mine && cross(l, k) < 0;
      net.ctrl[l] = minor ? CTRL_YIELD : CTRL_EQUAL;
      net.conflicts[l] = Int32Array.from(crossing.filter(first));
      net.merges[l] = Int32Array.from(merging.filter(first));
    }
  }
}

/** Largo del cruce en cada extremo del arco: el medio ancho de la calle que cruza, más el paso de peatones. */
function buildSetbacks(net: MicroNet) {
  const reach = (l: number, hx: number, hy: number, node: number) => {
    let far = 0;
    const others = [...net.ins[node], ...net.outs[node]];
    for (const k of others) {
      if (k === l || net.seg[k] === net.seg[l]) continue;
      const atEnd = net.to[k] === node;
      const kx = atEnd ? net.hx1[k] : net.hx0[k];
      const ky = atEnd ? net.hy1[k] : net.hy0[k];
      const sin = Math.abs(hx * ky - hy * kx);
      if (sin < 0.35) continue;
      far = Math.max(far, halfWidth(net.data, net.seg[k]) / Math.max(sin, 0.6));
    }
    return Math.min(far, 16);
  };
  for (let l = 0; l < net.nLinks; l++) {
    const internal = net.signal[l] < 0 && net.ctrl[l] === CTRL_FREE;
    let a = Math.max(2.5, reach(l, net.hx0[l], net.hy0[l], net.from[l]) + 0.5);
    let b = Math.max(2.5, reach(l, net.hx1[l], net.hy1[l], net.to[l]) + (internal ? 0.5 : 2.5));
    const room = net.len[l] * 0.7;
    if (a + b > room) {
      const k = room / (a + b);
      a *= k;
      b *= k;
    }
    net.a[l] = a;
    net.b[l] = b;
  }
}

/**
 * Segundos sin autos con preferencia que necesita el que cede el paso para entrar al cruce: lo que
 * demora en despejarlo partiendo detenido, con un mínimo de 3,5 s.
 */
export function criticalGap(net: MicroNet, l: number): number {
  const clear = 2 * net.b[l] + 1.9;
  return Math.max(3.5, Math.sqrt(clear / 0.9) - 0.7);
}

/** Segundos que espera en promedio un auto al final del arco, según cómo se regula el cruce. */
export function controlDelay(net: MicroNet, l: number, flow: number): number {
  if (net.ctrl[l] === CTRL_YIELD) return 6;
  if (net.ctrl[l] === CTRL_EQUAL) return 4;
  if (net.ctrl[l] !== CTRL_SIGNAL) return 0;
  const plan = net.signals[net.signal[l]];
  const share = plan.green[net.group[l]] / plan.cycle;
  const load = Math.min(flow / (net.lanes[l] * SATURATION_VPH * share), 0.95);
  return (0.5 * plan.cycle * (1 - share) ** 2) / (1 - load * share);
}

/** Autos por hora que puede evacuar cada arco, según cómo se regula el cruce donde termina. */
function capacityOf(net: MicroNet, flow: Float64Array): Float64Array {
  const cap = new Float64Array(net.nLinks);
  for (let l = 0; l < net.nLinks; l++) {
    const lanes = net.lanes[l];
    if (net.ctrl[l] === CTRL_SIGNAL) {
      const plan = net.signals[net.signal[l]];
      cap[l] = (lanes * SATURATION_VPH * plan.green[net.group[l]]) / plan.cycle;
    } else if (net.ctrl[l] === CTRL_YIELD) {
      // Brechas que deja el flujo con preferencia: la brecha crítica del cruce y 2,5 s entre autos que la aprovechan.
      let major = 0;
      for (const k of net.conflicts[l]) major += flow[k];
      for (const k of net.merges[l]) major += flow[k] / Math.max(net.lanes[k], 1);
      const perSecond = major / 3600;
      const gaps = perSecond > 1e-6 ? (major * Math.exp(-perSecond * criticalGap(net, l))) / (1 - Math.exp(-perSecond * 2.5)) : Infinity;
      cap[l] = Math.max(120, Math.min(lanes * SATURATION_VPH * 0.8, 0.75 * gaps));
    } else {
      cap[l] = lanes * FREE_VPH;
    }
  }
  for (let n = 0; n < net.nNodes; n++) {
    let total = 0;
    for (const l of net.ins[n]) if (net.ctrl[l] === CTRL_EQUAL && net.crossers[l].length) total += flow[l];
    if (total <= 0) continue;
    const scale = Math.min(1, EQUAL_NODE_VPH / total);
    for (const l of net.ins[n]) {
      if (net.ctrl[l] === CTRL_EQUAL && net.crossers[l].length) cap[l] = Math.max(100, Math.min(cap[l], flow[l] * scale) / LOAD_FACTOR);
    }
  }
  for (let l = 0; l < net.nLinks; l++) cap[l] *= LOAD_FACTOR;
  return cap;
}

/** Ajuste de la demanda de un intervalo a medio resolver. */
interface Balance {
  bin: number;
  sweep: number;
  q: Float64Array;
  cap: Float64Array;
  pull: Float64Array;
  bornGoal: Float64Array;
  endGoal: Float64Array;
  gateMax: Float64Array;
  /** Reparto de giros de partida y autos por cada giro. */
  goal: Float64Array;
  m: Float64Array;
  /** Autos que entran y salen por la orilla, y los que nacen y terminan en las fuentes. */
  come: Float64Array;
  go: Float64Array;
  born: Float64Array;
  end: Float64Array;
  fin: Float64Array;
  fout: Float64Array;
  /** Multiplicador de cada arco: lo que falta para que salga exactamente lo que entra. */
  dual: Float64Array;
}

/**
 * Plantea la demanda del intervalo. Parte de los flujos de los datos, acotados a lo que cada cruce
 * puede evacuar; después se ajustan giro por giro para que de cada arco salgan los autos que entran:
 * lo que sobra o falta solo puede entrar o salir por la orilla de la red o por una fuente marcada.
 */
function startBalance(net: MicroNet, bin: number): Balance {
  const { nLinks, nNodes, turnStart, turnTo, turnLive, entry, exit } = net;
  const segs = net.data.segments;
  const hour = Math.floor((bin * net.data.meta.bin_s) / 3600) % 24;
  const nSlots = turnTo.length;
  const q = new Float64Array(nLinks);
  // Los flujos de hoy: los autos de un proyecto se simulan aparte, uno por uno.
  for (let l = 0; l < nLinks; l++) q[l] = Math.max(segs[net.seg[l]].baseFlow[bin % segs[net.seg[l]].baseFlow.length], 0);
  const cap = capacityOf(net, q);
  const pull = new Float64Array(nLinks);
  // Autos que nacen y que terminan en las fuentes de cada arco: lo que les toca a esa hora y su tope.
  const bornGoal = new Float64Array(nLinks);
  const endGoal = new Float64Array(nLinks);
  const gateMax = new Float64Array(nLinks);
  for (let l = 0; l < nLinks; l++) {
    q[l] = Math.min(q[l], cap[l]);
    pull[l] = segs[net.seg[l]].measured ? PULL_MEASURED : PULL;
    const gates = net.gatesOf[l];
    if (!gates) continue;
    for (const k of gates) {
      const source = net.sources[net.gates[k].source];
      const trips = source.cars * ACTIVITY[source.kind][hour];
      const out = outShare(source.kind, hour);
      bornGoal[l] += trips * out;
      endGoal[l] += trips * (1 - out);
      gateMax[l] += GATE_FACTOR * trips;
    }
  }

  // Reparto de giros de partida: Furness en cada cruce sobre los flujos de los datos.
  const goal = new Float64Array(nSlots);
  const col = new Float64Array(nLinks);
  const tiny = 1e-3;
  for (let n = 0; n < nNodes; n++) {
    const ins = net.ins[n];
    const outs = net.outs[n];
    if (!ins.length || !outs.length || net.free[n]) continue;
    let rows = 0;
    let cols = 0;
    for (const i of ins) rows += q[i] + tiny;
    for (const j of outs) cols += q[j] + tiny;
    const scale = rows / cols;
    for (const i of ins) {
      for (let k = turnStart[i]; k < turnStart[i + 1]; k++) goal[k] = turnLive[k] ? net.turnSeed[k] * (q[turnTo[k]] + tiny) : 0;
    }
    const scaleRows = () => {
      for (const i of ins) {
        let sum = 0;
        for (let k = turnStart[i]; k < turnStart[i + 1]; k++) sum += goal[k];
        if (sum <= 0) continue;
        const factor = (q[i] + tiny) / sum;
        for (let k = turnStart[i]; k < turnStart[i + 1]; k++) goal[k] *= factor;
      }
    };
    for (let round = 0; round < FURNESS_ROUNDS; round++) {
      scaleRows();
      for (const j of outs) col[j] = 0;
      for (const i of ins) for (let k = turnStart[i]; k < turnStart[i + 1]; k++) col[turnTo[k]] += goal[k];
      for (const i of ins) {
        for (let k = turnStart[i]; k < turnStart[i + 1]; k++) {
          const j = turnTo[k];
          if (col[j] > 0) goal[k] *= ((q[j] + tiny) * scale) / col[j];
        }
      }
    }
    scaleRows();
  }

  const m = Float64Array.from(goal);
  const come = new Float64Array(nLinks);
  const go = new Float64Array(nLinks);
  const born = new Float64Array(nLinks);
  const end = new Float64Array(nLinks);
  const fin = new Float64Array(nLinks);
  const fout = new Float64Array(nLinks);
  const dual = new Float64Array(nLinks);
  for (let l = 0; l < nLinks; l++) {
    if (entry[l]) fin[l] = come[l] = q[l];
    if (exit[l]) fout[l] = go[l] = q[l];
    if (gateMax[l] > 0) {
      born[l] = Math.min(bornGoal[l], gateMax[l]);
      end[l] = Math.min(endGoal[l], gateMax[l]);
    }
  }
  for (let l = 0; l < nLinks; l++) {
    for (let k = turnStart[l]; k < turnStart[l + 1]; k++) {
      fout[l] += m[k];
      fin[turnTo[k]] += m[k];
    }
  }
  return { bin, sweep: 0, q, cap, pull, bornGoal, endGoal, gateMax, goal, m, come, go, born, end, fin, fout, dual };
}

/** Avanza el ajuste hasta que cuadra o hasta la hora `deadline`; devuelve si ya terminó. */
function runBalance(net: MicroNet, balance: Balance, deadline: number): boolean {
  const { nLinks, turnStart, turnTo, turnLive, entry, exit } = net;
  const { q, cap, pull, bornGoal, endGoal, gateMax, goal, m, come, go, born, end, fin, fout, dual } = balance;
  const relax = BALANCE_RELAX;
  while (balance.sweep < BALANCE_SWEEPS) {
    balance.sweep++;
    for (let l = 0; l < nLinks; l++) {
      const p = pull[l];
      const ql = q[l];
      const cl = cap[l];
      if (entry[l]) {
        const over = fin[l] > cl ? CAP_PULL : 0;
        const grad = p * (fin[l] - ql) + over * (fin[l] - cl) - (fout[l] - fin[l] - born[l] + end[l] + dual[l]);
        const next = Math.max(0, come[l] - (relax * grad) / (p + over + 1));
        fin[l] += next - come[l];
        come[l] = next;
      }
      if (gateMax[l] > 0) {
        let rest = fout[l] - fin[l] - born[l] + end[l] + dual[l];
        const nextBorn = Math.min(Math.max(born[l] - (relax * (GATE_PULL * (born[l] - bornGoal[l]) - rest)) / (1 + GATE_PULL), 0), gateMax[l]);
        rest -= nextBorn - born[l];
        born[l] = nextBorn;
        end[l] = Math.min(Math.max(end[l] - (relax * (GATE_PULL * (end[l] - endGoal[l]) + rest)) / (1 + GATE_PULL), 0), Math.min(gateMax[l], fin[l]));
      }
      if (exit[l]) {
        const over = fout[l] > cl ? CAP_PULL : 0;
        const grad = p * (fout[l] - ql) + over * (fout[l] - cl) + (fout[l] - fin[l] - born[l] + end[l] + dual[l]);
        const next = Math.max(0, go[l] - (relax * grad) / (p + over + 1));
        fout[l] += next - go[l];
        go[l] = next;
      }
      for (let k = turnStart[l]; k < turnStart[l + 1]; k++) {
        if (!turnLive[k]) continue;
        const j = turnTo[k];
        const pj = pull[j];
        const overL = fout[l] > cl ? CAP_PULL : 0;
        const overJ = fin[j] > cap[j] ? CAP_PULL : 0;
        const stiff = TURN_PULL / (goal[k] + 1);
        const restL = fout[l] - fin[l] - born[l] + end[l] + dual[l];
        const restJ = fout[j] - fin[j] - born[j] + end[j] + dual[j];
        const grad = p * (fout[l] - ql) + overL * (fout[l] - cl) + pj * (fin[j] - q[j]) + overJ * (fin[j] - cap[j]) + restL - restJ + stiff * (m[k] - goal[k]);
        const next = Math.max(0, m[k] - (relax * grad) / (p + overL + pj + overJ + 2 + stiff));
        const step = next - m[k];
        m[k] = next;
        fout[l] += step;
        fin[j] += step;
      }
    }
    if (balance.sweep % DUAL_EVERY === 0) {
      let worst = 0;
      for (let l = 0; l < nLinks; l++) {
        const rest = fout[l] - fin[l] - born[l] + end[l];
        dual[l] += rest;
        if (Math.abs(rest) > worst) worst = Math.abs(rest);
      }
      if (worst < 1) balance.sweep = BALANCE_SWEEPS;
    } else if (balance.sweep % 4 === 0 && performance.now() > deadline) {
      return false;
    }
  }
  return true;
}

/** Pasa el ajuste terminado a lo que usa la simulación: por dónde entran los autos y cómo giran. */
function finishBalance(net: MicroNet, balance: Balance): Demand {
  const { nLinks, turnStart, turnTo } = net;
  const { m, come, born, end, fin, fout } = balance;
  const nSlots = turnTo.length;
  const tiny = 1e-3;

  const cum = new Float32Array(nSlots);
  const sink = new Uint8Array(nLinks);
  const ends = new Float32Array(nLinks);
  const src = new Float32Array(nLinks);
  const gate = new Float32Array(nLinks);
  const flow = new Float32Array(nLinks);
  const srcLinks: number[] = [];
  const gateLinks: number[] = [];
  for (let l = 0; l < nLinks; l++) {
    flow[l] = Math.max(fin[l], fout[l]);
    if (come[l] > 0.05) {
      src[l] = come[l] / 3600;
      srcLinks.push(l);
    }
    if (born[l] > 0.5) {
      gate[l] = born[l] / 3600;
      gateLinks.push(l);
    }
    // En un arco con fuentes, parte de los autos que entran termina ahí su viaje.
    ends[l] = fin[l] > 0 ? Math.min(1, Math.min(end[l], fin[l]) / fin[l]) : 0;
    let total = 0;
    for (let k = turnStart[l]; k < turnStart[l + 1]; k++) total += m[k];
    if (total <= tiny) {
      sink[l] = 1;
      continue;
    }
    let acc = 0;
    for (let k = turnStart[l]; k < turnStart[l + 1]; k++) {
      acc += m[k];
      cum[k] = acc / total;
    }
  }
  return { flow, cum, sink, ends, src, srcLinks: Int32Array.from(srcLinks), gate, gateLinks: Int32Array.from(gateLinks) };
}

/**
 * Demanda del intervalo, si está lista. Si no, dedica hasta `ms` milisegundos a calcularla y devuelve
 * null mientras falte, para no trabar el dibujo cuando el reloj pasa de un intervalo al siguiente.
 */
export function demandSoon(net: MicroNet, bin: number, ms: number): Demand | null {
  const cached = net.demand.get(bin);
  if (cached) return cached;
  if (net.pending?.bin !== bin) net.pending = startBalance(net, bin);
  const balance = net.pending;
  if (!runBalance(net, balance, performance.now() + ms)) return null;
  net.pending = null;
  const demand = finishBalance(net, balance);
  if (net.demand.size > 8) net.demand.clear();
  net.demand.set(bin, demand);
  return demand;
}

/** Demanda del intervalo, calculada de una vez. */
export function demandAt(net: MicroNet, bin: number): Demand {
  return demandSoon(net, bin, Infinity) as Demand;
}
