import type { TwinData } from "../data";
import { pointAt, type PointOnLine } from "../geo";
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
const SHORT_APPROACH_M = 28;
// Semáforos unidos por un tramo más corto que esto son un mismo cruce y comparten programa.
const SAME_JUNCTION_M = 45;
// Los flujos por tramo se ajustan dentro de esta tolerancia para que lo que entra a un cruce sea lo que sale.
const BALANCE_TOL = 0.25;
const MEASURED_TOL = 0.03;
const BALANCE_SWEEPS = 60;
const FURNESS_ROUNDS = 6;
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
  /** Probabilidad acumulada de cada giro, por arco de llegada; parte en la de terminar el viaje. */
  cum: Float32Array;
  /** Probabilidad de terminar el viaje en el arco. */
  sink: Float32Array;
  /** Autos por segundo que parten su viaje en el arco. */
  src: Float32Array;
  srcLinks: Int32Array;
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
  turnStart: Int32Array;
  turnTo: Int32Array;
  turnSeed: Float32Array;
  turnKind: Uint8Array;
  turnSpeed: Float32Array;
  /** Pistas desde las que se puede hacer cada giro, de turnLo a turnHi. */
  turnLo: Uint8Array;
  turnHi: Uint8Array;
  signals: SignalPlan[];
  demand: Map<number, Demand>;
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
    turnStart: new Int32Array(nLinks + 1),
    turnTo: new Int32Array(0),
    turnSeed: new Float32Array(0),
    turnKind: new Uint8Array(0),
    turnSpeed: new Float32Array(0),
    turnLo: new Uint8Array(0),
    turnHi: new Uint8Array(0),
    signals: [],
    demand: new Map(),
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
  return net;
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

/**
 * Demanda del intervalo: flujos de los datos, acotados a lo que cada cruce puede evacuar y ajustados
 * para conservarse; giros por Furness y viajes que parten o terminan en cada arco.
 */
export function demandAt(net: MicroNet, bin: number): Demand {
  const cached = net.demand.get(bin);
  if (cached) return cached;
  const { nLinks, nNodes } = net;
  const segs = net.data.segments;
  const target = new Float64Array(nLinks);
  const lo = new Float64Array(nLinks);
  const hi = new Float64Array(nLinks);
  const f = new Float64Array(nLinks);
  for (let l = 0; l < nLinks; l++) f[l] = Math.max(segs[net.seg[l]].flow[bin % segs[net.seg[l]].flow.length], 0);
  const cap = capacityOf(net, f);
  for (let l = 0; l < nLinks; l++) {
    const q = Math.min(f[l], cap[l]);
    const tol = segs[net.seg[l]].measured ? MEASURED_TOL : BALANCE_TOL;
    target[l] = q;
    lo[l] = q * (1 - tol);
    hi[l] = Math.min(q * (1 + tol), cap[l]);
    f[l] = q;
  }
  const excess = new Float64Array(nNodes);
  for (let l = 0; l < nLinks; l++) {
    excess[net.to[l]] += f[l];
    excess[net.from[l]] -= f[l];
  }
  for (let sweep = 0; sweep < BALANCE_SWEEPS; sweep++) {
    for (let l = 0; l < nLinks; l++) {
      const a = net.from[l];
      const b = net.to[l];
      const freeA = net.free[a];
      const freeB = net.free[b];
      if (freeA && freeB) continue;
      let d = freeA ? -excess[b] : freeB ? excess[a] : (excess[a] - excess[b]) / 2;
      d -= 0.02 * (f[l] - target[l]);
      const next = Math.min(Math.max(f[l] + d, lo[l]), hi[l]);
      d = next - f[l];
      f[l] = next;
      excess[b] += d;
      excess[a] -= d;
    }
  }

  const nSlots = net.turnTo.length;
  const m = new Float64Array(nSlots);
  const mSink = new Float64Array(nLinks);
  const mSrc = new Float64Array(nLinks);
  const col = new Float64Array(nLinks);
  const cum = new Float32Array(nSlots);
  const sink = new Float32Array(nLinks);
  const src = new Float32Array(nLinks);
  const tiny = 1e-3;

  for (let n = 0; n < nNodes; n++) {
    const ins = net.ins[n];
    const outs = net.outs[n];
    if (!ins.length || net.free[n]) {
      for (const j of outs) src[j] = f[j] / 3600;
      for (const i of ins) sink[i] = 1;
      continue;
    }
    let rows = 0;
    let cols = 0;
    for (const i of ins) rows += f[i] + tiny;
    for (const j of outs) cols += f[j] + tiny;
    const toSink = Math.max(0, rows - cols);
    const fromSrc = Math.max(0, cols - rows);
    for (const i of ins) {
      for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) m[k] = net.turnSeed[k] * (f[net.turnTo[k]] + tiny);
      mSink[i] = (toSink * (f[i] + tiny)) / rows;
    }
    for (const j of outs) mSrc[j] = (fromSrc * (f[j] + tiny)) / cols;

    const scaleRows = () => {
      for (const i of ins) {
        let sum = mSink[i];
        for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) sum += m[k];
        if (sum <= 0) continue;
        const factor = (f[i] + tiny) / sum;
        mSink[i] *= factor;
        for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) m[k] *= factor;
      }
    };
    const columnSums = () => {
      for (const j of outs) col[j] = 0;
      for (const i of ins) for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) col[net.turnTo[k]] += m[k];
    };
    for (let round = 0; round < FURNESS_ROUNDS; round++) {
      scaleRows();
      if (fromSrc > 0) {
        let sum = 0;
        for (const j of outs) sum += mSrc[j];
        if (sum > 0) for (const j of outs) mSrc[j] *= fromSrc / sum;
      }
      columnSums();
      for (const j of outs) col[j] += mSrc[j];
      for (const i of ins) {
        for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) {
          const j = net.turnTo[k];
          if (col[j] > 0) m[k] *= (f[j] + tiny) / col[j];
        }
      }
      for (const j of outs) if (col[j] > 0) mSrc[j] *= (f[j] + tiny) / col[j];
      if (toSink > 0) {
        let sum = 0;
        for (const i of ins) sum += mSink[i];
        if (sum > 0) for (const i of ins) mSink[i] *= toSink / sum;
      }
    }
    scaleRows();
    for (const i of ins) {
      let total = mSink[i];
      for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) total += m[k];
      if (net.turnStart[i + 1] === net.turnStart[i] || total <= 0) {
        sink[i] = 1;
        continue;
      }
      sink[i] = mSink[i] / total;
      let acc = mSink[i];
      for (let k = net.turnStart[i]; k < net.turnStart[i + 1]; k++) {
        acc += m[k];
        cum[k] = acc / total;
      }
    }
    columnSums();
    for (const j of outs) src[j] = Math.max(0, f[j] - col[j]) / 3600;
  }

  const srcLinks: number[] = [];
  for (let l = 0; l < nLinks; l++) if (src[l] > 1e-5) srcLinks.push(l);
  const demand: Demand = { flow: Float32Array.from(f), cum, sink, src, srcLinks: Int32Array.from(srcLinks) };
  if (net.demand.size > 8) net.demand.clear();
  net.demand.set(bin, demand);
  return demand;
}
