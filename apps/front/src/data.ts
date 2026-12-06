import { type Line, lineFromLonLat, lonToU, latToV, metersPerUnit, offsetLine } from "./geo";
import { makeStream, type Stream } from "./sim/stream";

export const LANE_M = 3.3;

export interface Meta {
  id?: string;
  area: string;
  place?: string;
  boundary: number[][];
  boundary_label?: string;
  bbox: [number, number, number, number];
  center: [number, number];
  bins: number;
  bin_s: number;
  generated_at: string;
  synthetic_traffic: boolean;
  sources: Record<string, string>;
  measured_points?: RawMeasuredPoint[];
  /** Por bin: velocidad media de las vías principales, su razón con la libre, y autos circulando respecto del máximo del día. */
  profile: { ratio: number[]; speed: number[]; flow: number[] };
}

export interface RawSegment {
  id: string;
  osm_id: number;
  name: string;
  cls: string;
  dir: "fwd" | "bwd";
  oneway: boolean;
  lanes: number;
  vf: number;
  coords: number[];
  speed: number[];
  flow: number[];
  measured?: boolean;
  measured_hours?: number[];
}

interface RawMeasuredPoint {
  cruce: string;
  estudio: string;
  fecha: string;
  lon: number;
  lat: number;
  /** Autos por hora que entran al cruce en día laboral, de 0 a 23 h; null donde no se midió. */
  flow: (number | null)[];
}

export interface MeasuredPoint extends RawMeasuredPoint {
  id: string;
  u: number;
  v: number;
}

interface RawBusRoute {
  id: string;
  route: string;
  headsign: string;
  color: string;
  coords: number[];
  bph: number[];
}

export interface Stop {
  id: string;
  code: string;
  name: string;
  kind: "bus" | "metro" | "brt";
  lon: number;
  lat: number;
  u: number;
  v: number;
}

interface RawBase {
  buildings: number[][];
  levels: number[];
  green: number[][];
  water: number[][];
  waterways: number[][];
  paths: { kind: string; coords: number[] }[];
}

export interface Segment extends Omit<RawSegment, "coords"> {
  baseSpeed: number[];
  baseFlow: number[];
  baseStream: Stream;
  added: number[] | null;
  /** Metros de cola por bin con el proyecto; null si el tramo no tiene cola. */
  queueM: number[] | null;
  /** Horas más al día sobre el tope de saturación con el proyecto; null si no suma horas. */
  extraHours: number | null;
  /** Si el tramo es un foco de tiempo perdido: horas de personas al día y su lugar entre los focos. */
  lostTime: { horas: number; rank: number } | null;
  center: Line;
  band: Line;
  bandWidth: number;
  laneLines: Line[];
  stream: Stream;
  phase: number;
  /** Si es una calle que agrega el proyecto. */
  obra?: boolean;
}

export interface BusRoute extends Omit<RawBusRoute, "coords"> {
  line: Line;
  stream: Stream;
  phase: number;
}

export interface Base {
  boundary: Line[];
  buildings: Line[];
  levels: number[];
  green: Line[];
  water: Line[];
  waterways: Line[];
  paths: { kind: string; line: Line }[];
}

export interface ContextRoad {
  rank: number;
  name?: string;
  line: Line;
}

/** Ciudad alrededor del área simulada, solo para dibujar. */
export interface Context {
  roads: ContextRoad[];
  green: Line[];
  water: Line[];
  waterways: Line[];
  rail: Line[];
}

interface RawContext {
  roads: { r: number; n?: string; c: number[] }[];
  green: number[][];
  water: number[][];
  waterways: number[][];
  rail: number[][];
}

/** Horario de un sentido de una línea, recortado a las estaciones de la zona y una más a cada lado. */
export interface MetroRuns {
  dir: string;
  path: Line;
  /** Posición de cada estación sobre el trazado, como fracción de su largo. */
  stops: number[];
  /** Por estación, llegada y salida en segundos desde el inicio del viaje; null si no para ahí. */
  patterns: (number | null)[][];
  /** [segundo del día en que llega a su primera estación, patrón], ordenados por hora. */
  trips: [number, number][];
}

export interface MetroLine {
  id: string;
  number: string;
  name: string;
  color: string;
  text: string;
  parts: Line[];
  trains: MetroRuns[];
}

export interface MetroStation {
  id: string;
  name: string;
  lines: string[];
  u: number;
  v: number;
}

export interface Metro {
  lines: MetroLine[];
  stations: MetroStation[];
}

interface RawMetro {
  lines: (Omit<MetroLine, "parts" | "trains"> & { parts: number[][]; trains?: (Omit<MetroRuns, "path"> & { path: number[] })[] })[];
  stations: (Omit<MetroStation, "u" | "v"> & { lon: number; lat: number })[];
}

export interface Signal {
  id: string;
  heads: number;
  sound: boolean;
  u: number;
  v: number;
  /** Si es un semáforo que agrega el proyecto. */
  obra?: boolean;
}

export type SourceKind = "parking" | "retail" | "industry" | "school" | "health" | "fuel" | "sport" | "housing" | "building";

/** Recinto de donde salen y adonde llegan autos: un estacionamiento o un edificio grande. */
export interface Source {
  id: string;
  kind: SourceKind;
  name?: string;
  /** Autos por hora que mueve en su hora punta. */
  cars: number;
  /** Borde del recinto que da a la calle. */
  u: number;
  v: number;
  /** Punto de la calle por donde entran y salen los autos. */
  gateU: number;
  gateV: number;
}

interface RawSource extends Omit<Source, "u" | "v" | "gateU" | "gateV"> {
  lon: number;
  lat: number;
  gate: [number, number];
}

/** Calidad del tránsito base en los puntos de validación; la escribe apps/validacion/calidad.py. */
export interface Quality {
  measured_segments: number;
  junctions: number;
  years: string[];
  hours_compared: number;
  total_ratio: number;
  typical_error_pct: number;
  close_pct: number;
  close_threshold_pct: number;
}

/** Lugar sensible para las normas de ruido, ambiental y de alcoholes: educación o salud. */
export interface SensitivePlace {
  id: string;
  kind: "educacion" | "salud";
  type: string;
  name: string;
  u: number;
  v: number;
}

export type LandUse = "comercio" | "salud" | "educacion" | "residencial" | "area_verde";

export interface ZoneRules {
  name: string;
  allows: Record<LandUse, boolean>;
  noise_zone: string | null;
  max_height_m: number | null;
  constructibility: number | null;
}

/** Zonas del plan regulador comunal: polígonos del MINVU, normas de la ordenanza municipal. */
export interface Zoning {
  source: string;
  ordinance_url: string;
  zones: Record<string, ZoneRules>;
  polygons: { zone: string; line: Line }[];
}

export interface TwinData {
  meta: Meta;
  zoning: Zoning | null;
  sensitive: SensitivePlace[];
  quality: Quality | null;
  mpu: number;
  segments: Segment[];
  buses: BusRoute[];
  stops: Stop[];
  measured: MeasuredPoint[];
  base: Base;
  context: Context | null;
  metro: Metro | null;
  signals: Signal[];
  sources: Source[];
}

export async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${path}`);
  if (!res.ok) throw new Error(`No se pudo cargar ${path} (${res.status})`);
  return res.json() as Promise<T>;
}

function hashPhase(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Autos por hora que evacua una pista en la ciudad, donde mandan los semáforos y los cruces. */
const CITY_LANE_VPH: Record<string, number> = {
  motorway: 1300,
  trunk: 950,
  primary: 660,
  secondary: 550,
  tertiary: 450,
  residential: 340,
  unclassified: 340,
  link: 650,
};

const ARTERIALS = new Set(["motorway", "trunk", "primary", "secondary"]);

/** Velocidad de una calle según los autos que lleva por pista: cae rápido al acercarse a lo que puede evacuar. */
export function citySpeeds(vf: number, cls: string, lanes: number, flow: ArrayLike<number>): number[] {
  const cap = (CITY_LANE_VPH[cls] ?? 450) * Math.max(lanes, 1);
  const speeds = Array.from(flow, (f) => Math.max(Math.round((vf / (1 + (f / cap) ** 3)) * 10) / 10, 4));
  return speeds;
}

/** Perfil del día de la red: velocidad de las vías principales y autos-km de todas las calles. */
function dayProfile(segments: { cls: string; vf: number; speed: number[]; flow: number[]; center: Line }[], bins: number): Meta["profile"] {
  const ratio = new Array<number>(bins).fill(0);
  const speed = new Array<number>(bins).fill(0);
  const flow = new Array<number>(bins).fill(0);
  let weight = 0;
  for (const seg of segments) {
    const length = seg.center.length;
    const arterial = ARTERIALS.has(seg.cls);
    if (arterial) weight += length;
    for (let b = 0; b < bins; b++) {
      flow[b] += seg.flow[b] * length;
      if (!arterial) continue;
      ratio[b] += (length * seg.speed[b]) / seg.vf;
      speed[b] += length * seg.speed[b];
    }
  }
  const top = Math.max(...flow, 1e-9);
  return {
    ratio: ratio.map((v) => (weight > 0 ? v / weight : 1)),
    speed: speed.map((v) => (weight > 0 ? v / weight : 0)),
    flow: flow.map((v) => v / top),
  };
}

/** Arma un tramo con su eje, su banda y sus pistas a partir de lo que viene en el archivo. */
export function segmentFrom(raw: Omit<RawSegment, "coords">, center: Line, speed: number[], binS: number, mpu: number): Segment {
  const bandWidth = raw.lanes * LANE_M;
  const bandOffset = raw.oneway ? 0 : bandWidth / 2 + 0.3;
  const band = offsetLine(center, bandOffset, mpu);
  const laneLines = Array.from({ length: raw.lanes }, (_, i) => {
    const offset = raw.oneway ? (i - (raw.lanes - 1) / 2) * LANE_M : 0.3 + (i + 0.5) * LANE_M;
    return offsetLine(center, offset, mpu);
  });
  const stream = makeStream(speed, raw.flow, binS);
  return {
    ...raw,
    speed,
    baseSpeed: speed,
    baseFlow: raw.flow,
    baseStream: stream,
    added: null,
    queueM: null,
    extraHours: null,
    lostTime: null,
    center,
    band,
    bandWidth,
    laneLines,
    stream,
    phase: hashPhase(raw.id),
  };
}

function busSpeedKmh(ratio: number): number {
  return 26 * (0.3 + 0.7 * ratio);
}

export interface AreaInfo {
  id: string;
  name: string;
  place: string;
  path: string;
}

export async function loadAreas(): Promise<AreaInfo[]> {
  try {
    const index = await getJson<{ areas: AreaInfo[] }>("areas.json");
    return index.areas;
  } catch {
    return [];
  }
}

export async function loadTwin(areaPath = ""): Promise<TwinData> {
  const dir = areaPath ? `${areaPath}/` : "";
  const [meta, network, buses, stops, base] = await Promise.all([
    getJson<Meta>(`${dir}meta.json`),
    getJson<{ bin_s: number; segments: RawSegment[] }>(`${dir}network.json`),
    getJson<{ bin_s: number; routes: RawBusRoute[] }>(`${dir}buses.json`),
    getJson<{ stops: Omit<Stop, "u" | "v">[] }>(`${dir}stops.json`),
    getJson<RawBase>(`${dir}base.json`),
  ]);
  const [rawContext, rawMetro, quality] = await Promise.all([
    getJson<RawContext>(`${dir}context.json`).catch(() => null),
    getJson<RawMetro>(`${dir}metro.json`).catch(() => null),
    getJson<Quality>(`${dir}quality.json`).catch(() => null),
  ]);
  const rawSignals = await getJson<{ signals: (Omit<Signal, "u" | "v"> & { lon: number; lat: number })[] }>(
    `${dir}signals.json`,
  ).catch(() => ({ signals: [] }));
  const rawSources = await getJson<{ sources: RawSource[] }>(`${dir}sources.json`).catch(() => ({ sources: [] }));
  const rawSensitive = await getJson<{ places: (Omit<SensitivePlace, "u" | "v"> & { lon: number; lat: number })[] }>(
    `${dir}sensitive.json`,
  ).catch(() => ({ places: [] }));
  const rawZoning = await getJson<Omit<Zoning, "polygons"> & { polygons: { zone: string; ring: number[] }[] }>(
    `${dir}zones.json`,
  ).catch(() => null);
  const mpu = metersPerUnit(meta.center[1]);

  const segments: Segment[] = network.segments.map(({ coords, ...raw }) => {
    // Donde el flujo viene de conteos, la velocidad sale de ese flujo: la del archivo no baja en las puntas.
    const speed = meta.synthetic_traffic ? raw.speed : citySpeeds(raw.vf, raw.cls, raw.lanes, raw.flow);
    const segment = segmentFrom(raw, lineFromLonLat(coords, mpu), speed, network.bin_s, mpu);
    return segment;
  });

  meta.profile = dayProfile(segments, meta.bins);
  const busSpeeds = meta.profile.ratio.map(busSpeedKmh);
  const busRoutes: BusRoute[] = buses.routes.map(({ coords, ...raw }) => {
    const line = offsetLine(lineFromLonLat(coords, mpu), 4.5, mpu);
    return {
      ...raw,
      line,
      stream: makeStream(busSpeeds, raw.bph, buses.bin_s),
      phase: hashPhase(raw.id),
    };
  });

  const toLines = (list: number[][]) => list.map((c) => lineFromLonLat(c, mpu));
  const context: Context | null = rawContext && {
    roads: rawContext.roads.map((r) => ({ rank: r.r, name: r.n, line: lineFromLonLat(r.c, mpu) })),
    green: toLines(rawContext.green),
    water: toLines(rawContext.water),
    waterways: toLines(rawContext.waterways),
    rail: toLines(rawContext.rail),
  };
  const metro: Metro | null = rawMetro && {
    lines: rawMetro.lines.map((l) => ({
      ...l,
      parts: toLines(l.parts),
      trains: (l.trains ?? []).map((r) => ({ ...r, path: lineFromLonLat(r.path, mpu) })),
    })),
    stations: rawMetro.stations.map(({ lon, lat, ...s }) => ({ ...s, u: lonToU(lon), v: latToV(lat) })),
  };

  return {
    meta,
    zoning: rawZoning && { ...rawZoning, polygons: rawZoning.polygons.map((p) => ({ zone: p.zone, line: lineFromLonLat(p.ring, mpu) })) },
    sensitive: rawSensitive.places.map(({ lon, lat, ...p }) => ({ ...p, u: lonToU(lon), v: latToV(lat) })),
    quality,
    mpu,
    segments,
    buses: busRoutes,
    stops: stops.stops.map((s) => ({ ...s, u: lonToU(s.lon), v: latToV(s.lat) })),
    measured: (meta.measured_points ?? []).map((p, i) => ({ ...p, id: `m${i}`, u: lonToU(p.lon), v: latToV(p.lat) })),
    base: {
      boundary: toLines(meta.boundary ?? []),
      buildings: toLines(base.buildings),
      levels: base.levels,
      green: toLines(base.green),
      water: toLines(base.water),
      waterways: toLines(base.waterways),
      paths: base.paths.map((p) => ({ kind: p.kind, line: lineFromLonLat(p.coords, mpu) })),
    },
    context,
    metro,
    signals: rawSignals.signals.map(({ lon, lat, ...s }) => ({ ...s, u: lonToU(lon), v: latToV(lat) })),
    sources: rawSources.sources.map(({ lon, lat, gate, ...s }) => ({
      ...s,
      u: lonToU(lon),
      v: latToV(lat),
      gateU: lonToU(gate[0]),
      gateV: latToV(gate[1]),
    })),
  };
}
