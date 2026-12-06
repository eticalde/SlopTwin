import { interpolateLab, scaleLinear } from "d3";
import { type Line, latToV, lonToU, pointAt, type PointOnLine } from "../geo";
import type { Segment, SourceKind, TwinData } from "../data";
import { clock } from "../sim/clock";
import { lerpBins } from "../sim/stream";
import { type MicroSim, type ProjectWay, projectRoutesThrough, simOf } from "../sim/micro";
import type { Driveway } from "../sim/trips";
import { forEachModelCar, isProjectCar, type ModelStream, modelStatus, modelStreams, projectFlow, QUEUE_SPACING_M, queuedCars, verticalQueue } from "../sim/modelCars";
import type { GateMark } from "../access";
import type { MapMarks } from "../scenarios";
import type { WorkMarks } from "../works";
import { drawIcon, type IconName } from "../iconShapes";
import { routeIndex } from "../routes";
import { drawLights } from "./lights";
import { drawImiv, type ImivMarks } from "./imiv";
import { drawMetro } from "./metro";
import { countOverlaps } from "./overlaps";
import { CAR_L, drawBuses, drawCars } from "./vehicles";
import { CLASS_RANK, COLORS, diffColorQ, ratioColorQ } from "../scale";
import { autosDia, CLASES_COLA, CLASES_DESVIO, CLASES_DURACION, colorDeClase, type CapaMovilidad, NEUTRO } from "../movilidad";

export interface View {
  tx: number;
  ty: number;
  k: number;
  w: number;
  h: number;
  mpu: number;
  /** Parte visible del canvas cuando se dibuja con margen fuera de pantalla. */
  screen?: { x0: number; y0: number; x1: number; y1: number };
}

export function screenOf(view: View) {
  return view.screen ?? { x0: 0, y0: 0, x1: view.w, y1: view.h };
}

export interface LayerVisibility {
  speed: boolean;
  vehicles: boolean;
  buses: boolean;
  routes: boolean;
  metro: boolean;
  signals: boolean;
  stops: boolean;
  sources: boolean;
  buildings: boolean;
  measured: boolean;
  imiv: boolean;
  onlyMeasured: boolean;
  sensitive: boolean;
  zones: boolean;
  /** Autos del motor de agentes en vez de los que siguen las colas del modelo. */
  agents: boolean;
}

export const FONT = '"Inter", system-ui, sans-serif';
const FONT_DISPLAY = '"Space Grotesk", "Inter", system-ui, sans-serif';

/** Marcas que dibujó el último cuadro de cada capa, para leer el mapa sin mirar píxeles. */
export const drawnCounts = { streets: 0, cars: 0, projectCars: 0, plotCars: 0, parked: 0, modelCars: 0, buses: 0, lights: 0, signals: 0, stops: 0, sources: 0, measured: 0, trains: 0 };

/** Si el último cuadro dibujó autos del modelo, a qué hora del día y cuánto tardó en ubicarlos y pintarlos, en ms. */
export const modelCarFrame = { on: false, t: 0, ms: 0 };

/** Cuadros con autos del modelo desde la última vez que se pidió reiniciar la cuenta: cuántos, su suma y el más lento, en ms. */
export const modelCarTotals = { frames: 0, sumMs: 0, maxMs: 0 };
/** Sondeo de medición solo para desarrollo: cuántas parejas de vehículos se superponen en el próximo cuadro que dibuja los vehículos. */
export const overlapProbe = { requested: false, count: -1 };
let modelSnapshot: number[][] = [];
const VEHICLE_MIN_ZOOM_PX_PER_M = 0.45;

export function pxPerMeter(view: View): number {
  return view.k / view.mpu;
}

export function zoomOf(view: View): number {
  return Math.log2(view.k / 256);
}

function visible(view: View, bbox: [number, number, number, number], marginPx = 40): boolean {
  const m = marginPx / view.k;
  const u0 = -view.tx / view.k - m;
  const v0 = -view.ty / view.k - m;
  const u1 = (view.w - view.tx) / view.k + m;
  const v1 = (view.h - view.ty) / view.k + m;
  return bbox[2] >= u0 && bbox[0] <= u1 && bbox[3] >= v0 && bbox[1] <= v1;
}

// Límites de la vista en unidades del mapa, [u0, v0, u1, v1], para probar muchas figuras contra la misma vista.
const viewBounds = new Float64Array(4);

/** Guarda los límites de la vista con un margen en píxeles, para usarlos con `inViewBounds`. */
function setViewBounds(view: View, marginPx: number) {
  const m = marginPx / view.k;
  viewBounds[0] = -view.tx / view.k - m;
  viewBounds[1] = -view.ty / view.k - m;
  viewBounds[2] = (view.w - view.tx) / view.k + m;
  viewBounds[3] = (view.h - view.ty) / view.k + m;
}

/** Si una caja toca los últimos límites guardados con `setViewBounds`. */
function inViewBounds(bbox: Line["bbox"]): boolean {
  return bbox[2] >= viewBounds[0] && bbox[0] <= viewBounds[2] && bbox[3] >= viewBounds[1] && bbox[1] <= viewBounds[3];
}

function tracePath(ctx: CanvasRenderingContext2D, view: View, line: Line, close = false) {
  const { u, v } = line;
  const x0 = view.tx + view.k * u[0];
  const y0 = view.ty + view.k * v[0];
  ctx.moveTo(x0, y0);
  for (let i = 1; i < u.length; i++) ctx.lineTo(view.tx + view.k * u[i], view.ty + view.k * v[i]);
  // Se cierra volviendo al primer punto: con miles de figuras en un path, closePath de Chrome tarda en proporción al path entero.
  if (close) ctx.lineTo(x0, y0);
}

const buildingShade = scaleLinear<string>()
  .domain([0, 4, 16])
  .range(["#E3E3EB", "#D9D9E4", "#CFCFDC"])
  .interpolate(interpolateLab)
  .clamp(true);

const patterns = new Map<string, CanvasPattern | null>();

function pattern(ctx: CanvasRenderingContext2D, key: "parque" | "trama"): CanvasPattern | null {
  if (patterns.has(key)) return patterns.get(key)!;
  const tile = document.createElement("canvas");
  tile.width = tile.height = key === "parque" ? 7 : 8;
  const t = tile.getContext("2d")!;
  if (key === "parque") {
    t.fillStyle = "#E2EBDF";
    t.fillRect(0, 0, 7, 7);
    t.fillStyle = "rgba(30, 122, 78, 0.3)";
    t.beginPath();
    t.arc(2, 2, 0.9, 0, Math.PI * 2);
    t.arc(5.5, 5.5, 0.9, 0, Math.PI * 2);
    t.fill();
  } else {
    t.strokeStyle = "rgba(67, 56, 202, 0.5)";
    t.lineWidth = 1.2;
    t.beginPath();
    t.moveTo(-1, 9);
    t.lineTo(9, -1);
    t.moveTo(-1, 1);
    t.lineTo(1, -1);
    t.moveTo(7, 9);
    t.lineTo(9, 7);
    t.stroke();
  }
  const made = ctx.createPattern(tile, "repeat");
  patterns.set(key, made);
  return made;
}

const ROAD_MIN_PX: Record<number, number> = { 6: 6, 5: 5, 4: 4, 3: 3.2, 2: 2.4, 1: 1.4 };

function roadWidthPx(seg: Segment, view: View): number {
  const rank = CLASS_RANK[seg.cls] ?? 1;
  const roadMeters = seg.oneway ? seg.bandWidth + 1 : seg.bandWidth * 2 + 1.6;
  return Math.max(ROAD_MIN_PX[rank], roadMeters * pxPerMeter(view));
}

// Agrupaciones que solo dependen de la geometría; se calculan una vez por área.
const shadeGroups = new WeakMap<TwinData, [string, Line[]][]>();
const baseRoads = new WeakMap<TwinData, Segment[]>();
const pathsByKind = new WeakMap<TwinData, Map<string, Line[]>>();

function groupsOf(data: TwinData): [string, Line[]][] {
  let groups = shadeGroups.get(data);
  if (groups) return groups;
  const byShade = new Map<string, Line[]>();
  data.base.buildings.forEach((b, i) => {
    const shade = buildingShade(data.base.levels[i]);
    const list = byShade.get(shade);
    if (list) list.push(b);
    else byShade.set(shade, [b]);
  });
  groups = [...byShade];
  shadeGroups.set(data, groups);
  return groups;
}

/** Olvida lo que se guardó de las calles de `data`, para cuando su red cambia. */
export function forgetStreets(data: TwinData) {
  baseRoads.delete(data);
  segmentsEndingAt.delete(data);
}

function roadsOf(data: TwinData): Segment[] {
  let roads = baseRoads.get(data);
  if (roads) return roads;
  roads = data.segments.filter((seg) => seg.oneway || seg.dir === "fwd");
  roads.sort((a, b) => (CLASS_RANK[a.cls] ?? 1) - (CLASS_RANK[b.cls] ?? 1));
  baseRoads.set(data, roads);
  return roads;
}

function pathsOf(data: TwinData): Map<string, Line[]> {
  let byKind = pathsByKind.get(data);
  if (byKind) return byKind;
  byKind = new Map();
  for (const p of data.base.paths) {
    const list = byKind.get(p.kind);
    if (list) list.push(p.line);
    else byKind.set(p.kind, [p.line]);
  }
  pathsByKind.set(data, byKind);
  return byKind;
}

export function drawBase(ctx: CanvasRenderingContext2D, view: View, data: TwinData, layers: LayerVisibility) {
  const z = zoomOf(view);
  const ppm = pxPerMeter(view);
  ctx.fillStyle = COLORS.planoOut;
  ctx.fillRect(0, 0, view.w, view.h);

  const [w, s, e, n] = data.meta.bbox;
  const x0 = view.tx + view.k * lonToU(w);
  const y0 = view.ty + view.k * latToV(n);
  const x1 = view.tx + view.k * lonToU(e);
  const y1 = view.ty + view.k * latToV(s);
  ctx.fillStyle = COLORS.plano;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

  setViewBounds(view, 40);
  ctx.fillStyle = pattern(ctx, "parque") ?? "#E2EBDF";
  ctx.beginPath();
  for (const g of data.base.green) if (inViewBounds(g.bbox)) tracePath(ctx, view, g, true);
  ctx.fill();

  ctx.fillStyle = COLORS.agua;
  ctx.beginPath();
  for (const g of data.base.water) if (inViewBounds(g.bbox)) tracePath(ctx, view, g, true);
  ctx.fill();
  ctx.strokeStyle = COLORS.agua;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, 10 * ppm);
  ctx.beginPath();
  for (const g of data.base.waterways) if (inViewBounds(g.bbox)) tracePath(ctx, view, g);
  ctx.stroke();

  if (layers.buildings && z >= 14) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLORS.edificioBorde;
    for (const [shade, list] of groupsOf(data)) {
      ctx.fillStyle = shade;
      ctx.beginPath();
      for (const b of list) if (visible(view, b.bbox, 0)) tracePath(ctx, view, b, true);
      ctx.fill();
      ctx.stroke();
    }
  }

  if (z >= 15) {
    const minor: Record<string, { color: string; meters: number; minPx: number; dash?: number[] }> = {
      service: { color: COLORS.papel, meters: 4, minPx: 1 },
      living_street: { color: COLORS.papel, meters: 5, minPx: 1.2 },
      pedestrian: { color: "#EEEEF3", meters: 6, minPx: 1.2 },
      footway: { color: "#B9BAD0", meters: 0, minPx: 1, dash: [2, 3] },
      cycleway: { color: COLORS.verdeBici, meters: 0, minPx: 1.4, dash: [5, 3] },
    };
    for (const [kind, style] of Object.entries(minor)) {
      if (style.dash && z < 16) continue;
      ctx.strokeStyle = style.color;
      ctx.lineWidth = Math.max(style.minPx, style.meters * ppm);
      ctx.setLineDash(style.dash ?? []);
      ctx.beginPath();
      for (const line of pathsOf(data).get(kind) ?? []) if (inViewBounds(line.bbox)) tracePath(ctx, view, line);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Calles visibles en orden de jerarquía; las consecutivas de igual ancho van en un solo trazo.
  const roads: Segment[] = [];
  const widths: number[] = [];
  for (const seg of roadsOf(data)) {
    if (!visible(view, seg.center.bbox)) continue;
    roads.push(seg);
    widths.push(Math.round(roadWidthPx(seg, view) * 2) / 2);
  }
  for (const pass of ["casing", "fill"] as const) {
    ctx.strokeStyle = pass === "casing" ? COLORS.bordeCalle : COLORS.papel;
    const extra = pass === "casing" ? 1.5 : 0;
    let i = 0;
    while (i < roads.length) {
      const width = widths[i];
      ctx.lineWidth = width + extra;
      ctx.beginPath();
      for (; i < roads.length && widths[i] === width; i++) tracePath(ctx, view, roads[i].center);
      ctx.stroke();
    }
  }
}

const SPEED_LOW_ZOOM_PX: Record<number, number> = { 6: 5, 5: 4.5, 4: 4, 3: 3.2, 2: 2.4, 1: 1.4 };

export type StreetMode = "speed" | "diff" | CapaMovilidad;

const NEUTRAL_STREET = NEUTRO;
const LOCAL_RANK = 1;
const QUEUE_MIN_PX = 4;
// Tramos hacia atrás que se recorren como máximo al dibujar una cola larga.
const QUEUE_MAX_HOPS = 30;
// Ancho de las calles donde se pierde tiempo: de LOST_MIN_PX a LOST_MIN_PX + LOST_EXTRA_PX según sus horas.
const LOST_MIN_PX = 3;
const LOST_EXTRA_PX = 9;
const LOST_LABELS = 3;
const LOST_LABEL_AT = 0.25;
const LOST_LABEL_OFFSET_PX = 18;

/** Autos al día que el proyecto suma a una calle local; cero en las demás. */
function localAddedPerDay(seg: Segment, binS: number): number {
  if (!seg.added || (CLASS_RANK[seg.cls] ?? LOCAL_RANK) !== LOCAL_RANK) return 0;
  return autosDia(seg.added, binS);
}

function streetColor(seg: Segment, tb: number, mode: StreetMode, binS: number): string {
  if (mode === "diff") return diffColorQ(lerpBins(seg.speed, tb) - lerpBins(seg.baseSpeed, tb));
  if (mode === "duracion") return seg.extraHours ? colorDeClase(CLASES_DURACION, seg.extraHours) : NEUTRAL_STREET;
  if (mode === "desvio") {
    const added = localAddedPerDay(seg, binS);
    return added >= 1 ? colorDeClase(CLASES_DESVIO, added) : NEUTRAL_STREET;
  }
  if (mode === "colas" || mode === "demora") return NEUTRAL_STREET;
  return ratioColorQ(lerpBins(seg.speed, tb) / seg.vf);
}

// Calles rápidas se retiran para que las lentas destaquen; las demás según jerarquía.
const RATIO_RECEDE = 0.75;
const ALPHA_RECEDE = 0.5;
const ALPHA_LOCAL = 0.65;
const ALPHA_MID = 0.8;
const ALPHA_HIGH = 0.9;
const ALPHA_DIFF_UNCHANGED = 0.4;
const ALPHA_DIFF_CHANGED = 0.9;
const RANK_MID_MAX = 3;

function streetAlpha(seg: Segment, bin: number, mode: StreetMode, rank: number, binS: number) {
  if (mode === "desvio") return localAddedPerDay(seg, binS) >= 1 ? 0.95 : 0.3;
  if (mode === "duracion") return seg.extraHours ? 0.95 : 0.3;
  if (mode === "colas" || mode === "demora") return 0.3;
  if (mode === "diff") {
    const unchanged = Math.abs(seg.speed[bin] - seg.baseSpeed[bin]) < 0.5;
    return unchanged ? ALPHA_DIFF_UNCHANGED : ALPHA_DIFF_CHANGED;
  }
  const ratio = seg.speed[bin] / seg.vf;
  return ratio >= RATIO_RECEDE ? ALPHA_RECEDE : rank === 1 ? ALPHA_LOCAL : rank <= RANK_MID_MAX ? ALPHA_MID : ALPHA_HIGH;
}

/** Traza los últimos `meters` metros de la línea, que es donde se forma la cola antes del cruce. */
function traceTail(ctx: CanvasRenderingContext2D, view: View, line: Line, meters: number) {
  const start = Math.max(0, line.length - meters);
  const { u, v, cum } = line;
  let i = 1;
  while (i < u.length - 1 && cum[i] <= start) i++;
  const span = cum[i] - cum[i - 1] || 1;
  const f = (start - cum[i - 1]) / span;
  ctx.moveTo(view.tx + view.k * (u[i - 1] + (u[i] - u[i - 1]) * f), view.ty + view.k * (v[i - 1] + (v[i] - v[i - 1]) * f));
  for (; i < u.length; i++) ctx.lineTo(view.tx + view.k * u[i], view.ty + view.k * v[i]);
}

const pointKey = (u: number, v: number) => `${u},${v}`;
const segmentsEndingAt = new WeakMap<TwinData, Map<string, Segment[]>>();

/** Tramo de la misma calle que llega al inicio de `seg`; ahí sigue una cola que no cabe en `seg`. */
function upstreamOf(data: TwinData, seg: Segment): Segment | null {
  let index = segmentsEndingAt.get(data);
  if (!index) {
    index = new Map();
    for (const s of data.segments) {
      const last = s.center.u.length - 1;
      const key = pointKey(s.center.u[last], s.center.v[last]);
      const ending = index.get(key);
      if (ending) ending.push(s);
      else index.set(key, [s]);
    }
    segmentsEndingAt.set(data, index);
  }
  const candidates = index.get(pointKey(seg.center.u[0], seg.center.v[0])) ?? [];
  return candidates.find((s) => s !== seg && s.osm_id !== seg.osm_id && s.name && s.name === seg.name) ?? null;
}

/** Cola de cada tramo a escala, desde su final hacia atrás y por los tramos anteriores de la misma calle; un punto marca el cruce que bloquea. */
function drawQueues(ctx: CanvasRenderingContext2D, view: View, data: TwinData, segments: Segment[], tb: number, ppm: number) {
  ctx.lineCap = "butt";
  for (const seg of segments) {
    if (!seg.queueM) continue;
    const meters = lerpBins(seg.queueM, tb);
    if (meters < 1) continue;
    const ratio = meters / seg.center.length;
    ctx.strokeStyle = colorDeClase(CLASES_COLA, ratio);
    ctx.lineWidth = Math.max(QUEUE_MIN_PX, seg.bandWidth * ppm * 0.8);
    ctx.beginPath();
    let remaining = meters;
    let current: Segment | null = seg;
    for (let hop = 0; current && remaining > 0 && hop < QUEUE_MAX_HOPS; hop++) {
      traceTail(ctx, view, current.center, Math.min(remaining, current.center.length));
      remaining -= current.center.length;
      current = remaining > 0 ? upstreamOf(data, current) : null;
    }
    ctx.stroke();
    if (ratio > 1) {
      ctx.fillStyle = COLORS.lento;
      ctx.beginPath();
      ctx.arc(view.tx + view.k * seg.center.u[0], view.ty + view.k * seg.center.v[0], ctx.lineWidth * 0.9, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
}

const hoursLabel = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });
const labelPose: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

/** Calles donde se concentra el tiempo perdido, más anchas cuantas más horas. */
function drawLostTime(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  const focos = data.segments.filter((s) => s.lostTime);
  if (!focos.length) return;
  const max = Math.max(...focos.map((s) => s.lostTime!.horas));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = COLORS.lento;
  for (const seg of focos) {
    if (!visible(view, seg.center.bbox)) continue;
    ctx.lineWidth = LOST_MIN_PX + LOST_EXTRA_PX * Math.sqrt(seg.lostTime!.horas / max);
    ctx.beginPath();
    tracePath(ctx, view, seg.center);
    ctx.stroke();
  }
}

/** Traza de las rutas del proyecto que pasan por la calle elegida, en el color del proyecto. */
function drawProjectRoutes(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  selectedId: string,
  high: boolean,
  ppm: number,
) {
  const routes = projectRoutesThrough(selectedId);
  if (!routes || routes.segmentIds.length === 0) return;
  const byId = new Map(data.segments.map((seg) => [seg.id, seg]));
  ctx.strokeStyle = COLORS.proyecto;
  ctx.lineCap = "round";
  for (const id of routes.segmentIds) {
    const seg = byId.get(id);
    if (!seg) continue;
    const rank = CLASS_RANK[seg.cls] ?? 1;
    const width = high ? Math.max(2, seg.bandWidth * ppm * 0.92) : SPEED_LOW_ZOOM_PX[rank];
    ctx.lineWidth = Math.max(2, width * 0.45);
    ctx.beginPath();
    tracePath(ctx, view, high ? seg.band : seg.center);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

export function drawStreets(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  tb: number,
  selectedId: string | null,
  mode: StreetMode = "speed",
  onlyMeasured = false,
) {
  // El llamador limpia el canvas antes de recortar al área simulada.
  const bin = Math.floor(tb);
  const z = zoomOf(view);
  const ppm = pxPerMeter(view);
  const high = z >= 15;
  // Donde hay conteos, las calles estimadas se dibujan más tenues que las medidas.
  const hasMeasured = !data.meta.synthetic_traffic;
  const binS = data.meta.bin_s;
  const list = data.segments.filter((seg) => {
    const rank = CLASS_RANK[seg.cls] ?? 1;
    if (onlyMeasured && hasMeasured && !seg.measured) return false;
    if (rank === 1 && z < 14) return false;
    return visible(view, seg.center.bbox);
  });
  list.sort((a, b) => (CLASS_RANK[a.cls] ?? 1) - (CLASS_RANK[b.cls] ?? 1));
  drawnCounts.streets = list.length;
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";

  const selected = list.find((seg) => seg.id === selectedId);
  // Agrupa por jerarquía, color, opacidad y ancho: un trazo por grupo, sin romper el orden por jerarquía.
  const groups = new Map<string, { color: string; alpha: number; width: number; lines: Line[] }>();
  for (const seg of list) {
    const rank = CLASS_RANK[seg.cls] ?? 1;
    const line = high ? seg.band : seg.center;
    const width = Math.round((high ? Math.max(2, seg.bandWidth * ppm * 0.92) : SPEED_LOW_ZOOM_PX[rank]) * 2) / 2;
    const alpha = streetAlpha(seg, bin, mode, rank, binS);
    const color = streetColor(seg, tb, mode, binS);
    const key = `${rank}|${color}|${alpha}|${width}`;
    const group = groups.get(key);
    if (group) group.lines.push(line);
    else groups.set(key, { color, alpha, width, lines: [line] });
  }
  // Las calles que agrega el proyecto llevan su color en el borde, sobre un fondo claro donde se ven los autos.
  for (const [color, extra] of [
    [COLORS.proyecto, 5],
    [COLORS.papel, 0],
  ] as const) {
    ctx.strokeStyle = color;
    for (const seg of list) {
      if (!seg.obra) continue;
      ctx.lineWidth = (high ? Math.max(2, seg.bandWidth * ppm * 0.92) : SPEED_LOW_ZOOM_PX[CLASS_RANK[seg.cls] ?? 1]) + extra;
      ctx.beginPath();
      tracePath(ctx, view, high ? seg.band : seg.center);
      ctx.stroke();
    }
  }
  for (const { color, alpha, width, lines } of groups.values()) {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const line of lines) tracePath(ctx, view, line);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (mode === "colas") drawQueues(ctx, view, data, list, tb, ppm);
  if (mode === "demora") drawLostTime(ctx, view, data);

  if (selected) {
    const line = high ? selected.band : selected.center;
    const width = high ? Math.max(2, selected.bandWidth * ppm * 0.92) : SPEED_LOW_ZOOM_PX[CLASS_RANK[selected.cls] ?? 1];
    ctx.strokeStyle = COLORS.tinta;
    ctx.lineWidth = width + 2;
    ctx.beginPath();
    tracePath(ctx, view, line);
    ctx.stroke();
    ctx.strokeStyle = streetColor(selected, tb, mode, binS);
    ctx.lineWidth = width + 1;
    ctx.beginPath();
    tracePath(ctx, view, line);
    ctx.stroke();
  }
  if (selected) drawProjectRoutes(ctx, view, data, selected.id, high, ppm);
}

const scratch: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

export function vehiclesVisible(view: View): boolean {
  return pxPerMeter(view) >= VEHICLE_MIN_ZOOM_PX_PER_M;
}

// Estado compartido de los visitantes, fijado antes de recorrer para no crear un cierre por calle.
let vTx = 0;
let vTy = 0;
let vK = 0;
let vSim: MicroSim;
const carPoses: number[] = [];
// Autos que van apareciendo o desapareciendo, agrupados por opacidad.
const FADE_STEPS = 4;
const fading: number[][] = Array.from({ length: FADE_STEPS }, () => []);
// Los autos del proyecto van aparte, para pintarlos de su color.
const tripPoses: number[] = [];
const tripFading: number[][] = Array.from({ length: FADE_STEPS }, () => []);
const CAR_POSE_LENGTH = 5;
const BUS_POSE_LENGTH = 4;

function pushCar(alpha: number, brake: number, project: boolean) {
  const step = Math.min(FADE_STEPS - 1, Math.floor(alpha * FADE_STEPS));
  const list = project ? (alpha >= 1 ? tripPoses : tripFading[step]) : alpha >= 1 ? carPoses : fading[step];
  list.push(vTx + vK * scratch.u, vTy + vK * scratch.v, scratch.du, scratch.dv, brake);
}

// Buses por color de recorrido: los que van a la vista y los que van apareciendo o desapareciendo.
const busPts = new Map<string, number[]>();
const busFading = new Map<string, number[]>();
let vBuses: TwinData["buses"];

function pushBus(route: number, alpha: number) {
  const map = alpha >= 1 ? busPts : busFading;
  const color = vBuses[route].color;
  let pts = map.get(color);
  if (!pts) map.set(color, (pts = []));
  pts.push(vTx + vK * scratch.u, vTy + vK * scratch.v, scratch.du, scratch.dv);
}

// Con los autos del modelo, el motor de agentes solo aporta los buses.
let vOnlyBuses = false;

function visitVehicle(i: number) {
  const bus = vSim.busOf(i);
  if (bus < 0 && vOnlyBuses) return;
  vSim.pose(i, scratch);
  if (bus >= 0) pushBus(bus, vSim.fade(i));
  else pushCar(vSim.fade(i), vSim.brake[i], vSim.dest[i] >= 0);
}

// Cuadras hacia atrás por donde sigue una cola que no cabe en su tramo.
const MODEL_SPILL_HOPS = 3;
// Metros al inicio y al final de su tramo en que un auto en movimiento aparece y se desvanece.
const MODEL_FADE_M = 8;
// Margen en píxeles alrededor de la pantalla para contar un tramo o un auto como visible.
const SEGMENT_MARGIN_PX = 40;
// Espacio entre un bus y un auto del modelo que ocupan la misma pista del mismo tramo.
const BUS_CLEARANCE_M = 1;
// Buses en pantalla agrupados por tramo; se reconstruyen cada cuadro.
let busHead = new Int32Array(0);
let busNext = new Int32Array(0);
let busAlong = new Float64Array(0);
let busLaneOf = new Int32Array(0);
let busHalf = new Float64Array(0);
let busCount = 0;
// Índice de cada tramo en data.segments, armado una vez por red.
const segmentToIndex = new WeakMap<TwinData, Map<Segment, number>>();

/** Índice de un tramo en data.segments; arma el mapa completo la primera vez. */
function indexOfSegment(data: TwinData, seg: Segment): number {
  let index = segmentToIndex.get(data);
  if (!index) {
    index = new Map();
    for (let i = 0; i < data.segments.length; i++) index.set(data.segments[i], i);
    segmentToIndex.set(data, index);
  }
  return index.get(seg) ?? -1;
}

/** Visita de un bus del cuadro: lo agrega al grupo de su tramo. */
function visitBusForCollision(i: number) {
  if (vSim.busOf(i) < 0) return;
  if (busCount >= busAlong.length) {
    const cap = Math.max(8, busAlong.length * 2);
    const along = new Float64Array(cap);
    along.set(busAlong.subarray(0, busCount));
    busAlong = along;
    const next = new Int32Array(cap);
    next.set(busNext.subarray(0, busCount));
    busNext = next;
    const laneOf = new Int32Array(cap);
    laneOf.set(busLaneOf.subarray(0, busCount));
    busLaneOf = laneOf;
    const half = new Float64Array(cap);
    half.set(busHalf.subarray(0, busCount));
    busHalf = half;
  }
  const net = vSim.net;
  const l = vSim.link[i];
  const b = busCount++;
  busAlong[b] = net.s0[l] + vSim.x[i];
  busLaneOf[b] = vSim.lane[i];
  busHalf[b] = vSim.len[i] / 2;
  const s = net.seg[l];
  busNext[b] = busHead[s];
  busHead[s] = b;
}

/** Recorre los buses en pantalla y los agrupa por tramo. */
function collectBuses(sim: MicroSim, data: TwinData, view: View) {
  const segCount = data.segments.length;
  if (busHead.length < segCount) busHead = new Int32Array(segCount);
  busHead.fill(-1, 0, segCount);
  busCount = 0;
  vSim = sim;
  const m = 40 / view.k;
  sim.forEachIn(-view.tx / view.k - m, -view.ty / view.k - m, (view.w - view.tx) / view.k + m, (view.h - view.ty) / view.k + m, visitBusForCollision);
}
let vData: TwinData;
let vSeg: Segment;
let vStreams: Map<string, ModelStream>;
let vT = 0;
let vW = 0;
let vH = 0;
// Cuadras de atrás del tramo que se recorre y cuánto se corre en cada una un auto que no cabe; se arman con el primero.
const spillChain: Segment[] = [];
const spillShiftM = new Float64Array(MODEL_SPILL_HOPS);
let spillReady = false;
const segmentToUpstream = new WeakMap<Segment, Segment | null>();

function upstreamCached(seg: Segment): Segment | null {
  let upstream = segmentToUpstream.get(seg);
  if (upstream === undefined) {
    upstream = upstreamOf(vData, seg);
    segmentToUpstream.set(seg, upstream);
  }
  return upstream;
}

/** Cuadras de atrás del tramo, cada una con el largo que le deja libre su propia cola a esta hora. */
function buildSpillChain() {
  spillChain.length = 0;
  let shift = 0;
  let current: Segment | null = vSeg;
  for (let hop = 0; hop < MODEL_SPILL_HOPS; hop++) {
    current = upstreamCached(current);
    if (!current) break;
    const upstream = vStreams.get(current.id);
    const ownQueueM = upstream ? (QUEUE_SPACING_M * Math.ceil(verticalQueue(upstream, vT))) / upstream.lanes : 0;
    shift += Math.max(0, current.center.length - ownQueueM);
    spillShiftM[spillChain.length] = shift;
    spillChain.push(current);
  }
  spillReady = true;
}

// Paso de la secuencia que reparte los autos del proyecto de un tramo entre los que entran al terreno, los que salen de
// él y los que pasan de largo; distinto del que elige cuáles son del proyecto.
const PLOT_SPLIT_FRACTION = 0.7548776662;
// Autos que pasan frente a un portón entre dos cuadros desde los cuales se toma por un salto de hora: nadie entra ni sale.
const PLOT_SYNC_CARS = 40;
// Autos que entran al terreno o salen de él en un cuadro, a lo más.
const PLOT_PER_FRAME = 3;

/** Portón del proyecto sobre su tramo, con los autos del modelo: hasta qué auto del tramo ya pasó frente a él. */
interface PlotGate {
  seg: Segment | null;
  /** Metros desde el inicio del tramo. */
  s: number;
  /** Número del último auto que pasó; NaN mientras no se cuenta desde un cuadro anterior. */
  passed: number;
  stream: ModelStream | null;
  frame: number;
}

const plotIn: PlotGate = { seg: null, s: 0, passed: NaN, stream: null, frame: -1 };
const plotOut: PlotGate = { seg: null, s: 0, passed: NaN, stream: null, frame: -1 };
let plotFrame = 0;
// Del tramo que se recorre, si tiene un portón: dónde quedan, qué parte de los autos del proyecto entra o sale por
// ellos y hasta qué auto ya los pasó en este cuadro.
let vPlot = false;
let vInS = Infinity;
let vOutS = -Infinity;
let vInShare = 0;
let vOutShare = 0;
let vFirstK = -1;
let vInPast = -1;
let vOutPast = -1;

// Autos por segundo que llegan al proyecto y que salen de él a la hora del cuadro.
let plotArrive = 0;
let plotLeave = 0;

/** Deja los portones del proyecto listos para el cuadro; false si el proyecto no tiene un paso por donde entrar o salir. */
function watchPlotGates(data: TwinData, sim: MicroSim, t: number): boolean {
  plotFrame += 1;
  const gates = sim.plotGates;
  plotIn.seg = gates?.in ? data.segments[gates.in.seg] : null;
  plotOut.seg = gates?.out ? data.segments[gates.out.seg] : null;
  if (!gates || (!plotIn.seg && !plotOut.seg)) return false;
  plotIn.s = gates.in?.s ?? 0;
  plotOut.s = gates.out?.s ?? 0;
  const hour = Math.floor(t / 3600) % 24;
  plotArrive = gates.trips.arrive[hour] / 3600;
  plotLeave = gates.trips.leave[hour] / 3600;
  return true;
}

/**
 * Cuenta los autos del proyecto que pasaron frente a un portón desde el cuadro anterior: los que llegan entran al
 * terreno desde donde iban y, por cada uno que sale, deja el terreno el que esperaba en el portón.
 */
function crossPlotGate(gate: PlotGate, past: number, stream: ModelStream, sim: MicroSim) {
  if (gate.frame !== plotFrame - 1 || gate.stream !== stream) gate.passed = NaN;
  gate.frame = plotFrame;
  gate.stream = stream;
  if (vFirstK < 0) return;
  const now = Math.max(past, vFirstK - 1);
  const from = gate.passed;
  // Tras un salto de hora parte de nuevo; un auto que retrocede un puesto en su cola no vuelve a pasar.
  if (!(Math.abs(now - from) <= PLOT_SYNC_CARS)) {
    gate.passed = now;
    return;
  }
  if (now <= from) return;
  gate.passed = now;
  const seg = gate.seg as Segment;
  let crossed = 0;
  for (let k = from + 1; k <= now && crossed < PLOT_PER_FRAME; k++) {
    if (!isProjectCar(stream, k)) continue;
    const split = (k * PLOT_SPLIT_FRACTION) % 1;
    if (gate === plotIn) {
      if (split >= vInShare) continue;
      pointAt(seg.laneLines[k % seg.laneLines.length] ?? seg.center, gate.s, scratch);
      sim.enterPlot(scratch);
    } else {
      if (split < 1 - vOutShare) continue;
      sim.leavePlot();
    }
    crossed += 1;
  }
}

/**
 * Ubica un auto del modelo; si la cola no cabe en su tramo, sigue detrás de la cola propia de la cuadra anterior de la
 * misma calle. Devuelve false cuando el auto ya queda más atrás de esas cuadras, porque los que siguen quedan aún más atrás.
 * En el tramo de un portón del proyecto, el auto que llega al terreno deja la calle en el de entrada y el que sale
 * aparece en ella frente al de salida.
 */
function visitModelCar(k: number, x: number, stopped: boolean, project: boolean): boolean {
  if (vPlot) {
    if (vFirstK < 0) vFirstK = k;
    if (x >= vInS) vInPast = k;
    if (x >= vOutS) vOutPast = k;
    if (project) {
      const split = (k * PLOT_SPLIT_FRACTION) % 1;
      if (split < vInShare) {
        if (x >= vInS || k <= plotIn.passed) return true;
      } else if (split >= 1 - vOutShare && x < vOutS && !(k <= plotOut.passed)) {
        return true;
      }
    }
  }
  let current = vSeg;
  if (x < 0) {
    if (!spillReady) buildSpillChain();
    let hop = 0;
    while (hop < spillChain.length && x + spillShiftM[hop] < 0) hop++;
    if (hop === spillChain.length) return false;
    current = spillChain[hop];
    x += spillShiftM[hop];
  }
  const lane = current.laneLines[k % current.laneLines.length] ?? current.center;
  const along = Math.min(x, lane.length);
  // Los buses son agentes que no ven a los autos del modelo; donde hay un bus, el auto del modelo no se dibuja.
  if (busCount > 0) {
    const s = indexOfSegment(vData, current);
    for (let b = busHead[s]; b >= 0; b = busNext[b]) {
      if (busLaneOf[b] === k % current.laneLines.length && Math.abs(along - busAlong[b]) < busHalf[b] + CAR_L / 2 + BUS_CLEARANCE_M) return true;
    }
  }
  pointAt(lane, along, scratch);
  // Los autos fuera de la pantalla no se dibujan, pero la visita sigue porque los que siguen pueden estar en pantalla.
  const sx = vTx + vK * scratch.u;
  const sy = vTy + vK * scratch.v;
  if (sx < -SEGMENT_MARGIN_PX || sx > vW + SEGMENT_MARGIN_PX || sy < -SEGMENT_MARGIN_PX || sy > vH + SEGMENT_MARGIN_PX) return true;
  let alpha = 1;
  if (!stopped && current === vSeg) {
    alpha = Math.min(1, along / MODEL_FADE_M, (lane.length - along) / MODEL_FADE_M);
  }
  if (alpha <= 0) return true;
  if (alpha >= 1) {
    // Los autos sin desvanecimiento van directo a su lista.
    (project ? tripPoses : carPoses).push(sx, sy, scratch.du, scratch.dv, stopped ? 1 : 0);
    return true;
  }
  pushCar(alpha, stopped ? 1 : 0, project);
  return true;
}

/**
 * Cola que el último cuadro dibujó en un tramo con los autos del modelo, para comparar el mapa con las tarjetas.
 *
 * Args:
 *   segmentId: id del tramo.
 *
 * Returns:
 *   Los autos en cola sobre el tramo y la hora del cuadro, en segundos del día; null si el cuadro no dibujó autos del
 *   modelo o el tramo no tiene series.
 */
export function queueDrawnOn(segmentId: string): { cars: number; t: number } | null {
  const stream = modelCarFrame.on ? vStreams.get(segmentId) : undefined;
  return stream ? { cars: queuedCars(stream, modelCarFrame.t), t: modelCarFrame.t } : null;
}

// Tramos visibles con sus curvas, del último cuadro; se rearman solo si cambian la vista o las curvas.
const visibleSegments: Segment[] = [];
const visibleStreams: ModelStream[] = [];
let visibleFor: Map<string, ModelStream> | null = null;
let visibleTx = NaN;
let visibleTy = NaN;
let visibleK = NaN;
let visibleW = NaN;
let visibleH = NaN;

/** Arma la lista de tramos visibles con curvas del modelo para la vista. */
function collectVisibleSegments(view: View, data: TwinData, streams: Map<string, ModelStream>) {
  visibleSegments.length = 0;
  visibleStreams.length = 0;
  const m = SEGMENT_MARGIN_PX / view.k;
  const u0 = -view.tx / view.k - m;
  const v0 = -view.ty / view.k - m;
  const u1 = (view.w - view.tx) / view.k + m;
  const v1 = (view.h - view.ty) / view.k + m;
  for (const seg of data.segments) {
    const stream = streams.get(seg.id);
    const bbox = seg.center.bbox;
    if (!stream || bbox[2] < u0 || bbox[0] > u1 || bbox[3] < v0 || bbox[1] > v1) continue;
    visibleSegments.push(seg);
    visibleStreams.push(stream);
  }
  visibleFor = streams;
  visibleTx = view.tx;
  visibleTy = view.ty;
  visibleK = view.k;
  visibleW = view.w;
  visibleH = view.h;
}

/**
 * Autos de cada tramo visible desde las series del modelo, con su cola en la línea de detención. Los del proyecto que
 * pasan frente a sus portones entran al terreno o salen de él en la simulación.
 */
function placeModelCars(view: View, data: TwinData, streams: Map<string, ModelStream>, t: number, sim: MicroSim) {
  vData = data;
  vStreams = streams;
  vT = t;
  vW = view.w;
  vH = view.h;
  if (streams !== visibleFor || view.tx !== visibleTx || view.ty !== visibleTy || view.k !== visibleK || view.w !== visibleW || view.h !== visibleH) collectVisibleSegments(view, data, streams);
  const gated = watchPlotGates(data, sim, t);
  for (let i = 0; i < visibleSegments.length; i++) {
    const seg = visibleSegments[i];
    const stream = visibleStreams[i];
    vSeg = seg;
    spillReady = false;
    const isIn = seg === plotIn.seg;
    const isOut = seg === plotOut.seg;
    vPlot = gated && (isIn || isOut);
    if (!vPlot) {
      forEachModelCar(stream, t, visitModelCar);
      continue;
    }
    // De los autos del proyecto del tramo, los que usan cada portón; el resto pasa de largo.
    const flow = projectFlow(stream, t);
    vInShare = isIn && flow > 0 ? Math.min(1, plotArrive / flow) : 0;
    vOutShare = isOut && flow > 0 ? Math.min(1 - vInShare, plotLeave / flow) : 0;
    vInS = isIn ? plotIn.s : Infinity;
    vOutS = isOut ? plotOut.s : -Infinity;
    vFirstK = -1;
    vInPast = -1;
    vOutPast = -1;
    forEachModelCar(stream, t, visitModelCar);
    if (isIn) crossPlotGate(plotIn, vInPast, stream, sim);
    if (isOut) crossPlotGate(plotOut, vOutPast, stream, sim);
  }
  vPlot = false;
}

/**
 * Si los autos del mapa salen de las series del modelo: cuando el modelo las entrega y no se pidió el motor de agentes.
 *
 * Args:
 *   data: la red.
 *   layers: las capas encendidas.
 *
 * Returns:
 *   true si los autos salen del modelo.
 */
export function drawsModelCars(data: TwinData, layers: LayerVisibility): boolean {
  return !layers.agents && modelStatus(data) === "ready";
}

/**
 * Cierra el sondeo de superposiciones del cuadro: cuenta las parejas de vehículos que se dibujan y libera la captura.
 *
 * Args:
 *   ppm: píxeles por metro del cuadro.
 *   modelCars: si los autos salieron del modelo, en cuyo caso las listas del motor no traen autos.
 *   enginePart: si este cuadro llegó a la parte del motor de agentes; los buses solo se cargan ahí.
 */
function finishOverlapProbe(ppm: number, modelCars: boolean, enginePart: boolean) {
  if (!overlapProbe.requested) return;
  const carLists = modelCars ? modelSnapshot : [carPoses, tripPoses, ...fading, ...tripFading];
  const busLists = enginePart ? [...busPts.values(), ...busFading.values()] : [];
  overlapProbe.count = countOverlaps(carLists, CAR_POSE_LENGTH, busLists, BUS_POSE_LENGTH, ppm);
  overlapProbe.requested = false;
  modelSnapshot = [];
}

export function drawVehicles(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  t: number,
  layers: LayerVisibility,
) {
  ctx.clearRect(0, 0, view.w, view.h);
  drawnCounts.cars = 0;
  drawnCounts.projectCars = 0;
  drawnCounts.plotCars = 0;
  drawnCounts.buses = 0;
  drawnCounts.lights = 0;
  drawnCounts.modelCars = 0;
  modelCarFrame.on = false;
  if (!vehiclesVisible(view)) {
    if (overlapProbe.requested) {
      overlapProbe.count = 0;
      overlapProbe.requested = false;
    }
    return;
  }
  const ppm = pxPerMeter(view);
  vTx = view.tx;
  vTy = view.ty;
  vK = view.k;
  const sim = simOf(data);
  const moving = layers.vehicles || layers.buses;

  const streams = drawsModelCars(data, layers) ? modelStreams(data) : null;

  // Las luces siguen la hora de los autos: la del reloj con los del modelo, la de la simulación con los agentes.
  if (layers.signals) drawnCounts.lights = drawLights(ctx, view, sim.net, streams ? t : moving && sim.ready ? sim.t : t);
  if (streams && layers.vehicles) {
    const start = performance.now();
    carPoses.length = 0;
    tripPoses.length = 0;
    for (const list of fading) list.length = 0;
    for (const list of tripFading) list.length = 0;
    if (layers.buses && sim.alpha > 0) collectBuses(sim, data, view);
    else busCount = 0;
    placeModelCars(view, data, streams, t, sim);
    drawCars(ctx, carPoses, ppm, 1);
    drawCars(ctx, tripPoses, ppm, 1, COLORS.proyecto);
    for (let k = 0; k < FADE_STEPS; k++) drawCars(ctx, fading[k], ppm, (k + 0.5) / FADE_STEPS);
    for (let k = 0; k < FADE_STEPS; k++) drawCars(ctx, tripFading[k], ppm, (k + 0.5) / FADE_STEPS, COLORS.proyecto);
    let projectCarPoseValues = tripPoses.length;
    for (const list of tripFading) projectCarPoseValues += list.length;
    drawnCounts.projectCars = projectCarPoseValues / CAR_POSE_LENGTH;
    let modelCarPoseValues = carPoses.length;
    for (const list of fading) modelCarPoseValues += list.length;
    drawnCounts.modelCars = modelCarPoseValues / CAR_POSE_LENGTH + drawnCounts.projectCars;
    modelCarFrame.on = true;
    modelCarFrame.t = t;
    modelCarFrame.ms = performance.now() - start;
    modelCarTotals.frames += 1;
    modelCarTotals.sumMs += modelCarFrame.ms;
    modelCarTotals.maxMs = Math.max(modelCarTotals.maxMs, modelCarFrame.ms);
    if (overlapProbe.requested) modelSnapshot = [carPoses, tripPoses, ...fading, ...tripFading].map((list) => list.slice());
  }
  vOnlyBuses = streams !== null;
  // Con los autos del modelo, de la simulación salen los buses y los autos del proyecto que van por dentro del terreno.
  const inPlot = streams !== null && layers.vehicles && sim.parkers.length > 0;
  if (!(layers.buses || (layers.vehicles && !streams) || inPlot) || sim.alpha <= 0) {
    finishOverlapProbe(ppm, streams !== null && layers.vehicles, false);
    drawnCounts.cars = drawnCounts.modelCars;
    return;
  }

  carPoses.length = 0;
  tripPoses.length = 0;
  for (const list of fading) list.length = 0;
  for (const list of tripFading) list.length = 0;
  for (const pts of busPts.values()) pts.length = 0;
  for (const pts of busFading.values()) pts.length = 0;
  vSim = sim;
  vBuses = data.buses;
  const m = 40 / view.k;
  sim.forEachIn(-view.tx / view.k - m, -view.ty / view.k - m, (view.w - view.tx) / view.k + m, (view.h - view.ty) / view.k + m, visitVehicle);
  for (const g of sim.ghosts) {
    if (g.bus < 0 && vOnlyBuses) continue;
    const alpha = Math.min(sim.ghostPose(g, scratch), 0.99);
    if (g.bus >= 0) pushBus(g.bus, alpha);
    else pushCar(alpha, 0, g.project);
  }
  // Los autos del proyecto que van por dentro del terreno, entre el portón y su estacionamiento.
  for (const parker of sim.parkers) pushCar(sim.parkerPose(parker, scratch), 0, true);
  drawnCounts.plotCars = sim.parkers.length;
  drawCars(ctx, carPoses, ppm, sim.alpha);
  for (let k = 0; k < FADE_STEPS; k++) drawCars(ctx, fading[k], ppm, (sim.alpha * (k + 0.5)) / FADE_STEPS);
  drawCars(ctx, tripPoses, ppm, sim.alpha, COLORS.proyecto);
  for (let k = 0; k < FADE_STEPS; k++) drawCars(ctx, tripFading[k], ppm, (sim.alpha * (k + 0.5)) / FADE_STEPS, COLORS.proyecto);
  ctx.globalAlpha = sim.alpha;
  drawBuses(ctx, busPts, ppm);
  ctx.globalAlpha = sim.alpha * 0.5;
  drawBuses(ctx, busFading, ppm);
  ctx.globalAlpha = 1;
  let agentProjectPoseValues = tripPoses.length;
  for (const list of tripFading) agentProjectPoseValues += list.length;
  const agentProjectCars = agentProjectPoseValues / CAR_POSE_LENGTH;
  let agentCarPoseValues = carPoses.length;
  for (const list of fading) agentCarPoseValues += list.length;
  drawnCounts.cars = agentCarPoseValues / CAR_POSE_LENGTH + agentProjectCars + drawnCounts.modelCars;
  drawnCounts.projectCars += agentProjectCars;
  for (const pts of busPts.values()) drawnCounts.buses += pts.length / BUS_POSE_LENGTH;
  for (const pts of busFading.values()) drawnCounts.buses += pts.length / BUS_POSE_LENGTH;
  finishOverlapProbe(ppm, streams !== null && layers.vehicles, true);
}

interface Box {
  x: number;
  y: number;
  r: number;
}

function collides(boxes: Box[], b: Box): boolean {
  return boxes.some((o) => Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r);
}

function drawBoundary(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  ctx.beginPath();
  for (const line of data.base.boundary) tracePath(ctx, view, line);
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(251, 251, 254, 0.85)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 1.75;
  ctx.setLineDash([12, 4, 2, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Franja de `radio` alrededor del terreno: el trazo ancho con esquinas redondas es el buffer exacto. */
function drawReach(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks) {
  if (!marks.radio || marks.terrenoAbierto || marks.terreno.length < 3) return;
  const pts = marks.terreno.map((p) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const);
  ctx.save();
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = 2 * marks.radio * view.k;
  ctx.strokeStyle = "rgba(30, 122, 78, 0.09)";
  ctx.stroke();
  ctx.restore();
  for (const g of marks.ganan) {
    const x = view.tx + view.k * g.u;
    const y = view.ty + view.k * g.v;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.verde;
    ctx.fill();
    ctx.strokeStyle = COLORS.papel;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

/** Terreno del proyecto, sin pintar sobre la ficha de su estacionamiento, que va en el lienzo de los autos. */
function drawTerrain(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks, ways: ProjectWay[], card: ParkingCard | null) {
  ctx.save();
  if (card) {
    ctx.beginPath();
    ctx.rect(0, 0, view.w, view.h);
    ctx.rect(card.x - card.w / 2 - 1.5, card.y - PARKING_H / 2 - 1.5, card.w + 5, PARKING_H + 5);
    ctx.clip("evenodd");
  }
  paintTerrain(ctx, view, marks, ways);
  ctx.restore();
}

function paintTerrain(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks, ways: ProjectWay[]) {
  const pts = marks.terreno.map((p) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const);
  if (!pts.length) return;
  const ink = marks.verde ? COLORS.verde : COLORS.proyecto;
  const trace = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  if (!marks.terrenoAbierto) {
    ctx.save();
    // El achurado deja libre el paso de cada acceso, para que se vea a los autos entrar y salir.
    const ppm = pxPerMeter(view);
    for (const way of ways) {
      for (const shape of [() => traceAisle(ctx, view, way.drive, driveHalf(ppm) + 1), () => traceDrive(ctx, view, way, driveHalf(ppm) + 1)]) {
        ctx.beginPath();
        ctx.rect(0, 0, view.w, view.h);
        shape();
        ctx.clip("evenodd");
      }
    }
    trace();
    ctx.closePath();
    ctx.fillStyle = marks.verde ? "rgba(30, 122, 78, 0.12)" : "rgba(67, 56, 202, 0.08)";
    ctx.fill();
    ctx.fillStyle = pattern(ctx, marks.verde ? "parque" : "trama") ?? "rgba(67, 56, 202, 0.12)";
    ctx.fill();
    ctx.restore();
  }
  trace();
  if (!marks.terrenoAbierto) ctx.closePath();
  ctx.lineJoin = "round";
  ctx.strokeStyle = COLORS.papel;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  if (marks.terrenoAbierto) ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!marks.terrenoAbierto) return;
  pts.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, i === 0 ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? ink : COLORS.papel;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}

/** Trazado de cada recorrido de bus, con su color, bajo los rótulos. */
const ROUTE_LABEL_GAP_PX = 220;
const ROUTE_LABEL_CLEAR_PX = 30;

/** Recorridos coloreados por familia; con uno elegido, el resto se apaga y solo él lleva números. */
/** Routes drawn in the last frame, for the legend. */
export let routesInView: string[] = [];
// The static canvas is drawn larger than the screen; this many pixels on each side are off screen.
let routeViewInset = 0;

export function setRouteViewInset(px: number) {
  routeViewInset = px;
}

/** True when some vertex of the line falls inside the visible map (bbox alone is too coarse for long routes). */
function crossesView(view: View, line: Line): boolean {
  const { u, v } = line;
  for (let i = 0; i < u.length; i++) {
    const x = view.tx + view.k * u[i];
    const y = view.ty + view.k * v[i];
    if (x >= routeViewInset && y >= routeViewInset && x <= view.w - routeViewInset && y <= view.h - routeViewInset) return true;
  }
  return false;
}

function drawRoutes(ctx: CanvasRenderingContext2D, view: View, data: TwinData, selectedRoute: string | null) {
  const z = zoomOf(view);
  const index = routeIndex(data.buses);
  const width = z >= 16 ? 3 : z >= 14.5 ? 2.25 : 1.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const ordered = selectedRoute
    ? [...data.buses.filter((b) => b.route !== selectedRoute), ...data.buses.filter((b) => b.route === selectedRoute)]
    : data.buses;
  const seen = new Set<string>();
  for (const bus of ordered) {
    if (!visible(view, bus.line.bbox)) continue;
    if (!crossesView(view, bus.line)) continue;
    seen.add(bus.route);
    const chosen = bus.route === selectedRoute;
    ctx.globalAlpha = selectedRoute ? (chosen ? 1 : 0.14) : 0.75;
    ctx.strokeStyle = index.byRoute.get(bus.route)?.color ?? bus.color;
    ctx.lineWidth = chosen ? width + 2 : width;
    if (chosen) {
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = COLORS.papel;
      ctx.lineWidth = width + 5;
      ctx.beginPath();
      tracePath(ctx, view, bus.line);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = index.byRoute.get(bus.route)?.color ?? bus.color;
    }
    ctx.beginPath();
    tracePath(ctx, view, bus.line);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (z < 14.5) return;

  const placed: { x: number; y: number }[] = [];
  const routes = selectedRoute ? [index.byRoute.get(selectedRoute)].filter((r) => r !== undefined) : [...index.byRoute.values()];
  const perRoute = selectedRoute ? 8 : 2;
  const scr = screenOf(view);
  ctx.font = `700 10.5px ${FONT_DISPLAY}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const info of routes) {
    const { u, v } = info.main.line;
    if (!visible(view, info.main.line.bbox)) continue;
    let count = 0;
    let walked = ROUTE_LABEL_GAP_PX / 2;
    for (let i = 1; i < u.length && count < perRoute; i++) {
      const x0 = view.tx + view.k * u[i - 1];
      const y0 = view.ty + view.k * v[i - 1];
      const x = view.tx + view.k * u[i];
      const y = view.ty + view.k * v[i];
      walked += Math.hypot(x - x0, y - y0);
      if (walked < ROUTE_LABEL_GAP_PX) continue;
      if (x < scr.x0 + 30 || y < scr.y0 + 30 || x > scr.x1 - 30 || y > scr.y1 - 30) continue;
      if (placed.some((p) => Math.abs(p.x - x) < ROUTE_LABEL_CLEAR_PX * 1.4 && Math.abs(p.y - y) < ROUTE_LABEL_CLEAR_PX * 0.6)) continue;
      drawRouteBadge(ctx, info.route, info.color, x, y);
      placed.push({ x, y });
      walked = 0;
      count++;
    }
  }
  routesInView = [...seen].sort();
}

function drawRouteBadge(ctx: CanvasRenderingContext2D, route: string, color: string, x: number, y: number) {
  const w = ctx.measureText(route).width + 11;
  const h = 15;
  const left = x - w / 2;
  ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
  ctx.fillRect(left + 1.5, y - h / 2 + 1.5, w, h);
  ctx.fillStyle = COLORS.papel;
  ctx.fillRect(left, y - h / 2, w, h);
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, y - h / 2 + 0.5, w - 1, h - 1);
  ctx.fillStyle = color;
  ctx.fillRect(left + 1, y - h / 2 + 1, 3, h - 2);
  ctx.fillStyle = COLORS.tinta;
  ctx.fillText(route, left + 6.5, y + 0.5);
}

/** Ficha cuadrada con el mismo ícono de la barra de capas; invertida si está seleccionada. */
function drawIconBadge(ctx: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number, selected: boolean) {
  const bg = selected ? COLORS.tinta : COLORS.papel;
  const ink = selected ? COLORS.papel : COLORS.tinta;
  const h = size / 2;
  ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
  ctx.fillRect(x - h + 1.5, y - h + 1.5, size, size);
  ctx.fillStyle = bg;
  ctx.fillRect(x - h, y - h, size, size);
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 1.25;
  ctx.strokeRect(x - h + 0.5, y - h + 0.5, size - 1, size - 1);
  drawIcon(ctx, name, x, y, size - 5, ink, bg);
}

const SOURCE_ICONS: Record<SourceKind, IconName> = {
  parking: "parking",
  retail: "shop",
  industry: "factory",
  school: "school",
  health: "health",
  fuel: "fuel",
  sport: "sport",
  housing: "house",
  building: "building",
};

// Zoom desde el que las casas de cada cuadra llevan su ícono; de más lejos son un punto en la vereda.
const HOUSE_ICON_ZOOM = 17;

/**
 * Portones por donde entran y salen autos: una ficha en la vereda con el ícono del tipo de recinto y, más chicas, las
 * casas de cada cuadra de barrio.
 */
function drawSources(ctx: CanvasRenderingContext2D, view: View, data: TwinData, boxes: Box[]) {
  const zoom = zoomOf(view);
  if (zoom < 15.5) return;
  const net = simOf(data).net;
  for (const gate of net.gates) {
    const x = view.tx + view.k * gate.u;
    const y = view.ty + view.k * gate.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    drawnCounts.sources++;
    if (gate.house && zoom < HOUSE_ICON_ZOOM) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = COLORS.marca;
      ctx.fillRect(x - 2, y - 2, 4, 4);
      ctx.globalAlpha = 1;
      continue;
    }
    const size = gate.house ? 13 : 17;
    const h = size / 2;
    ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
    ctx.fillRect(x - h + 1.5, y - h + 1.5, size, size);
    ctx.fillStyle = COLORS.marca;
    ctx.fillRect(x - h, y - h, size, size);
    drawIcon(ctx, SOURCE_ICONS[net.sources[gate.source].kind], x, y, size - 5, COLORS.papel, COLORS.marca);
    if (!gate.house) boxes.push({ x, y, r: 10 });
  }
}

/** Cruces con semáforo vistos de lejos: un punto y, al acercarse, la ficha con su ícono. De cerca se dibujan sus luces. */
function drawSignals(ctx: CanvasRenderingContext2D, view: View, data: TwinData, boxes: Box[]) {
  const z = zoomOf(view);
  if (z < 14) return;
  for (const s of data.signals) {
    const x = view.tx + view.k * s.u;
    const y = view.ty + view.k * s.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    drawnCounts.signals++;
    if (z >= 15.5) {
      drawIconBadge(ctx, "signal", x, y, 18, false);
      boxes.push({ x, y, r: 10 });
    } else {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.tinta;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = COLORS.papel;
      ctx.stroke();
    }
  }
}

/** Colegios, jardines y centros de salud: un punto con poco zoom, la ficha al acercarse y el nombre de cerca. */
function drawSensitive(ctx: CanvasRenderingContext2D, view: View, data: TwinData, boxes: Box[]) {
  const z = zoomOf(view);
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const p of data.sensitive) {
    const x = view.tx + view.k * p.u;
    const y = view.ty + view.k * p.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    if (z < 14.5) {
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.marca;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = COLORS.papel;
      ctx.stroke();
      continue;
    }
    if (collides(boxes, { x, y, r: 11 })) continue;
    drawIconBadge(ctx, p.kind === "salud" ? "health" : "school", x, y, 20, false);
    boxes.push({ x, y, r: 11 });
    if (z < 16.5) continue;
    const label = p.name || p.type;
    ctx.lineWidth = 3;
    ctx.strokeStyle = COLORS.papel;
    ctx.strokeText(label, x + 14, y);
    ctx.fillStyle = COLORS.tinta;
    ctx.fillText(label, x + 14, y);
  }
}

/** Zonas del plan regulador: verde si solo admite área verde, marca si admite vivienda, gris el resto. */
function drawZones(ctx: CanvasRenderingContext2D, view: View, data: TwinData, boxes: Box[]) {
  const zoning = data.zoning;
  if (!zoning) return;
  const z = zoomOf(view);
  ctx.lineWidth = 1;
  ctx.font = `600 10px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const p of zoning.polygons) {
    if (!visible(view, p.line.bbox)) continue;
    const allows = zoning.zones[p.zone]?.allows;
    const color = !allows ? COLORS.grafito : allows.residencial ? COLORS.marca : allows.area_verde ? COLORS.verde : COLORS.grafito;
    ctx.beginPath();
    tracePath(ctx, view, p.line, true);
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (z < 15.5) continue;
    const [u0, v0, u1, v1] = p.line.bbox;
    const x = view.tx + (view.k * (u0 + u1)) / 2;
    const y = view.ty + (view.k * (v0 + v1)) / 2;
    if ((u1 - u0) * view.k < 60 || collides(boxes, { x, y, r: 26 })) continue;
    boxes.push({ x, y, r: 26 });
    ctx.lineWidth = 3;
    ctx.strokeStyle = COLORS.papel;
    ctx.strokeText(p.zone, x, y);
    ctx.fillStyle = COLORS.tinta;
    ctx.fillText(p.zone, x, y);
    ctx.lineWidth = 1;
  }
}

/** Cruces con conteo IMIV, con el ícono de conteo. */
function drawMeasured(ctx: CanvasRenderingContext2D, view: View, data: TwinData, selectedId: string | null, boxes: Box[]) {
  for (const p of data.measured) {
    const x = view.tx + view.k * p.u;
    const y = view.ty + view.k * p.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    drawIconBadge(ctx, "count", x, y, 22, p.id === selectedId);
    drawnCounts.measured++;
    boxes.push({ x, y, r: 13 });
  }
}

const STAMP_RISE_PX = 30;
const STAMP_SPACING_PX = 1.5;

/** Ancho en pantalla del timbre con el nombre del proyecto. */
function stampWidth(ctx: CanvasRenderingContext2D, label: string): number {
  ctx.save();
  ctx.font = `700 13px ${FONT_DISPLAY}`;
  const w = ctx.measureText(label.toUpperCase()).width + STAMP_SPACING_PX * label.length + 20;
  ctx.restore();
  return w;
}

function drawStamp(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, ink: string = COLORS.proyecto, lift = 0) {
  const text = label.toUpperCase();
  const w = stampWidth(ctx, label);
  ctx.save();
  ctx.translate(x, y - STAMP_RISE_PX - lift);
  ctx.rotate(-0.07);
  ctx.font = `700 13px ${FONT_DISPLAY}`;
  const spacing = STAMP_SPACING_PX;
  const h = 26;
  ctx.fillStyle = "rgba(251, 251, 254, 0.88)";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.lineWidth = 1;
  ctx.strokeRect(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7);
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  let cx = -w / 2 + 10;
  for (const ch of text) {
    ctx.fillText(ch, cx, 1);
    cx += ctx.measureText(ch).width + spacing;
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(x, y - 17 - lift);
  ctx.lineTo(x, y - 4 - lift);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** Obras del proyecto: un anillo en cada semáforo nuevo y el trazo de la calle que se está marcando. */
function drawWorks(ctx: CanvasRenderingContext2D, view: View, works: WorkMarks) {
  for (const s of works.semaforos) {
    const x = view.tx + view.k * s.u;
    const y = view.ty + view.k * s.v;
    for (const [color, width] of [
      [COLORS.papel, 6],
      [COLORS.proyecto, 2.5],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(x, y, 17, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  const pts = works.trazo.map((p) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const);
  if (!pts.length) return;
  ctx.lineJoin = "round";
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = COLORS.papel;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = COLORS.proyecto;
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  pts.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, i === 0 ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? COLORS.proyecto : COLORS.papel;
    ctx.fill();
    ctx.strokeStyle = COLORS.proyecto;
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}

function drawMarks(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks, ways: ProjectWay[], card: ParkingCard | null) {
  drawReach(ctx, view, marks);
  drawTerrain(ctx, view, marks, ways, card);
  if (marks.obras) drawWorks(ctx, view, marks.obras);
  for (const a of marks.accesos) {
    const x = view.tx + view.k * a.u;
    const y = view.ty + view.k * a.v;
    ctx.fillStyle = COLORS.papel;
    ctx.strokeStyle = COLORS.proyecto;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLORS.proyecto;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!marks.sitio || !marks.etiqueta) return;
  const ink = marks.verde ? COLORS.verde : COLORS.proyecto;
  drawStamp(ctx, view.tx + view.k * marks.sitio.u, view.ty + view.k * marks.sitio.v, marks.etiqueta, ink, stampLift(ctx, view, marks, card));
}

const GATE_LABEL: Record<GateMark["lado"], string> = { entrada: "Entrada", salida: "Salida", ambas: "Entrada y salida" };
const NO_WAYS: ProjectWay[] = [];
// Medio ancho, en metros, de la franja que las fichas de los accesos dejan libre a los lados del paso por dentro del
// terreno, y del paso mismo.
const PATIO_HALF_M = 13;
const DRIVE_HALF_M = 3.5;
const DRIVE_ARROW_PX = 9;
// Ancho en pantalla desde el que esa franja se distingue y reemplaza a la ficha del portón.
const PATIO_SHOWS_PX = 18;
// Ancho en pantalla de la franja desde el que la ficha del acceso cabe a un lado; con menos va por fuera, hacia la calle.
const PATIO_LABEL_PX = 30;

function driveHalf(ppm: number): number {
  return Math.max(DRIVE_HALF_M * ppm, 3.5);
}

/** Traza el paso por dentro del terreno, desde donde los autos cruzan su borde hasta el edificio. */
function traceAisle(ctx: CanvasRenderingContext2D, view: View, drive: Driveway, half: number) {
  const x0 = view.tx + view.k * drive.door.u;
  const y0 = view.ty + view.k * drive.door.v;
  const x1 = view.tx + view.k * drive.park.u;
  const y1 = view.ty + view.k * drive.park.v;
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  const nx = (-(y1 - y0) / len) * half;
  const ny = ((x1 - x0) / len) * half;
  ctx.moveTo(x0 + nx, y0 + ny);
  ctx.lineTo(x1 + nx, y1 + ny);
  ctx.lineTo(x1 - nx, y1 - ny);
  ctx.lineTo(x0 - nx, y0 - ny);
  ctx.closePath();
}

/** Traza el paso entre el portón de la calle y el punto por donde los autos cruzan el borde del terreno. */
function traceDrive(ctx: CanvasRenderingContext2D, view: View, way: ProjectWay, half: number) {
  const x0 = view.tx + view.k * way.gate.u;
  const y0 = view.ty + view.k * way.gate.v;
  const x1 = view.tx + view.k * way.drive.door.u;
  const y1 = view.ty + view.k * way.drive.door.v;
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  const nx = (-(y1 - y0) / len) * half;
  const ny = ((x1 - x0) / len) * half;
  ctx.moveTo(x0 + nx, y0 + ny);
  ctx.lineTo(x1 + nx, y1 + ny);
  ctx.lineTo(x1 - nx, y1 - ny);
  ctx.lineTo(x0 - nx, y0 - ny);
  ctx.closePath();
}

/** Flecha pintada en el pavimento: punta en (x, y), en el sentido (dx, dy). */
function paintArrow(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number) {
  const s = DRIVE_ARROW_PX;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - dx * s - dy * s * 0.55, y - dy * s + dx * s * 0.55);
  ctx.lineTo(x - dx * s + dy * s * 0.55, y - dy * s - dx * s * 0.55);
  ctx.closePath();
  ctx.fill();
}

/**
 * Pavimento de los accesos del proyecto, que va bajo los autos: el paso entre la calle y el terreno, su tramo por
 * dentro hasta el edificio y una flecha pintada con el sentido en que pasan.
 */
export function drawDriveways(ctx: CanvasRenderingContext2D, view: View, data: TwinData, marks: MapMarks | undefined) {
  if (!marks?.sitio || marks.terreno.length < 3 || !vehiclesVisible(view)) return;
  const ways = simOf(data).projectDrives;
  if (!ways.length) return;
  const lane = driveHalf(pxPerMeter(view));
  const at = (p: { u: number; v: number }) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const;
  ctx.save();
  // Por dentro del terreno los pasos llegan hasta el edificio, donde se juntan.
  ctx.save();
  ctx.beginPath();
  marks.terreno.forEach((p, i) => (i ? ctx.lineTo(...at(p)) : ctx.moveTo(...at(p))));
  ctx.closePath();
  ctx.clip();
  ctx.lineCap = "round";
  for (const [color, width] of [
    [COLORS.proyecto, 2 * lane + 3],
    [COLORS.papel, 2 * lane],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const way of ways) {
      ctx.moveTo(...at(way.drive.door));
      ctx.lineTo(...at(way.drive.park));
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.lineCap = "butt";
  ctx.strokeStyle = COLORS.proyecto;
  ctx.lineWidth = 1.5;
  for (const way of ways) {
    const [x0, y0] = at(way.gate);
    const [x1, y1] = at(way.drive.door);
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1) continue;
    ctx.beginPath();
    traceDrive(ctx, view, way, lane);
    ctx.fillStyle = COLORS.papel;
    ctx.fill();
    // Solo los bordes de los lados: el paso queda abierto hacia la calle y hacia el terreno.
    const nx = (-(y1 - y0) / len) * lane;
    const ny = ((x1 - x0) / len) * lane;
    ctx.beginPath();
    ctx.moveTo(x0 + nx, y0 + ny);
    ctx.lineTo(x1 + nx, y1 + ny);
    ctx.moveTo(x0 - nx, y0 - ny);
    ctx.lineTo(x1 - nx, y1 - ny);
    ctx.stroke();
  }
  for (const way of ways) {
    const [x0, y0] = at(way.gate);
    const [x, y] = at(way.drive.door);
    const [px, py] = at(way.drive.park);
    // El sentido hacia adentro: del portón al borde o, si están en el mismo punto, del borde al edificio.
    const far = Math.hypot(x - x0, y - y0) >= 1 ? [x - x0, y - y0] : [px - x, py - y];
    const norm = Math.hypot(far[0], far[1]);
    if (norm < 1) continue;
    const dx = far[0] / norm;
    const dy = far[1] / norm;
    // La flecha va justo dentro del borde; con entrada y salida juntas, cada sentido por su derecha.
    const cx = x + dx * (DRIVE_ARROW_PX + 5);
    const cy = y + dy * (DRIVE_ARROW_PX + 5);
    const off = way.way === "both" ? Math.max(lane * 0.6, 4) : 0;
    ctx.fillStyle = "rgba(67, 56, 202, 0.55)";
    if (way.way !== "out") paintArrow(ctx, cx - dy * off + (dx * DRIVE_ARROW_PX) / 2, cy + dx * off + (dy * DRIVE_ARROW_PX) / 2, dx, dy);
    if (way.way !== "in") paintArrow(ctx, cx + dy * off - (dx * DRIVE_ARROW_PX) / 2, cy - dx * off - (dy * DRIVE_ARROW_PX) / 2, -dx, -dy);
    ctx.fillStyle = COLORS.papel;
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

// Ficha del estacionamiento del proyecto, que hace de edificio: sus pisos se llenan con la carga y, al lado, cuánto lleva.
const PARKING_FLOORS = 4;
const PARKING_H = 40;
const PARKING_PAD_PX = 6;
const PARKING_TOWER_W = 22;
const PARKING_BADGE_PX = 14;
const PARKING_FLOOR_GAP_PX = 2;
const PARKING_SHARE_FONT = `700 13px ${FONT}`;
const PARKING_DETAIL_FONT = `500 10.5px ${FONT}`;
const wholeCars = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

/** Ficha del estacionamiento del proyecto en pantalla: su centro, su ancho y la carga que muestra. */
interface ParkingCard {
  x: number;
  y: number;
  w: number;
  cars: number;
  capacity: number;
}

/**
 * Dónde va la ficha del estacionamiento del proyecto: centrada en el edificio, donde terminan sus accesos.
 *
 * Args:
 *   ctx: un lienzo, para medir el texto.
 *   view: la vista del mapa.
 *   data: la red.
 *   t: segundos del día.
 *   layers: las capas encendidas.
 *
 * Returns:
 *   La ficha con su carga a la hora t, o null si no se muestra. El ancho no cambia con la hora.
 */
function parkingCard(ctx: CanvasRenderingContext2D, view: View, data: TwinData, t: number, layers: LayerVisibility): ParkingCard | null {
  if (!layers.vehicles || !vehiclesVisible(view)) return null;
  const sim = simOf(data);
  const load = sim.parked(t);
  const way = sim.projectDrives[0];
  if (!load || !way) return null;
  const full = wholeCars.format(Math.round(load.capacity));
  ctx.save();
  ctx.font = PARKING_SHARE_FONT;
  const shareW = PARKING_BADGE_PX + 5 + ctx.measureText("100 %").width;
  ctx.font = PARKING_DETAIL_FONT;
  const textW = Math.max(shareW, ctx.measureText(`${full} de ${full}`).width);
  ctx.restore();
  const w = Math.round(PARKING_PAD_PX + PARKING_TOWER_W + 7 + textW + PARKING_PAD_PX + 2);
  return { x: view.tx + view.k * way.drive.park.u, y: view.ty + view.k * way.drive.park.v, w, cars: load.cars, capacity: load.capacity };
}

/**
 * Cuánto sube el timbre del proyecto para quedar parado sobre la ficha del estacionamiento en vez de taparla.
 *
 * Args:
 *   ctx: un lienzo, para medir el texto.
 *   view: la vista del mapa.
 *   marks: las marcas del proyecto.
 *   card: la ficha del estacionamiento, o null si no se muestra.
 *
 * Returns:
 *   Los pixeles que sube; 0 si no se topan.
 */
function stampLift(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks, card: ParkingCard | null): number {
  if (!card || !marks.sitio || !marks.etiqueta) return 0;
  const x = view.tx + view.k * marks.sitio.u;
  const y = view.ty + view.k * marks.sitio.v;
  const apart = Math.abs(x - card.x) >= (stampWidth(ctx, marks.etiqueta) + card.w) / 2 + 4;
  if (apart || y - STAMP_RISE_PX - 15 >= card.y + PARKING_H / 2 || y <= card.y - PARKING_H / 2) return 0;
  return y - 2 - (card.y - PARKING_H / 2);
}

/**
 * Carga del estacionamiento del proyecto a la hora t, en una ficha que hace de edificio: los pisos se llenan de abajo
 * hacia arriba. Va sobre los autos, que entran y salen por debajo, y se pinta en cada cuadro para seguir al reloj.
 *
 * Args:
 *   ctx: el lienzo de los vehículos.
 *   view: la vista del mapa.
 *   data: la red.
 *   t: segundos del día.
 *   layers: las capas encendidas.
 */
export function drawParkingLevel(ctx: CanvasRenderingContext2D, view: View, data: TwinData, t: number, layers: LayerVisibility) {
  drawnCounts.parked = 0;
  const card = parkingCard(ctx, view, data, t, layers);
  if (!card) return;
  const level = Math.min(1, Math.max(0, card.cars / card.capacity));
  const share = `${Math.round(level * 100)} %`;
  const detail = `${wholeCars.format(Math.round(card.cars))} de ${wholeCars.format(Math.round(card.capacity))}`;
  drawnCounts.parked = Math.round(card.cars);
  const w = card.w;
  const h = PARKING_H;
  const left = Math.round(card.x - w / 2);
  const top = Math.round(card.y - h / 2);
  ctx.save();
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
  ctx.fillRect(left + 2, top + 2, w, h);
  ctx.fillStyle = COLORS.papel;
  ctx.fillRect(left, top, w, h);
  ctx.strokeStyle = COLORS.proyecto;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(left + 0.75, top + 0.75, w - 1.5, h - 1.5);
  // El edificio: sus pisos, del primero al último, con lleno lo que va ocupado.
  const towerX = left + PARKING_PAD_PX;
  const towerH = h - 2 * PARKING_PAD_PX;
  const floorH = (towerH - (PARKING_FLOORS - 1) * PARKING_FLOOR_GAP_PX) / PARKING_FLOORS;
  for (let floor = 0; floor < PARKING_FLOORS; floor++) {
    const y = top + PARKING_PAD_PX + towerH - (floor + 1) * floorH - floor * PARKING_FLOOR_GAP_PX;
    const filled = Math.min(1, Math.max(0, level * PARKING_FLOORS - floor));
    ctx.fillStyle = "rgba(67, 56, 202, 0.16)";
    ctx.fillRect(towerX, y, PARKING_TOWER_W, floorH);
    if (filled <= 0) continue;
    ctx.fillStyle = COLORS.proyecto;
    ctx.fillRect(towerX, y, PARKING_TOWER_W * filled, floorH);
  }
  // La P de estacionamiento, la parte ocupada y los autos adentro de los que caben.
  const textX = towerX + PARKING_TOWER_W + 7;
  const lineY = top + 14;
  ctx.fillStyle = COLORS.proyecto;
  ctx.fillRect(textX, lineY - PARKING_BADGE_PX / 2, PARKING_BADGE_PX, PARKING_BADGE_PX);
  ctx.fillStyle = COLORS.papel;
  ctx.font = `700 10px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("P", textX + PARKING_BADGE_PX / 2, lineY + 0.5);
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.tinta;
  ctx.font = PARKING_SHARE_FONT;
  ctx.fillText(share, textX + PARKING_BADGE_PX + 5, lineY + 0.5);
  ctx.fillStyle = COLORS.grafito;
  ctx.font = PARKING_DETAIL_FONT;
  ctx.fillText(detail, textX, top + h - 11);
  ctx.restore();
}
const GATE_PILL_H = 20;
// Largo en pantalla desde el que el paso entre la calle y el terreno lleva una flecha con el sentido de los autos.
const GATE_ARROW_MIN_PX = 18;

/**
 * Entrada y salida marcadas en el terreno: el paso entre la calle y el punto marcado, y una ficha con su
 * nombre y los autos del proyecto que pasan por ahí a esta hora.
 */
function drawGates(ctx: CanvasRenderingContext2D, view: View, data: TwinData, marks: MapMarks, boxes: Box[], ways: ProjectWay[], card: ParkingCard | null) {
  if (!marks.puertas.length) return;
  const sim = simOf(data).projectGates;
  const at = (p: { u: number; v: number }) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const;
  const plot = marks.terreno.map(at);
  const inPlot = (x: number, y: number) => {
    let inside = false;
    for (let i = 0, j = plot.length - 1; i < plot.length; j = i++) {
      const [xa, ya] = plot[i];
      const [xb, yb] = plot[j];
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) inside = !inside;
    }
    return inside;
  };
  const patioHalf = PATIO_HALF_M * pxPerMeter(view);
  const n = marks.terreno.length || 1;
  const [cx, cy] = at({ u: marks.terreno.reduce((sum, p) => sum + p.u, 0) / n, v: marks.terreno.reduce((sum, p) => sum + p.v, 0) / n });
  const near = zoomOf(view) >= 15;
  const hour = Math.floor(clock.get().t / 3600) % 24;
  const arriving = sim?.trips.arrive[hour] ?? 0;
  const leaving = sim?.trips.leave[hour] ?? 0;
  const pills: { x: number; y: number; w: number }[] = [];
  // Si el modelo no usó lo marcado, los autos siguen por su portón de siempre y las fichas no lo tapan.
  const usual = sim ? null : simOf(data).projectGate;
  if (usual) pills.push({ x: at(usual)[0], y: at(usual)[1], w: 19 });
  // Tampoco tapan el timbre con el nombre del proyecto ni la ficha de su estacionamiento, que ocupa dos filas.
  if (marks.sitio && marks.etiqueta) {
    pills.push({ x: at(marks.sitio)[0], y: at(marks.sitio)[1] - STAMP_RISE_PX - stampLift(ctx, view, marks, card), w: stampWidth(ctx, marks.etiqueta) });
  }
  if (card) pills.push({ x: card.x, y: card.y - PARKING_H / 4, w: card.w }, { x: card.x, y: card.y + PARKING_H / 4, w: card.w });
  ctx.font = `600 11px ${FONT}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.lineCap = "round";
  for (const gate of marks.puertas) {
    const [x, y] = at(gate);
    const [sx, sy] = at(sim ? (gate.lado === "salida" ? sim.out : sim.in) : gate.calle);
    // Con el proyecto simulado, el paso del acceso va pintado bajo los autos y aquí solo queda su ficha.
    const paved = ways.find((w) => w.way === "both" || gate.lado === "ambas" || (gate.lado === "salida" ? w.way === "out" : w.way === "in"));
    const len = paved ? 0 : Math.hypot(x - sx, y - sy);
    if (len > 3) {
      for (const [color, width] of [
        [COLORS.papel, 7],
        [COLORS.proyecto, 3],
      ] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    if (len >= GATE_ARROW_MIN_PX && gate.lado !== "ambas") {
      // La flecha va al medio del paso, hacia el terreno en la entrada y hacia la calle en la salida.
      const sign = gate.lado === "entrada" ? 1 : -1;
      const dx = (sign * (x - sx)) / len;
      const dy = (sign * (y - sy)) / len;
      const mx = (x + sx) / 2 + dx * 5;
      const my = (y + sy) / 2 + dy * 5;
      ctx.fillStyle = COLORS.proyecto;
      ctx.strokeStyle = COLORS.papel;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx - dx * 11 - dy * 6.5, my - dy * 11 + dx * 6.5);
      ctx.lineTo(mx - dx * 11 + dy * 6.5, my - dy * 11 - dx * 6.5);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
    for (const [px, py, r] of paved
      ? []
      : ([
          [sx, sy, 3.5],
          [x, y, 5.5],
        ] as const)) {
      ctx.fillStyle = COLORS.proyecto;
      ctx.strokeStyle = COLORS.papel;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (!near) continue;
    const name = GATE_LABEL[gate.lado];
    const cars = gate.lado === "entrada" ? arriving : gate.lado === "salida" ? leaving : arriving + leaving;
    let rate = cars >= 1 ? `${Math.round(cars)} autos/h` : "";
    const nameW = ctx.measureText(name).width + 14;
    let w = nameW + (rate ? ctx.measureText(rate).width + 14 : 0);
    // La ficha queda del lado del terreno, para no tapar la calle ni los autos que entran.
    const away = Math.hypot(cx - sx, cy - sy) || 1;
    let ax = (cx - sx) / away;
    let ay = (cy - sy) / away;
    const reach = 10 + (Math.abs(ax) * w) / 2 + (Math.abs(ay) * GATE_PILL_H) / 2;
    let pill = { x: x + ax * reach, y: y + ay * reach, w };
    if (paved) {
      // A un lado del paso, pegada al borde por donde entran: el lado que cae dentro del terreno y sin otra ficha.
      const [qx, qy] = at(paved.drive.door);
      const [px, py] = at(paved.drive.park);
      const deep = Math.hypot(px - qx, py - qy);
      if (deep >= 1) {
        ax = (px - qx) / deep;
        ay = (py - qy) / deep;
      }
      // El mejor lugar para una ficha de ancho `wide`: sin tapar ningún paso, dentro del terreno y sin otra ficha encima.
      const beside = (wide: number) => {
        const side = patioHalf + 7 + (Math.abs(ay) * wide) / 2 + (Math.abs(ax) * GATE_PILL_H) / 2;
        const inward = 3 + (Math.abs(ax) * wide) / 2 + (Math.abs(ay) * GATE_PILL_H) / 2;
        const onPatio = (q: { x: number; y: number }) =>
          ways.some((o) => {
            const [dx, dy] = at(o.drive.door);
            const [ex, ey] = at(o.drive.park);
            for (let t = 0; t <= 1; t += 0.25) {
              if (Math.abs(dx + (ex - dx) * t - q.x) < wide / 2 + patioHalf + 3 && Math.abs(dy + (ey - dy) * t - q.y) < GATE_PILL_H / 2 + patioHalf + 3) return true;
            }
            return false;
          });
        let found = { x: 0, y: 0, w: wide };
        let cost = Infinity;
        for (const sign of [1, -1]) {
          const q = { x: qx - sign * ay * side + ax * inward, y: qy + sign * ax * side + ay * inward, w: wide };
          const c =
            (onPatio(q) ? 4 : 0) +
            (inPlot(q.x, q.y) ? 0 : 2) +
            (pills.some((o) => Math.abs(o.x - q.x) < (o.w + wide) / 2 + 4 && Math.abs(o.y - q.y) < GATE_PILL_H + 3) ? 1 : 0);
          if (c < cost) {
            cost = c;
            found = q;
          }
        }
        return { pill: found, cost };
      };
      let spot = beside(w);
      if (spot.cost > 0 && rate) {
        // Si con el flujo no cabe al lado de su paso, la ficha queda solo con el nombre.
        const short = beside(nameW);
        if (short.cost < spot.cost) {
          spot = short;
          rate = "";
          w = nameW;
        }
      }
      pill = spot.pill;
      if (patioHalf * 2 < PATIO_LABEL_PX) {
        // De lejos el paso es más chico que su ficha: va por fuera, hacia la calle, y no lo tapa.
        const out = 10 + (Math.abs(ax) * w) / 2 + (Math.abs(ay) * GATE_PILL_H) / 2;
        pill = { x: qx - ax * out, y: qy - ay * out, w };
      }
    }
    // Dos fichas marcadas muy cerca se apilan en vez de taparse, alejándose de su paso.
    const stack = paved && pill.y < at(paved.drive.door)[1] ? -(GATE_PILL_H + 4) : GATE_PILL_H + 4;
    while (pills.some((q) => Math.abs(q.x - pill.x) < (q.w + w) / 2 + 4 && Math.abs(q.y - pill.y) < GATE_PILL_H + 3)) pill.y += stack;
    pills.push(pill);
    const left = Math.round(pill.x - w / 2);
    const top = Math.round(pill.y - GATE_PILL_H / 2);
    ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
    ctx.fillRect(left + 1.5, top + 1.5, w, GATE_PILL_H);
    ctx.fillStyle = COLORS.papel;
    ctx.fillRect(left, top, w, GATE_PILL_H);
    ctx.fillStyle = COLORS.proyecto;
    ctx.fillRect(left, top, nameW, GATE_PILL_H);
    ctx.strokeStyle = COLORS.proyecto;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(left + 0.75, top + 0.75, w - 1.5, GATE_PILL_H - 1.5);
    ctx.fillStyle = COLORS.papel;
    ctx.fillText(name, left + 7, top + GATE_PILL_H / 2 + 0.5);
    if (rate) {
      ctx.fillStyle = COLORS.tinta;
      ctx.fillText(rate, left + nameW + 7, top + GATE_PILL_H / 2 + 0.5);
    }
    boxes.push({ x: pill.x, y: pill.y, r: w / 2 });
  }
  ctx.lineCap = "butt";
}

/** Portón del proyecto: la ficha en la vereda por donde entran y salen sus autos en la simulación. */
function drawProjectGate(ctx: CanvasRenderingContext2D, view: View, data: TwinData, boxes: Box[]) {
  const sim = simOf(data);
  const gate = sim.projectGate;
  // Con la entrada y la salida marcadas en el terreno, sus fichas ya dicen por dónde pasan los autos.
  if (!gate || sim.projectGates || zoomOf(view) < 15) return;
  // Con el paso del acceso a la vista, la ficha taparía a los autos que entran y salen por él.
  if (sim.projectDrives.length && vehiclesVisible(view) && PATIO_HALF_M * 2 * pxPerMeter(view) >= PATIO_SHOWS_PX) return;
  const size = 19;
  const h = size / 2;
  const x = view.tx + view.k * gate.u;
  const y = view.ty + view.k * gate.v;
  ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
  ctx.fillRect(x - h + 1.5, y - h + 1.5, size, size);
  ctx.fillStyle = COLORS.proyecto;
  ctx.fillRect(x - h, y - h, size, size);
  ctx.strokeStyle = COLORS.papel;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x - h, y - h, size, size);
  drawIcon(ctx, "car", x, y, size - 5, COLORS.papel, COLORS.proyecto);
  boxes.push({ x, y, r: 11 });
}

/** Horas de las calles donde más tiempo se pierde, sobre las marcas del proyecto para que el acceso no las tape. */
export function drawLostTimeLabels(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  const focos = data.segments.filter((s) => s.lostTime && s.lostTime.rank < LOST_LABELS);
  ctx.font = "700 12px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = COLORS.papel;
  ctx.fillStyle = COLORS.tinta;
  for (const seg of focos) {
    if (!visible(view, seg.center.bbox)) continue;
    // A un cuarto del tramo y a un lado de la línea, lejos del acceso del proyecto, que suele quedar al final.
    const at = pointAt(seg.center, seg.center.length * LOST_LABEL_AT, labelPose);
    const px = view.tx + view.k * at.u;
    const py = view.ty + view.k * at.v;
    const norm = Math.hypot(at.du, at.dv) || 1;
    const x = px - (at.dv / norm) * LOST_LABEL_OFFSET_PX;
    const y = py + (at.du / norm) * LOST_LABEL_OFFSET_PX;
    const text = `${hoursLabel.format(seg.lostTime!.horas)} h`;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
  }
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  layers: LayerVisibility,
  selectedStopId: string | null,
  marks?: MapMarks,
  selectedMeasuredId: string | null = null,
  selectedRoute: string | null = null,
  imiv: ImivMarks | null = null,
  selectedImivId: string | null = null,
) {
  ctx.clearRect(0, 0, view.w, view.h);
  const z = zoomOf(view);
  const boxes: Box[] = [];
  drawnCounts.signals = 0;
  drawnCounts.measured = 0;
  drawnCounts.stops = 0;
  drawnCounts.sources = 0;

  if (layers.routes) drawRoutes(ctx, view, data, selectedRoute);
  else routesInView = [];
  if (layers.zones) drawZones(ctx, view, data, boxes);
  if (layers.metro && data.metro) drawMetro(ctx, view, data.metro);
  drawBoundary(ctx, view, data);
  // Con el proyecto simulado y los autos a la vista, sus accesos llevan su paso pintado bajo los autos.
  const ways = marks?.sitio && vehiclesVisible(view) ? simOf(data).projectDrives : NO_WAYS;
  const card = ways.length ? parkingCard(ctx, view, data, clock.get().t, layers) : null;
  // Ningún rótulo va sobre la ficha del estacionamiento.
  if (card) boxes.push({ x: card.x, y: card.y, r: card.w / 2 });
  if (marks) drawMarks(ctx, view, marks, ways, card);
  if (marks) drawGates(ctx, view, data, marks, boxes, ways, card);
  if (marks?.sitio && layers.vehicles) drawProjectGate(ctx, view, data, boxes);
  if (layers.signals && !vehiclesVisible(view)) drawSignals(ctx, view, data, boxes);
  if (layers.measured) drawMeasured(ctx, view, data, selectedMeasuredId, boxes);
  if (layers.sources) drawSources(ctx, view, data, boxes);
  if (layers.imiv && imiv) drawImiv(ctx, view, imiv, selectedImivId);
  if (layers.sensitive) drawSensitive(ctx, view, data, boxes);

  if (layers.stops && z >= 15) {
    for (const stop of data.stops) {
      const x = view.tx + view.k * stop.u;
      const y = view.ty + view.k * stop.v;
      if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
      const isSelected = stop.id === selectedStopId;
      if (stop.kind !== "bus") {
        ctx.fillStyle = COLORS.papel;
        ctx.strokeStyle = COLORS.tinta;
        ctx.lineWidth = isSelected ? 3 : 2;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = COLORS.tinta;
        ctx.font = `700 11px ${FONT_DISPLAY}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(stop.kind === "brt" ? "T" : "M", x, y + 1);
        boxes.push({ x, y, r: 12 });
        drawnCounts.stops++;
        if (z >= 15.5) {
          ctx.font = `600 12px ${FONT}`;
          ctx.textAlign = "left";
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = COLORS.papel;
          ctx.strokeText(stop.name, x + 14, y + 1);
          ctx.fillText(stop.name, x + 14, y + 1);
          boxes.push({ x: x + 14 + ctx.measureText(stop.name).width / 2, y, r: ctx.measureText(stop.name).width / 2 });
        }
      } else if (z >= 16) {
        drawIconBadge(ctx, "stop", x, y, 18, isSelected);
        boxes.push({ x, y, r: 10 });
        drawnCounts.stops++;
      }
    }
  }

  const minRank = z >= 17 ? 1 : z >= 15.5 ? 2 : z >= 14 ? 3 : 4;
  const candidates = data.segments.filter(
    (seg) =>
      seg.name &&
      (seg.oneway || seg.dir === "fwd") &&
      (CLASS_RANK[seg.cls] ?? 1) >= minRank &&
      visible(view, seg.center.bbox, 0),
  );
  candidates.sort((a, b) => (CLASS_RANK[b.cls] ?? 1) - (CLASS_RANK[a.cls] ?? 1) || b.center.length - a.center.length);
  const placedByName = new Map<string, { x: number; y: number }[]>();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const seg of candidates) {
    const rank = CLASS_RANK[seg.cls] ?? 1;
    ctx.font = `600 ${rank >= 4 ? 12.5 : 11.5}px ${FONT}`;
    const label = seg.name.replace(/^Avenida /, "Av. ");
    const width = ctx.measureText(label).width;
    const { u, v } = seg.center;
    let best = -1;
    let bestLen = 0;
    for (let i = 0; i + 1 < u.length; i++) {
      const len = Math.hypot(u[i + 1] - u[i], v[i + 1] - v[i]) * view.k;
      if (len > bestLen) {
        bestLen = len;
        best = i;
      }
    }
    if (best < 0 || bestLen < width + 24) continue;
    const ax = view.tx + view.k * u[best];
    const ay = view.ty + view.k * v[best];
    const bx = view.tx + view.k * u[best + 1];
    const by = view.ty + view.k * v[best + 1];
    const x = (ax + bx) / 2;
    const y = (ay + by) / 2;
    if (x < 0 || y < 0 || x > view.w || y > view.h) continue;
    const box = { x, y, r: width / 2 + 4 };
    if (collides(boxes, box)) continue;
    const placed = placedByName.get(seg.name) ?? [];
    if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 320)) continue;
    let angle = Math.atan2(by - ay, bx - ax);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle < -Math.PI / 2) angle += Math.PI;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(251, 251, 254, 0.95)";
    ctx.strokeText(label, 0, 1);
    ctx.fillStyle = rank >= 4 ? COLORS.marcaProfunda : COLORS.grafito;
    ctx.fillText(label, 0, 1);
    ctx.restore();
    boxes.push(box);
    placed.push({ x, y });
    placedByName.set(seg.name, placed);
  }
}
