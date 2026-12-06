import type { Segment } from "../data";
import { pointAt, type PointOnLine } from "../geo";
import { controlDelay, GATE_MARK_M, type MicroNet, TURN_LEFT, TURN_STRAIGHT } from "./network";

/** Acceso marcado en el terreno: el tramo que eligió el modelo y el punto de la calle que tiene al frente. */
export interface GateSpot {
  u: number;
  v: number;
  /** Id del tramo, con su sentido; vacío si solo se conoce la calle. */
  seg: string;
  street: string;
  /** Punto marcado en el terreno: por ahí cruzan los autos su borde. */
  door?: { u: number; v: number };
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
  /** Estacionamientos del proyecto; null si no se sabe. */
  parking: number | null;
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
  /** Sentido de la calle frente al portón. */
  du: number;
  dv: number;
}

/** Camino de los autos por dentro del terreno, entre el portón de la calle y el edificio del proyecto. */
export interface Driveway {
  /** Por dónde cruzan el borde del terreno. */
  door: { u: number; v: number };
  /** El edificio, con su estacionamiento: ahí dejan de verse los que llegan y aparecen los que salen. */
  park: { u: number; v: number };
}

/** Por dónde pasan los autos de un sentido en su acceso. */
export interface AccessLane {
  link: number;
  /** Metros del arco donde dejan la calle o entran a ella. */
  x: number;
  side: number;
  /** Su punto frente a la calle y su punto en el borde del terreno. */
  gate: { u: number; v: number };
  door: { u: number; v: number };
  /** Lo que se corre su pista del eje del pasillo, en unidades del mapa. */
  offU: number;
  offV: number;
}

/** Rutas de los autos de un proyecto sobre la red. */
export interface TripPlan {
  trips: ProjectTrips;
  /** Portón por el que entran los autos y portón por el que salen; son el mismo si no se marcaron por separado. */
  gate: TripGate;
  gateOut: TripGate;
  /** Camino hacia adentro del terreno desde cada portón; null si el portón queda lejos del terreno. Es el mismo si entran y salen por el mismo punto. */
  driveIn: Driveway | null;
  driveOut: Driveway | null;
  /** Pista de los que entran y pista de los que salen. */
  laneIn: AccessLane | null;
  laneOut: AccessLane | null;
  /** La entrada vista desde el sentido contrario de su calle, por donde entran virando a la izquierda; null si la calle va en un solo sentido. */
  gateFar: TripGate | null;
  /** Punto de la calle, antes del portón de entrada, desde donde parten los autos que llegan de cerca. */
  approach: { link: number; x: number; side: number } | null;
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
// Un portón más lejos del terreno que esto no tiene camino hacia adentro.
const DRIVE_REACH_M = 90;
// Ancho de calle que cruza a lo más el auto que entra desde el sentido contrario.
const FACING_REACH_M = 30;
// Calle que recorren antes del portón los autos que llegan de cerca, y lo mínimo para que partan de su misma cuadra.
const APPROACH_M = 130;
const APPROACH_MIN_M = 35;
const LANE_HALF_M = 1.75;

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

/** Si el punto queda dentro del terreno. */
export function insidePlot(plot: ProjectTrips["plot"], u: number, v: number): boolean {
  let inside = false;
  for (let i = 0, j = plot.length - 1; i < plot.length; j = i++) {
    const a = plot[i];
    const b = plot[j];
    if (a.v > v !== b.v > v && u < ((b.u - a.u) * (v - a.v)) / (b.v - a.v) + a.u) inside = !inside;
  }
  return inside;
}

/** Punto del borde del terreno más cercano a (u, v). */
function nearestOnPlot(plot: ProjectTrips["plot"], u: number, v: number): { u: number; v: number } {
  let best = { u, v };
  let bestD = Infinity;
  for (let i = 0; i < plot.length; i++) {
    const a = plot[i];
    const b = plot[(i + 1) % plot.length];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const len2 = du * du + dv * dv || 1;
    const f = Math.min(Math.max(((u - a.u) * du + (v - a.v) * dv) / len2, 0), 1);
    const d = Math.hypot(u - (a.u + f * du), v - (a.v + f * dv));
    if (d >= bestD) continue;
    bestD = d;
    best = { u: a.u + f * du, v: a.v + f * dv };
  }
  return best;
}

/** Pista de un sentido en su acceso; `keep` vale 1 o -1 si comparte el acceso con el otro sentido y va por su derecha, y 0 si va solo. */
function accessLane(gate: TripGate, drive: Driveway, keep: number, mpu: number): AccessLane {
  const k = (keep * LANE_HALF_M) / mpu;
  const su = -gate.side * gate.du * k;
  const sv = -gate.side * gate.dv * k;
  const len = Math.hypot(drive.park.u - drive.door.u, drive.park.v - drive.door.v) || 1;
  return {
    link: gate.link,
    x: gate.x - gate.side * keep * LANE_HALF_M,
    side: gate.side,
    gate: { u: gate.u + su, v: gate.v + sv },
    door: { u: drive.door.u + su, v: drive.door.v + sv },
    offU: (-(drive.park.v - drive.door.v) / len) * k,
    offV: ((drive.park.u - drive.door.u) / len) * k,
  };
}

/**
 * Camino de un portón hacia adentro del terreno: cruza el borde por el punto marcado o, sin marca,
 * por el punto del borde más cercano al portón, y sigue hacia el centro hasta la boca del estacionamiento.
 */
function driveway(net: MicroNet, trips: ProjectTrips, gate: TripGate, marked: { u: number; v: number } | null): Driveway | null {
  const mpu = net.data.mpu;
  const { plot } = trips;
  const cu = plot.reduce((sum, q) => sum + q.u, 0) / plot.length;
  const cv = plot.reduce((sum, q) => sum + q.v, 0) / plot.length;
  // El punto marcado sirve de paso si queda del portón hacia el terreno; si quedó hacia la calle, los autos entran derecho desde el portón.
  const inward = marked && (marked.u - gate.u) * (cu - gate.u) + (marked.v - gate.v) * (cv - gate.v) > 0;
  const door = marked && inward ? marked : insidePlot(plot, gate.u, gate.v) ? { u: gate.u, v: gate.v } : nearestOnPlot(plot, gate.u, gate.v);
  if (Math.hypot(door.u - gate.u, door.v - gate.v) * mpu > DRIVE_REACH_M) return null;
  return { door, park: buildingAt(plot) };
}

// Partes del camino entre el centro del terreno y cada vértice donde se busca un punto de adentro.
const BUILDING_STEPS = [0.25, 0.5, 0.75];

/**
 * Dónde queda el edificio del proyecto, al que llegan todos sus accesos.
 *
 * Args:
 *   plot: el terreno.
 *
 * Returns:
 *   El centro del terreno o, si cae fuera de él, el punto de adentro más cercano entre el centro y sus vértices.
 */
function buildingAt(plot: ProjectTrips["plot"]): { u: number; v: number } {
  const cu = plot.reduce((sum, q) => sum + q.u, 0) / plot.length;
  const cv = plot.reduce((sum, q) => sum + q.v, 0) / plot.length;
  if (insidePlot(plot, cu, cv)) return { u: cu, v: cv };
  for (const step of BUILDING_STEPS) {
    for (const q of plot) {
      const u = cu + (q.u - cu) * step;
      const v = cv + (q.v - cv) * step;
      if (insidePlot(plot, u, v)) return { u, v };
    }
  }
  return { u: plot[0].u, v: plot[0].v };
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
        best = { link: l, x, side: right || !seg.oneway ? 1 : -1, u: 0, v: 0, du: 0, dv: 0 };
      }
    }
    return best;
  };
  const gate =
    (spot?.seg ? search((seg) => seg.id === spot.seg) : null) ??
    (street ? search((seg) => seg.name.toLowerCase().includes(street)) : null) ??
    search(() => true);
  if (!gate) return null;
  const lines = segs[net.seg[gate.link]].laneLines;
  pointAt(gate.side > 0 ? lines[lines.length - 1] : lines[0], net.s0[gate.link] + gate.x, p);
  const off = (gate.side * GATE_MARK_M) / mpu;
  gate.u = p.u - p.dv * off;
  gate.v = p.v + p.du * off;
  gate.du = p.du;
  gate.dv = p.dv;
  return gate;
}

/** La entrada vista desde el sentido contrario de su calle: el punto de enfrente, en la pista del centro. */
function facingGate(net: MicroNet, gate: TripGate): TripGate | null {
  const segs = net.data.segments;
  const mpu = net.data.mpu;
  const own = segs[net.seg[gate.link]];
  if (own.oneway) return null;
  let best: TripGate | null = null;
  let bestAway = FACING_REACH_M;
  for (let l = 0; l < net.nLinks; l++) {
    const seg = segs[net.seg[l]];
    if (l === gate.link || seg.oneway || seg.osm_id !== own.osm_id) continue;
    const hi = net.len[l] - net.b[l] - 10;
    for (let x = net.a[l] + 6; x <= hi; x += GATE_STEP_M) {
      pointAt(seg.laneLines[0], net.s0[l] + x, p);
      if (p.du * gate.du + p.dv * gate.dv > -0.5) continue;
      const away = Math.hypot(gate.u - p.u, gate.v - p.v) * mpu;
      if (away >= bestAway) continue;
      bestAway = away;
      best = { link: l, x, side: -1, u: p.u, v: p.v, du: p.du, dv: p.dv };
    }
  }
  return best;
}

/** Desde dónde parten los autos que llegan de cerca: la cuadra del portón o, si el portón queda a su entrada, la anterior. */
function approachOf(net: MicroNet, preds: Int32Array[], toGate: Int32Array, gate: TripGate, xIn: number): TripPlan["approach"] {
  const room = xIn - net.a[gate.link] - 2;
  if (room >= APPROACH_MIN_M) return { link: gate.link, x: xIn - Math.min(room, APPROACH_M), side: gate.side };
  let before = NONE;
  const list = preds[gate.link];
  for (let q = 0; q < list.length; q += 2) {
    const l = list[q];
    if (toGate[l] === gate.link && (before === NONE || net.len[l] > net.len[before])) before = l;
  }
  if (before === NONE) return null;
  const end = net.len[before] - net.b[before] - 2;
  const start = Math.max(net.a[before] + 2, end - APPROACH_M);
  return end - start >= APPROACH_MIN_M ? { link: before, x: start, side: 1 } : null;
}

/** Arco que sigue desde cada arco para llegar a `dest`, o a `also` si queda más cerca, por el camino más rápido; NONE donde no se llega. */
function hopsTo(net: MicroNet, preds: Int32Array[], time: Float64Array, dest: number, also = NONE): Int32Array {
  const cost = new Float64Array(net.nLinks).fill(Infinity);
  const hop = new Int32Array(net.nLinks).fill(NONE);
  const heapCost: number[] = [0];
  const heapLink: number[] = [dest];
  cost[dest] = 0;
  if (also !== NONE && also !== dest) {
    heapCost.push(0);
    heapLink.push(also);
    cost[also] = 0;
  }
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

  // Al proyecto se entra por su portón o, desde el sentido contrario, virando a la izquierda frente a él.
  const gateFar = facingGate(net, gate);
  const toGate = hopsTo(net, preds, time, gate.link, gateFar?.link ?? NONE);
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
  const mpu = net.data.mpu;
  const driveIn = driveway(net, trips, gate, marked?.in.door ?? null);
  const other = driveway(net, trips, gateOut, marked?.out.door ?? null);
  // Con la entrada y la salida en el mismo punto, los dos sentidos comparten el paso, cada uno por su derecha.
  const shared = !!driveIn && !!other && gateOut === gate && other.door.u === driveIn.door.u && other.door.v === driveIn.door.v;
  const driveOut = shared ? driveIn : other;
  const laneIn = driveIn ? accessLane(gate, driveIn, shared ? 1 : 0, mpu) : null;
  return {
    trips,
    gate,
    gateOut,
    driveIn,
    driveOut,
    laneIn,
    laneOut: driveOut ? accessLane(gateOut, driveOut, shared ? -1 : 0, mpu) : null,
    gateFar,
    approach: approachOf(net, preds, toGate, gate, laneIn?.x ?? gate.x),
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
  parking: ProjectTrips["parking"] = null,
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
  return { plot, street, near, gates, parking, arrive, leave };
}

const HOURS = 24;
const SECONDS_PER_HOUR = 3600;
// Parte de su estacionamiento que tiene ocupada de noche un proyecto que guarda sus autos, y la que ocupa cualquiera en su
// momento de más autos cuando no se sabe cuántos caben.
const FULL_SHARE = 0.9;
// Hora en que un edificio de viviendas tiene sus autos adentro y un comercio está vacío.
const NIGHT_HOUR = 4;

/** Autos dentro del estacionamiento del proyecto a lo largo del día. */
export interface ParkingLoad {
  /** Autos adentro al empezar cada hora; el último valor repite el primero. */
  atHour: Float64Array;
  /** Autos que caben. */
  capacity: number;
}

/**
 * Carga del estacionamiento del proyecto según la hora: lo que llevan acumulado los autos que llegan menos los que salen.
 * Un proyecto que de noche guarda sus autos, como un edificio de viviendas, amanece casi lleno; uno que de noche se vacía, vacío.
 *
 * Args:
 *   trips: los viajes del proyecto por hora y sus estacionamientos.
 *
 * Returns:
 *   La carga por hora, o null si el proyecto no mueve autos.
 */
export function parkingLoad(trips: ProjectTrips): ParkingLoad | null {
  let net = 0;
  for (let h = 0; h < HOURS; h++) net += trips.arrive[h] - trips.leave[h];
  // En el día entran tantos autos como salen: lo que sobra o falta se reparte parejo, para que la carga cierre a la medianoche.
  const drift = net / HOURS;
  const atHour = new Float64Array(HOURS + 1);
  let low = 0;
  let high = 0;
  for (let h = 0; h < HOURS; h++) {
    atHour[h + 1] = atHour[h] + trips.arrive[h] - trips.leave[h] - drift;
    low = Math.min(low, atHour[h + 1]);
    high = Math.max(high, atHour[h + 1]);
  }
  const swing = high - low;
  if (swing <= 0) return null;
  const capacity = trips.parking && trips.parking > 0 ? trips.parking : swing / FULL_SHARE;
  const keepsCarsAtNight = atHour[NIGHT_HOUR] - low > swing / 2;
  const base = keepsCarsAtNight ? Math.max(capacity * FULL_SHARE - high, -low) : -low;
  for (let h = 0; h <= HOURS; h++) atHour[h] += base;
  return { atHour, capacity };
}

/**
 * Autos dentro del estacionamiento a una hora del día.
 *
 * Args:
 *   load: la carga por hora.
 *   t: segundos del día.
 *
 * Returns:
 *   Los autos adentro.
 */
export function parkedAt(load: ParkingLoad, t: number): number {
  const hours = (((t / SECONDS_PER_HOUR) % HOURS) + HOURS) % HOURS;
  const h = Math.floor(hours);
  return load.atHour[h] + (load.atHour[h + 1] - load.atHour[h]) * (hours - h);
}
