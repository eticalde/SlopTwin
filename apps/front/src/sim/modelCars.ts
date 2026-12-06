import type { TwinData } from "../data";
import type { Overlay } from "../scenarios";
import { simOf } from "./micro";
import { CTRL_SIGNAL, greenStart } from "./network";

// Autos dibujados desde las series del modelo por tramo: llegadas acumuladas A(t) a la línea de detención, salidas
// D(t) = A(t) - Q(t) y la cola Q(t) apilada desde la línea de detención hacia atrás. Q(t) es la cola que arrastra el
// modelo de un ciclo al siguiente más la que arma cada rojo del semáforo que dibuja la capa de luces.

/** Metros que ocupa cada auto detenido en una pista, los mismos del modelo. */
export const QUEUE_SPACING_M = 7.5;
// El primer auto en cola queda con su centro medio puesto antes de la línea de detención, para no entrar al cruce.
const QUEUE_FRONT_OFFSET_M = QUEUE_SPACING_M / 2;
const SECONDS_PER_HOUR = 3600;
const KMH_TO_MS = 1 / 3.6;
// Tope de la corrección entre la cola contada y la que ocupa la calle, para tramos con llegadas casi a velocidad de cola.
const MIN_SPATIAL_FACTOR = 0.5;
// Paso de la secuencia con que se elige qué autos del tramo son del proyecto, para que no salgan en bloque.
const GOLDEN_RATIO_FRACTION = 0.6180339887;

/** Series de un tramo que entrega el modelo, por bin: autos por hora que entran, su capacidad y su cola a la mitad del bin. */
export interface ModelSeries {
  demand: number[];
  capacity: number;
  queue_veh: number[];
  /** Autos por hora del proyecto; solo en los tramos que cambia. */
  added?: number[];
}

/** Respuesta de `/api/base`: las series sin proyecto de cada tramo de la zona. */
interface BaseSeries {
  area: string;
  bin_s: number;
  segments: Record<string, ModelSeries>;
}

/** Verde de la línea de detención de un tramo. */
interface GreenWindow {
  cycle: number;
  /** Segundo del día, módulo el ciclo, en que se enciende. */
  start: number;
  length: number;
}

/** Curvas de un tramo para el escenario que se ve, armadas una vez por escenario. */
export interface ModelStream {
  lengthM: number;
  lanes: number;
  vfMs: number;
  binS: number;
  /** Llegadas acumuladas al inicio de cada bin. */
  cumArrivals: Float64Array;
  /** Autos por segundo que llegan en cada bin. */
  rate: Float32Array;
  /** Segundos entre llegadas en cada bin, 1 / rate; 0 si no llegan autos. */
  secondsPerArrival: Float32Array;
  /** Cola que el rojo no explica, a la mitad de cada bin: la sobredemanda y la cola aleatoria del modelo. */
  overflow: Float32Array;
  /** Parte de los autos de cada bin que son del proyecto; null si el proyecto no pasa por el tramo. */
  projectShare: Float32Array | null;
  green: GreenWindow | null;
  /** Autos por segundo que descarga la línea de detención en verde. */
  saturation: number;
  /** Capacidad del tramo en autos por segundo. */
  capacity: number;
}

type ModelStatus = "loading" | "ready" | "down";

const dataToStatus = new WeakMap<TwinData, ModelStatus>();
const dataToBase = new WeakMap<TwinData, BaseSeries>();
const dataToScenario = new WeakMap<TwinData, Map<string, ModelSeries>>();
const dataToStreams = new WeakMap<TwinData, Map<string, ModelStream>>();
const dataToBaseStreams = new WeakMap<TwinData, Map<string, ModelStream>>();
const dataToGreen = new WeakMap<TwinData, Map<string, GreenWindow>>();

/**
 * Pide al modelo las series sin proyecto de la zona, una vez por red. Si el modelo no responde o simula otra zona, el
 * mapa sigue con los autos del motor de agentes.
 *
 * Args:
 *   data: la red de la zona.
 *   area: id de la zona en `areas.json`.
 *
 * Returns:
 *   Una promesa que se cumple cuando las series llegan o el modelo no las entrega; null si ya se pidieron.
 */
export function loadModelBase(data: TwinData, area: string): Promise<void> | null {
  if (dataToStatus.has(data)) return null;
  dataToStatus.set(data, "loading");
  return fetch(`/api/base?area=${encodeURIComponent(area)}`)
    .then((res) => (res.ok ? (res.json() as Promise<BaseSeries>) : Promise.reject(new Error(`El modelo respondió ${res.status}`))))
    .then((base) => {
      dataToBase.set(data, base);
      dataToStreams.delete(data);
      dataToBaseStreams.delete(data);
      dataToStatus.set(data, "ready");
    })
    .catch(() => {
      dataToStatus.set(data, "down");
    });
}

/**
 * Cambia las series del escenario que se ve: los tramos que el proyecto cambia usan las del modelo con proyecto.
 *
 * Args:
 *   data: la red.
 *   overlay: la capa del proyecto, o null sin proyecto.
 */
export function applyModelOverlay(data: TwinData, overlay: Overlay | null): void {
  const scenario = new Map<string, ModelSeries>();
  for (const seg of overlay?.segments ?? []) {
    if (seg.demand && seg.capacity !== undefined && seg.queue_veh) {
      scenario.set(seg.id, { demand: seg.demand, capacity: seg.capacity, queue_veh: seg.queue_veh, added: seg.added });
    }
  }
  dataToScenario.set(data, scenario);
  dataToStreams.delete(data);
}

/** Verde de la línea de detención al final de cada tramo con semáforo, con el plan que dibuja la capa de luces. */
function greenWindows(data: TwinData): Map<string, GreenWindow> {
  const net = simOf(data).net;
  const segToLast = new Map<number, number>();
  for (let l = 0; l < net.nLinks; l++) {
    const last = segToLast.get(net.seg[l]);
    if (last === undefined || net.s0[l] > net.s0[last]) segToLast.set(net.seg[l], l);
  }
  const idToWindow = new Map<string, GreenWindow>();
  for (const [s, l] of segToLast) {
    if (net.ctrl[l] !== CTRL_SIGNAL) continue;
    const plan = net.signals[net.signal[l]];
    const group = net.group[l];
    const start = (((plan.offset + greenStart(plan, group)) % plan.cycle) + plan.cycle) % plan.cycle;
    idToWindow.set(data.segments[s].id, { cycle: plan.cycle, start, length: plan.green[group] });
  }
  return idToWindow;
}

function buildStream(series: ModelSeries, lengthM: number, lanes: number, vfKmh: number, binS: number, green: GreenWindow | null): ModelStream {
  const n = series.demand.length;
  const cumArrivals = new Float64Array(n + 1);
  const rate = new Float32Array(n);
  const secondsPerArrival = new Float32Array(n);
  const overflow = new Float32Array(n);
  const capacity = series.capacity / SECONDS_PER_HOUR;
  const saturation = green ? (capacity * green.cycle) / green.length : capacity;
  const redS = green ? green.cycle - green.length : 0;
  let projectShare: Float32Array | null = null;
  for (let b = 0; b < n; b++) {
    rate[b] = series.demand[b] / SECONDS_PER_HOUR;
    secondsPerArrival[b] = rate[b] > 0 ? 1 / rate[b] : 0;
    cumArrivals[b + 1] = cumArrivals[b] + rate[b] * binS;
    // La cola del rojo que el modelo suma a la suya, q·r / (1 − q/s): aquí la arma el ciclo del semáforo.
    const q = Math.min(rate[b], capacity);
    const red = green && q < saturation ? (q * redS) / (1 - q / saturation) : 0;
    // La cola del modelo cuenta autos; en la calle, mientras se forma, también se detienen los que llegan a su cola antes
    // de su hora de llegada a la línea: con φ = 7,5 m × llegadas / (pistas × velocidad libre), caben Q / (1 − φ).
    const spatial = Math.max(MIN_SPATIAL_FACTOR, 1 - (QUEUE_SPACING_M * rate[b]) / (Math.max(1, lanes) * vfKmh * KMH_TO_MS));
    overflow[b] = Math.max(0, (series.queue_veh[b] ?? 0) - red) * spatial;
    const added = series.added?.[b] ?? 0;
    if (added > 0 && series.demand[b] > 0) {
      projectShare ??= new Float32Array(n);
      projectShare[b] = Math.min(1, added / series.demand[b]);
    }
  }
  return { lengthM, lanes: Math.max(1, lanes), vfMs: vfKmh * KMH_TO_MS, binS, cumArrivals, rate, secondsPerArrival, overflow, projectShare, green, saturation, capacity };
}

/** Curvas sin proyecto de cada tramo, en caché por red. */
function baseStreams(data: TwinData, base: BaseSeries, windows: Map<string, GreenWindow>): Map<string, ModelStream> {
  const cached = dataToBaseStreams.get(data);
  if (cached) return cached;
  const streams = new Map<string, ModelStream>();
  for (const seg of data.segments) {
    const series = base.segments[seg.id];
    if (!series || series.capacity <= 0) continue;
    streams.set(seg.id, buildStream(series, seg.center.length, seg.lanes, seg.vf, base.bin_s, windows.get(seg.id) ?? null));
  }
  dataToBaseStreams.set(data, streams);
  return streams;
}

/**
 * Curvas de cada tramo para el escenario que se ve; null mientras el modelo no entrega sus series o si no responde.
 *
 * Args:
 *   data: la red.
 *
 * Returns:
 *   Las curvas por id de tramo.
 */
export function modelStreams(data: TwinData): Map<string, ModelStream> | null {
  const base = dataToBase.get(data);
  if (!base) return null;
  let streams = dataToStreams.get(data);
  if (streams) return streams;
  let windows = dataToGreen.get(data);
  if (!windows) {
    windows = greenWindows(data);
    dataToGreen.set(data, windows);
  }
  const scenario = dataToScenario.get(data);
  const baseMap = baseStreams(data, base, windows);
  if (!scenario || scenario.size === 0) {
    dataToStreams.set(data, baseMap);
    return baseMap;
  }
  streams = new Map(baseMap);
  for (const seg of data.segments) {
    const series = scenario.get(seg.id);
    if (!series) continue;
    if (series.capacity <= 0) {
      streams.delete(seg.id);
      continue;
    }
    streams.set(seg.id, buildStream(series, seg.center.length, seg.lanes, seg.vf, base.bin_s, windows.get(seg.id) ?? null));
  }
  dataToStreams.set(data, streams);
  return streams;
}

/**
 * Si el mapa dibuja los autos desde el modelo o desde el motor de agentes.
 *
 * Args:
 *   data: la red.
 *
 * Returns:
 *   "loading" mientras llegan las series, "ready" con ellas y "down" si el modelo no las entrega.
 */
export function modelStatus(data: TwinData): ModelStatus {
  return dataToStatus.get(data) ?? "down";
}

function binOf(stream: ModelStream, t: number): number {
  return Math.min(stream.rate.length - 1, Math.max(0, Math.floor(t / stream.binS)));
}

function arrivals(stream: ModelStream, t: number): number {
  const b = binOf(stream, t);
  return stream.cumArrivals[b] + stream.rate[b] * (Math.max(0, t) - b * stream.binS);
}

/** Cola del modelo sin el rojo, interpolada entre las mitades de los bines. */
function overflowAt(stream: ModelStream, t: number): number {
  const { overflow } = stream;
  const x = t / stream.binS - 0.5;
  const b = Math.floor(x);
  if (b < 0) return overflow[0];
  if (b >= overflow.length - 1) return overflow[overflow.length - 1];
  return overflow[b] + (overflow[b + 1] - overflow[b]) * (x - b);
}

/** Segundos desde que se encendió el último verde. */
function sinceGreen(green: GreenWindow, t: number): number {
  const tau = (t - green.start) % green.cycle;
  return tau < 0 ? tau + green.cycle : tau;
}

/** Cola que arma el rojo dentro del ciclo: en rojo se suman las llegadas y en verde se descarga a flujo de saturación. */
function cycleQueue(stream: ModelStream, t: number): number {
  const { green } = stream;
  if (!green) return 0;
  const q = Math.min(stream.rate[binOf(stream, t)], stream.capacity);
  const red = green.cycle - green.length;
  const tau = sinceGreen(green, t);
  if (tau >= green.length) return q * (tau - green.length);
  return Math.max(0, q * red - (stream.saturation - q) * tau);
}

/**
 * Autos en cola en la línea de detención a la hora t, contados como si esperaran todos en ella.
 *
 * Args:
 *   stream: las curvas del tramo.
 *   t: segundos del día.
 *
 * Returns:
 *   Los autos en cola.
 */
export function verticalQueue(stream: ModelStream, t: number): number {
  return Math.min(arrivals(stream, t), overflowAt(stream, t) + cycleQueue(stream, t));
}

/**
 * Autos que el tramo arrastra en cola a la hora t, hasta donde caben en él. En un tramo con semáforo no cuenta los que
 * junta cada rojo: esos los arma el propio semáforo.
 *
 * Args:
 *   stream: las curvas del tramo.
 *   t: segundos del día.
 *
 * Returns:
 *   Los autos en cola.
 */
export function carriedQueue(stream: ModelStream, t: number): number {
  if (!stream.green) return queuedCars(stream, t);
  const fits = stream.lanes * Math.floor(stream.lengthM / QUEUE_SPACING_M);
  return Math.min(fits, arrivals(stream, t), overflowAt(stream, t));
}

function departures(stream: ModelStream, t: number): number {
  return arrivals(stream, t) - verticalQueue(stream, t);
}

/** Bin en que llega a la línea de detención el auto número k del tramo. */
function binOfCar(stream: ModelStream, k: number): number {
  const { cumArrivals } = stream;
  let b = 0;
  let hi = stream.rate.length;
  while (hi - b > 1) {
    const mid = (b + hi) >> 1;
    if (cumArrivals[mid] <= k) b = mid;
    else hi = mid;
  }
  return b;
}

/**
 * Si un auto del tramo es del proyecto, con la misma regla con que se recorren.
 *
 * Args:
 *   stream: las curvas del tramo.
 *   k: número del auto.
 *
 * Returns:
 *   true si es del proyecto.
 */
export function isProjectCar(stream: ModelStream, k: number): boolean {
  const { projectShare } = stream;
  return projectShare !== null && (k * GOLDEN_RATIO_FRACTION) % 1 < projectShare[binOfCar(stream, k)];
}

/**
 * Autos del proyecto que pasan por el tramo a la hora t.
 *
 * Args:
 *   stream: las curvas del tramo.
 *   t: segundos del día.
 *
 * Returns:
 *   Autos por segundo.
 */
export function projectFlow(stream: ModelStream, t: number): number {
  const b = binOf(stream, t);
  return stream.projectShare ? stream.projectShare[b] * stream.rate[b] : 0;
}

/**
 * Recibe cada auto de un tramo: su número, metros desde el inicio del tramo (negativo si la cola sigue en la cuadra
 * anterior), si está detenido y si es del proyecto. Devolver false corta el recorrido: los autos que siguen van más atrás.
 */
export type CarVisitor = (k: number, x: number, stopped: boolean, project: boolean) => boolean | void;

/**
 * Recorre los autos de un tramo a la hora t. Cada uno va a velocidad libre hasta su puesto en la cola; con el verde, la
 * cola parte desde adelante y cada auto sale cuando la onda de partida llega a su puesto, así la cola sigue creciendo
 * por atrás un rato después de que se enciende el verde. No crea objetos por auto.
 *
 * Args:
 *   stream: las curvas del tramo.
 *   t: segundos del día.
 *   visit: recibe cada auto.
 */
export function forEachModelCar(stream: ModelStream, t: number, visit: CarVisitor): void {
  const { lengthM: L, lanes, vfMs, binS, cumArrivals, rate, secondsPerArrival, projectShare, green, saturation } = stream;
  const front = L - QUEUE_FRONT_OFFSET_M;
  const n = rate.length;
  const departed = departures(stream, t);
  const lastK = arrivals(stream, t + L / vfMs);
  let k = Math.ceil(departed);
  if (k >= lastK) return;
  let greenS = 0;
  let departedAtGreen = departed;
  let departedAtRed = departed;
  if (green) {
    greenS = sinceGreen(green, t);
    departedAtGreen = departures(stream, t - greenS);
    departedAtRed = departures(stream, t - greenS + green.length);
  }
  let b = binOfCar(stream, k);
  for (; k < lastK; k++) {
    while (b < n - 1 && cumArrivals[b + 1] <= k) b++;
    const arrivalS = b * binS + (k - cumArrivals[b]) * secondsPerArrival[b];
    const free = L - vfMs * (arrivalS - t);
    let held: number;
    let moving = false;
    if (green) {
      const ahead = k - departedAtGreen;
      const slotAtGreen = front - QUEUE_SPACING_M * Math.floor(ahead / lanes);
      const slotAtRed = front - QUEUE_SPACING_M * Math.floor(Math.max(0, k - departedAtRed) / lanes);
      const rolling = front - vfMs * (ahead / saturation - greenS);
      const advanced = Math.min(slotAtRed, rolling);
      held = Math.max(slotAtGreen, advanced);
      moving = held === rolling;
    } else {
      held = front - QUEUE_SPACING_M * Math.floor((k - departed) / lanes);
    }
    const project = projectShare !== null && (k * GOLDEN_RATIO_FRACTION) % 1 < projectShare[b];
    const keepGoing = free <= held ? visit(k, free, false, project) : visit(k, held, !moving, project);
    if (keepGoing === false) return;
  }
}

// Último auto detenido de la cola, para no crear un cierre por llamada.
let backX = 0;
const findBack: CarVisitor = (_k, x, stopped) => {
  if (stopped && x < backX) backX = x;
};

/**
 * Cola que el mapa dibuja sobre un tramo a la hora t: los puestos entre medio puesto antes de la línea de detención y el último auto detenido,
 * con los autos que ya partieron desde adelante. Los puestos que la cola empuja a la cuadra anterior no cuentan: un
 * puesto cuenta si su centro queda sobre el tramo, como el almacenamiento del modelo, largo × pistas / 7,5 m.
 *
 * Args:
 *   stream: las curvas del tramo.
 *   t: segundos del día.
 *
 * Returns:
 *   Los autos en cola.
 */
export function queuedCars(stream: ModelStream, t: number): number {
  backX = Infinity;
  forEachModelCar(stream, t, findBack);
  if (backX === Infinity) return 0;
  const front = stream.lengthM - QUEUE_FRONT_OFFSET_M;
  const lastSlot = Math.floor(front / QUEUE_SPACING_M);
  const backSlot = Math.min(lastSlot, Math.round((front - backX) / QUEUE_SPACING_M));
  return backSlot < 0 ? 0 : stream.lanes * backSlot + 1;
}
