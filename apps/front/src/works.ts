import { citySpeeds, type RawSegment, segmentFrom, type Segment, type Signal, type TwinData } from "./data";
import { makeLine, uToLon, vToLat } from "./geo";
import type { DrawnWorks, DrawnWorksEffect } from "./project";

export interface WorkPoint {
  u: number;
  v: number;
}

/** Semáforo que el proyecto agrega en un cruce o a media cuadra. */
export interface SignalWork extends WorkPoint {
  id: string;
  label: string;
}

/** Calle de dos sentidos que el proyecto abre entre dos calles de hoy. */
export interface StreetWork {
  id: string;
  points: WorkPoint[];
  label: string;
  meters: number;
}

export interface Works {
  signals: SignalWork[];
  streets: StreetWork[];
}

export type WorkTool = "signal" | "street";

const percent = (value: number) => value.toLocaleString("es-CL", { maximumFractionDigits: 1 });
const names = new Intl.ListFormat("es", { type: "conjunction" });

/** Por obra, una frase con lo que hizo en el cálculo del modelo. */
export function workEffects(effect: DrawnWorksEffect | undefined): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const s of effect?.semaforos ?? []) {
    if (!s.principal) {
      texts[s.id] = "El modelo no tiene una calle en ese punto: no cambia el informe.";
      continue;
    }
    const loses = `${s.principal} pierde un ${percent(s.pierde_pct)} % de capacidad`;
    texts[s.id] = s.ganan.length
      ? `${loses}; ${names.format(s.ganan)} ${s.ganan.length > 1 ? "ganan" : "gana"} un ${percent(s.gana_pct)} %.`
      : `Paso peatonal: ${loses}.`;
  }
  for (const c of effect?.calles ?? []) {
    if (!c.unida) texts[c.id] = "El modelo no la pudo unir a la red por dos cruces distintos: no cambia el informe.";
    else if (c.veh_h_punta > 0) texts[c.id] = `La usan ${c.veh_h_punta} autos del proyecto en su hora punta.`;
    else texts[c.id] = "Los autos del proyecto no la usan: el informe no cambia con ella.";
  }
  return texts;
}

/** Obras sobre el mapa: semáforos nuevos y la calle que se está trazando. */
export interface WorkMarks {
  semaforos: WorkPoint[];
  trazo: WorkPoint[];
}

export const NO_WORKS: Works = { signals: [], streets: [] };

/** Las obras como las pide el modelo, o undefined si no hay ninguna. */
export function drawnWorks(works: Works): DrawnWorks | undefined {
  if (!works.signals.length && !works.streets.length) return undefined;
  return {
    semaforos: works.signals.map((s) => ({ id: s.id, lon: uToLon(s.u), lat: vToLat(s.v) })),
    calles: works.streets.map((s) => ({ id: s.id, puntos: s.points.map((p): [number, number] => [uToLon(p.u), vToLat(p.v)]) })),
  };
}

const STREET_KMH = 30;
// Autos por hora y sentido en la punta: lo que lleva hoy una calle local de la comuna.
const STREET_PEAK_VPH = 130;
// Un clic a esta distancia de un vértice de la calle lo toma, para no partirla a metros de un cruce.
const VERTEX_SNAP_M = 9;
const JUNCTION_SNAP_M = 45;
const STREET_SNAP_M = 30;
const TAKEN_M = 32;
export const MIN_STREET_M = 25;

function streetSegments(data: TwinData, work: StreetWork, k: number): Segment[] {
  const binS = data.meta.bin_s;
  const flow = data.meta.profile.flow.map((share) => Math.round(STREET_PEAK_VPH * share));
  const speed = citySpeeds(STREET_KMH, "residential", 1, flow);
  const raw = (dir: "fwd" | "bwd"): Omit<RawSegment, "coords"> => ({
    id: `${work.id}-${dir}`,
    osm_id: -(k + 1),
    name: "Calle nueva",
    cls: "residential",
    dir,
    oneway: false,
    lanes: 1,
    vf: STREET_KMH,
    speed,
    flow,
    measured: false,
  });
  const u = Float64Array.from(work.points, (p) => p.u);
  const v = Float64Array.from(work.points, (p) => p.v);
  const fwd = segmentFrom(raw("fwd"), makeLine(u, v, data.mpu), speed, binS, data.mpu);
  const bwd = segmentFrom(raw("bwd"), makeLine(u.slice().reverse(), v.slice().reverse(), data.mpu), speed, binS, data.mpu);
  fwd.obra = true;
  bwd.obra = true;
  return [fwd, bwd];
}

const applied = new WeakMap<TwinData, { segments: Segment[]; signals: Signal[]; works: Works }>();

/**
 * Deja en `data` la red de hoy más las obras del proyecto.
 *
 * Returns:
 *   Si la red cambió; quien la tenga en caché debe rehacerla.
 */
export function applyWorks(data: TwinData, works: Works): boolean {
  let state = applied.get(data);
  if (!state) {
    if (!works.signals.length && !works.streets.length) return false;
    state = { segments: data.segments, signals: data.signals, works: NO_WORKS };
    applied.set(data, state);
  }
  if (state.works === works) return false;
  state.works = works;
  const streets = works.streets.flatMap((work, k) => streetSegments(data, work, k));
  const signals: Signal[] = works.signals.map((work) => ({ id: work.id, heads: 4, sound: false, u: work.u, v: work.v, obra: true }));
  data.segments = streets.length ? [...state.segments, ...streets] : state.segments;
  data.signals = signals.length ? [...state.signals, ...signals] : state.signals;
  return true;
}

export interface Snap extends WorkPoint {
  name: string;
  meters: number;
}

/** El punto de calle más cercano: un vértice que ya existe si queda a mano, o el punto sobre la línea. */
export function snapToStreet(data: TwinData, u: number, v: number, maxM: number = STREET_SNAP_M): Snap | null {
  const mpu = data.mpu;
  const pad = maxM / mpu;
  let best: Snap | null = null;
  for (const seg of data.segments) {
    if (seg.cls === "motorway" || seg.cls === "link") continue;
    const line = seg.center;
    const [u0, v0, u1, v1] = line.bbox;
    if (u < u0 - pad || u > u1 + pad || v < v0 - pad || v > v1 + pad) continue;
    for (let i = 0; i + 1 < line.u.length; i++) {
      const du = line.u[i + 1] - line.u[i];
      const dv = line.v[i + 1] - line.v[i];
      const len2 = du * du + dv * dv || 1;
      const f = Math.min(Math.max(((u - line.u[i]) * du + (v - line.v[i]) * dv) / len2, 0), 1);
      const pu = line.u[i] + f * du;
      const pv = line.v[i] + f * dv;
      const meters = Math.hypot(u - pu, v - pv) * mpu;
      if (meters > maxM || (best && meters >= best.meters)) continue;
      const edge = Math.sqrt(len2) * mpu;
      const end = f * edge <= VERTEX_SNAP_M ? i : (1 - f) * edge <= VERTEX_SNAP_M ? i + 1 : -1;
      best = { u: end < 0 ? pu : line.u[end], v: end < 0 ? pv : line.v[end], name: seg.name || "calle sin nombre", meters };
    }
  }
  return best;
}

interface Junction extends WorkPoint {
  names: string[];
}

const junctionCache = new WeakMap<Segment[], Junction[]>();

/** Cruces de la red: vértices donde se juntan calles de distinto nombre, o tres o más. */
function junctionsOf(data: TwinData): Junction[] {
  const cached = junctionCache.get(data.segments);
  if (cached) return cached;
  const byKey = new Map<string, { u: number; v: number; ways: Set<number>; names: Set<string> }>();
  for (const seg of data.segments) {
    if (seg.cls === "motorway") continue;
    const { u, v } = seg.center;
    for (let i = 0; i < u.length; i++) {
      const key = `${u[i]},${v[i]}`;
      let entry = byKey.get(key);
      if (!entry) byKey.set(key, (entry = { u: u[i], v: v[i], ways: new Set(), names: new Set() }));
      entry.ways.add(seg.osm_id);
      if (seg.name) entry.names.add(seg.name);
    }
  }
  const junctions: Junction[] = [];
  for (const entry of byKey.values()) {
    if (entry.ways.size < 2 || (entry.names.size < 2 && entry.ways.size < 3)) continue;
    junctions.push({ u: entry.u, v: entry.v, names: [...entry.names] });
  }
  junctionCache.set(data.segments, junctions);
  return junctions;
}

export interface SignalSpot extends WorkPoint {
  label: string;
  /** Si ahí ya hay un semáforo. */
  taken: boolean;
}

/** Dónde queda un semáforo marcado en (u, v): el cruce más cercano o, si no hay, un paso peatonal en la calle. */
export function signalSpot(data: TwinData, u: number, v: number): SignalSpot | null {
  const mpu = data.mpu;
  let best: Junction | null = null;
  let bestM = JUNCTION_SNAP_M;
  for (const junction of junctionsOf(data)) {
    const meters = Math.hypot(junction.u - u, junction.v - v) * mpu;
    if (meters >= bestM) continue;
    bestM = meters;
    best = junction;
  }
  const street = best ? null : snapToStreet(data, u, v);
  const spot = best ?? street;
  if (!spot) return null;
  const label = best ? `Semáforo en ${best.names.slice(0, 2).join(" con ") || "el cruce"}` : `Semáforo peatonal en ${street?.name}`;
  const taken = data.signals.some((s) => Math.hypot(s.u - spot.u, s.v - spot.v) * mpu < TAKEN_M);
  return { u: spot.u, v: spot.v, label, taken };
}

// Un cruce a menos de esto de un extremo es el empalme mismo, no otra calle en el camino.
const END_CLEAR_M = 4;

/**
 * Primera calle que un trazo cruza antes de llegar a su final: la calle nueva empalma ahí, para no
 * pasar por encima de otra sin cruce.
 *
 * Returns:
 *   El punto del cruce, el tramo del trazo donde ocurre y el nombre de la calle, o null si llega limpio.
 */
export function firstCrossing(data: TwinData, points: WorkPoint[]): (Snap & { edge: number }) | null {
  const mpu = data.mpu;
  const total = pathMeters(points, mpu);
  let best: (Snap & { edge: number }) | null = null;
  let walked = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const eu = b.u - a.u;
    const ev = b.v - a.v;
    const edge = Math.hypot(eu, ev) * mpu;
    for (const seg of data.segments) {
      if (seg.dir !== "fwd" && !seg.oneway) continue;
      if (seg.cls === "motorway" || seg.cls === "link") continue;
      const line = seg.center;
      const [u0, v0, u1, v1] = line.bbox;
      if (Math.max(a.u, b.u) < u0 || Math.min(a.u, b.u) > u1 || Math.max(a.v, b.v) < v0 || Math.min(a.v, b.v) > v1) continue;
      for (let j = 0; j + 1 < line.u.length; j++) {
        const fu = line.u[j + 1] - line.u[j];
        const fv = line.v[j + 1] - line.v[j];
        const denom = eu * fv - ev * fu;
        if (Math.abs(denom) < 1e-24) continue;
        const wu = line.u[j] - a.u;
        const wv = line.v[j] - a.v;
        const t = (wu * fv - wv * fu) / denom;
        const s = (wu * ev - wv * eu) / denom;
        if (t < 0 || t > 1 || s < 0 || s > 1) continue;
        const meters = walked + t * edge;
        if (meters < END_CLEAR_M || meters > total - END_CLEAR_M || (best && meters >= best.meters)) continue;
        best = { u: a.u + t * eu, v: a.v + t * ev, name: seg.name || "calle sin nombre", meters, edge: i };
      }
    }
    walked += edge;
  }
  return best;
}

export function pathMeters(points: WorkPoint[], mpu: number): number {
  let meters = 0;
  for (let i = 1; i < points.length; i++) meters += Math.hypot(points[i].u - points[i - 1].u, points[i].v - points[i - 1].v) * mpu;
  return meters;
}
