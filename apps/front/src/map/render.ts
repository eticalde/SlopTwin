import { interpolateLab, scaleLinear } from "d3";
import { type Line, latToV, lonToU, pointAt, type PointOnLine, uToLon, vToLat } from "../geo";
import type { Segment, TwinData } from "../data";
import { forEachVehicle } from "../sim/stream";
import type { MapMarks } from "../scenarios";
import { CLASS_RANK, COLORS, diffColor, ratioColor } from "../scale";

export interface View {
  tx: number;
  ty: number;
  k: number;
  w: number;
  h: number;
  mpu: number;
}

export interface LayerVisibility {
  speed: boolean;
  vehicles: boolean;
  buses: boolean;
  routes: boolean;
  stops: boolean;
  buildings: boolean;
  measured: boolean;
  onlyMeasured: boolean;
}

export const FONT = '"Inter", system-ui, sans-serif';
const FONT_DISPLAY = '"Space Grotesk", "Inter", system-ui, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, monospace';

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

function tracePath(ctx: CanvasRenderingContext2D, view: View, line: Line, close = false) {
  const { u, v } = line;
  ctx.moveTo(view.tx + view.k * u[0], view.ty + view.k * v[0]);
  for (let i = 1; i < u.length; i++) ctx.lineTo(view.tx + view.k * u[i], view.ty + view.k * v[i]);
  if (close) ctx.closePath();
}

const buildingShade = scaleLinear<string>()
  .domain([0, 4, 16])
  .range(["#E7EAF3", "#DCE2F3", "#C8D1EF"])
  .interpolate(interpolateLab)
  .clamp(true);

const patterns = new Map<string, CanvasPattern | null>();

function pattern(ctx: CanvasRenderingContext2D, key: "parque" | "trama"): CanvasPattern | null {
  if (patterns.has(key)) return patterns.get(key)!;
  const tile = document.createElement("canvas");
  tile.width = tile.height = key === "parque" ? 7 : 8;
  const t = tile.getContext("2d")!;
  if (key === "parque") {
    t.fillStyle = "#E6EBDF";
    t.fillRect(0, 0, 7, 7);
    t.fillStyle = "rgba(30, 122, 78, 0.55)";
    t.beginPath();
    t.arc(2, 2, 0.9, 0, Math.PI * 2);
    t.arc(5.5, 5.5, 0.9, 0, Math.PI * 2);
    t.fill();
  } else {
    t.strokeStyle = "rgba(185, 69, 14, 0.5)";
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

const GRID_STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1];

function gridStep(view: View): number {
  const pxPerDeg = view.k / 360;
  return GRID_STEPS.find((s) => s * pxPerDeg >= 140) ?? 0.1;
}

function formatDeg(value: number, step: number, pos: string, neg: string): string {
  const digits = step < 0.01 ? 3 : 2;
  return `${Math.abs(value).toFixed(digits).replace(".", ",")}° ${value < 0 ? neg : pos}`;
}

function drawGrid(ctx: CanvasRenderingContext2D, view: View) {
  const step = gridStep(view);
  const lon0 = uToLon(-view.tx / view.k);
  const lon1 = uToLon((view.w - view.tx) / view.k);
  const lat0 = vToLat((view.h - view.ty) / view.k);
  const lat1 = vToLat(-view.ty / view.k);
  ctx.strokeStyle = COLORS.grilla;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let lon = Math.ceil(lon0 / step) * step; lon <= lon1; lon += step) {
    const x = Math.round(view.tx + view.k * lonToU(lon)) + 0.5;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, view.h);
  }
  for (let lat = Math.ceil(lat0 / step) * step; lat <= lat1; lat += step) {
    const y = Math.round(view.ty + view.k * latToV(lat)) + 0.5;
    ctx.moveTo(0, y);
    ctx.lineTo(view.w, y);
  }
  ctx.stroke();
}

function drawGridLabels(ctx: CanvasRenderingContext2D, view: View) {
  const step = gridStep(view);
  const lon0 = uToLon(-view.tx / view.k);
  const lon1 = uToLon((view.w - view.tx) / view.k);
  const lat0 = vToLat((view.h - view.ty) / view.k);
  const lat1 = vToLat(-view.ty / view.k);
  const insetX = view.w > 900 ? 330 : 8;
  ctx.font = `400 10px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.azul;
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  for (let lon = Math.ceil(lon0 / step) * step; lon <= lon1; lon += step) {
    const x = Math.round(view.tx + view.k * lonToU(lon));
    if (x < insetX) continue;
    ctx.fillText(formatDeg(lon, step, "E", "O"), x + 4, 4);
  }
  ctx.textBaseline = "bottom";
  for (let lat = Math.ceil(lat0 / step) * step; lat <= lat1; lat += step) {
    const y = Math.round(view.ty + view.k * latToV(lat));
    if (y < 24) continue;
    ctx.fillText(formatDeg(lat, step, "N", "S"), insetX, y - 3);
  }
}

const ROAD_MIN_PX: Record<number, number> = { 6: 6, 5: 5, 4: 4, 3: 3.2, 2: 2.4, 1: 1.4 };

function roadWidthPx(seg: Segment, view: View): number {
  const rank = CLASS_RANK[seg.cls] ?? 1;
  const roadMeters = seg.oneway ? seg.bandWidth + 1 : seg.bandWidth * 2 + 1.6;
  return Math.max(ROAD_MIN_PX[rank], roadMeters * pxPerMeter(view));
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

  ctx.fillStyle = pattern(ctx, "parque") ?? "#E6EBDF";
  ctx.beginPath();
  for (const g of data.base.green) if (visible(view, g.bbox)) tracePath(ctx, view, g, true);
  ctx.fill();

  ctx.fillStyle = COLORS.agua;
  ctx.beginPath();
  for (const g of data.base.water) if (visible(view, g.bbox)) tracePath(ctx, view, g, true);
  ctx.fill();
  ctx.strokeStyle = COLORS.agua;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(2, 10 * ppm);
  ctx.beginPath();
  for (const g of data.base.waterways) if (visible(view, g.bbox)) tracePath(ctx, view, g);
  ctx.stroke();

  drawGrid(ctx, view);

  if (z >= 15) {
    const minor: Record<string, { color: string; meters: number; minPx: number; dash?: number[] }> = {
      service: { color: COLORS.papel, meters: 4, minPx: 1 },
      living_street: { color: COLORS.papel, meters: 5, minPx: 1.2 },
      pedestrian: { color: "#EFEBE1", meters: 6, minPx: 1.2 },
      footway: { color: "#9AA9DE", meters: 0, minPx: 1, dash: [2, 3] },
      cycleway: { color: COLORS.verdeBici, meters: 0, minPx: 1.4, dash: [5, 3] },
    };
    for (const [kind, style] of Object.entries(minor)) {
      if (style.dash && z < 16) continue;
      ctx.strokeStyle = style.color;
      ctx.lineWidth = Math.max(style.minPx, style.meters * ppm);
      ctx.setLineDash(style.dash ?? []);
      ctx.beginPath();
      for (const p of data.base.paths) {
        if (p.kind === kind && visible(view, p.line.bbox)) tracePath(ctx, view, p.line);
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  const roads = data.segments.filter((seg) => (seg.oneway || seg.dir === "fwd") && visible(view, seg.center.bbox));
  roads.sort((a, b) => (CLASS_RANK[a.cls] ?? 1) - (CLASS_RANK[b.cls] ?? 1));
  for (const pass of ["casing", "fill"] as const) {
    ctx.strokeStyle = pass === "casing" ? COLORS.bordeCalle : COLORS.papel;
    for (const seg of roads) {
      ctx.lineWidth = roadWidthPx(seg, view) + (pass === "casing" ? 1.5 : 0);
      ctx.beginPath();
      tracePath(ctx, view, seg.center);
      ctx.stroke();
    }
  }

  if (layers.buildings && z >= 14) {
    const byShade = new Map<string, Line[]>();
    data.base.buildings.forEach((b, i) => {
      if (!visible(view, b.bbox, 0)) return;
      const shade = buildingShade(data.base.levels[i]);
      const list = byShade.get(shade);
      if (list) list.push(b);
      else byShade.set(shade, [b]);
    });
    ctx.lineWidth = 0.75;
    ctx.strokeStyle = COLORS.edificioBorde;
    for (const [shade, list] of byShade) {
      ctx.fillStyle = shade;
      ctx.beginPath();
      for (const b of list) tracePath(ctx, view, b, true);
      ctx.fill();
      if (z >= 16) ctx.stroke();
    }
  }
}

const SPEED_LOW_ZOOM_PX: Record<number, number> = { 6: 5, 5: 4.5, 4: 4, 3: 3.2, 2: 2.4, 1: 1.4 };

export type StreetMode = "speed" | "diff";

function streetColor(seg: TwinData["segments"][number], bin: number, mode: StreetMode): string {
  if (mode === "diff") return diffColor(seg.speed[bin] - seg.baseSpeed[bin]);
  return ratioColor(seg.speed[bin] / seg.vf);
}

export function drawStreets(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  bin: number,
  selectedId: string | null,
  mode: StreetMode = "speed",
  onlyMeasured = false,
) {
  ctx.clearRect(0, 0, view.w, view.h);
  const z = zoomOf(view);
  const ppm = pxPerMeter(view);
  const high = z >= 15;
  // Donde hay conteos, las calles estimadas se dibujan más tenues que las medidas.
  const hasMeasured = !data.meta.synthetic_traffic;
  const list = data.segments.filter((seg) => {
    const rank = CLASS_RANK[seg.cls] ?? 1;
    if (onlyMeasured && hasMeasured && !seg.measured) return false;
    if (rank === 1 && z < 14) return false;
    return visible(view, seg.center.bbox);
  });
  list.sort((a, b) => (CLASS_RANK[a.cls] ?? 1) - (CLASS_RANK[b.cls] ?? 1));
  ctx.lineCap = "butt";
  ctx.lineJoin = "round";

  const selected = list.find((seg) => seg.id === selectedId);
  for (const seg of list) {
    const rank = CLASS_RANK[seg.cls] ?? 1;
    const line = high ? seg.band : seg.center;
    const width = high ? Math.max(2, seg.bandWidth * ppm * 0.92) : SPEED_LOW_ZOOM_PX[rank];
    const unchanged = mode === "diff" && Math.abs(seg.speed[bin] - seg.baseSpeed[bin]) < 0.5;
    const alpha = unchanged ? 0.25 : mode === "diff" ? 0.9 : high ? 0.55 : rank === 1 ? 0.7 : 0.9;
    ctx.globalAlpha = hasMeasured && !seg.measured && mode === "speed" ? alpha * 0.5 : alpha;
    ctx.strokeStyle = streetColor(seg, bin, mode);
    ctx.lineWidth = width;
    ctx.beginPath();
    tracePath(ctx, view, line);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (selected) {
    const line = high ? selected.band : selected.center;
    const width = high ? Math.max(2, selected.bandWidth * ppm * 0.92) : SPEED_LOW_ZOOM_PX[CLASS_RANK[selected.cls] ?? 1];
    ctx.strokeStyle = COLORS.tinta;
    ctx.lineWidth = width + 5;
    ctx.beginPath();
    tracePath(ctx, view, line);
    ctx.stroke();
    ctx.strokeStyle = streetColor(selected, bin, mode);
    ctx.lineWidth = width + 1;
    ctx.beginPath();
    tracePath(ctx, view, line);
    ctx.stroke();
  }
}

const scratch: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

export function vehiclesVisible(view: View): boolean {
  return pxPerMeter(view) >= VEHICLE_MIN_ZOOM_PX_PER_M;
}

export function drawVehicles(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  t: number,
  layers: LayerVisibility,
) {
  ctx.clearRect(0, 0, view.w, view.h);
  if (!vehiclesVisible(view)) return;
  const ppm = pxPerMeter(view);
  ctx.lineCap = "round";

  if (layers.vehicles) {
    const half = 1.4 * ppm;
    ctx.strokeStyle = COLORS.tinta;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = Math.max(1.6, 1.8 * ppm);
    ctx.beginPath();
    for (const seg of data.segments) {
      if (!visible(view, seg.center.bbox)) continue;
      forEachVehicle(seg.stream, seg.center.length, seg.lanes, seg.phase, t, (lane, along) => {
        pointAt(seg.laneLines[lane], along, scratch);
        const x = view.tx + view.k * scratch.u;
        const y = view.ty + view.k * scratch.v;
        ctx.moveTo(x - scratch.du * half, y - scratch.dv * half);
        ctx.lineTo(x + scratch.du * half, y + scratch.dv * half);
      });
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  if (layers.buses) {
    const half = 4.8 * ppm;
    const width = Math.max(2.4, 2.5 * ppm);
    const byColor = new Map<string, number[]>();
    for (const route of data.buses) {
      if (!visible(view, route.line.bbox)) continue;
      const pts = byColor.get(route.color) ?? [];
      forEachVehicle(route.stream, route.line.length, 1, route.phase, t, (_lane, along) => {
        pointAt(route.line, along, scratch);
        const x = view.tx + view.k * scratch.u;
        const y = view.ty + view.k * scratch.v;
        pts.push(x - scratch.du * half, y - scratch.dv * half, x + scratch.du * half, y + scratch.dv * half);
      });
      byColor.set(route.color, pts);
    }
    for (const pass of ["halo", "body"] as const) {
      for (const [color, pts] of byColor) {
        ctx.strokeStyle = pass === "halo" ? COLORS.papel : color;
        ctx.lineWidth = pass === "halo" ? width + 2.5 : width;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i += 4) {
          ctx.moveTo(pts[i], pts[i + 1]);
          ctx.lineTo(pts[i + 2], pts[i + 3]);
        }
        ctx.stroke();
      }
    }
  }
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
  ctx.strokeStyle = "rgba(251, 250, 246, 0.85)";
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

function drawTerrain(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks) {
  const pts = marks.terreno.map((p) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const);
  if (!pts.length) return;
  const ink = marks.verde ? COLORS.verde : COLORS.naranja;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (!marks.terrenoAbierto) {
    ctx.closePath();
    ctx.fillStyle = marks.verde ? "rgba(30, 122, 78, 0.12)" : "rgba(185, 69, 14, 0.08)";
    ctx.fill();
    ctx.fillStyle = pattern(ctx, marks.verde ? "parque" : "trama") ?? "rgba(185, 69, 14, 0.12)";
    ctx.fill();
  }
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
function drawRoutes(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  const z = zoomOf(view);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = z >= 16 ? 2.5 : z >= 14.5 ? 2 : 1.4;
  for (const route of data.buses) {
    if (!visible(view, route.line.bbox)) continue;
    ctx.strokeStyle = route.color;
    ctx.beginPath();
    tracePath(ctx, view, route.line);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Cruces con conteo IMIV: un rombo de tinta, como un punto de control en un plano. */
function drawMeasured(ctx: CanvasRenderingContext2D, view: View, data: TwinData, selectedId: string | null, boxes: Box[]) {
  for (const p of data.measured) {
    const x = view.tx + view.k * p.u;
    const y = view.ty + view.k * p.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    const r = p.id === selectedId ? 8 : 6;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fillStyle = COLORS.tinta;
    ctx.strokeStyle = COLORS.papel;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    if (p.id === selectedId) {
      ctx.strokeStyle = COLORS.tinta;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    boxes.push({ x, y, r: r + 4 });
  }
}

function drawStamp(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, ink: string = COLORS.naranja) {
  const text = label.toUpperCase();
  ctx.save();
  ctx.translate(x, y - 30);
  ctx.rotate(-0.07);
  ctx.font = `700 13px ${FONT_DISPLAY}`;
  const spacing = 1.5;
  const w = ctx.measureText(text).width + spacing * text.length + 20;
  const h = 26;
  ctx.fillStyle = "rgba(251, 250, 246, 0.88)";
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
  ctx.moveTo(x, y - 17);
  ctx.lineTo(x, y - 4);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawMarks(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks) {
  drawReach(ctx, view, marks);
  drawTerrain(ctx, view, marks);
  for (const a of marks.accesos) {
    const x = view.tx + view.k * a.u;
    const y = view.ty + view.k * a.v;
    ctx.fillStyle = COLORS.papel;
    ctx.strokeStyle = COLORS.naranja;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = COLORS.naranja;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (!marks.sitio || !marks.etiqueta) return;
  drawStamp(ctx, view.tx + view.k * marks.sitio.u, view.ty + view.k * marks.sitio.v, marks.etiqueta, marks.verde ? COLORS.verde : COLORS.naranja);
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  layers: LayerVisibility,
  selectedStopId: string | null,
  marks?: MapMarks,
  selectedMeasuredId: string | null = null,
) {
  ctx.clearRect(0, 0, view.w, view.h);
  const z = zoomOf(view);
  const boxes: Box[] = [];

  if (layers.routes) drawRoutes(ctx, view, data);
  drawGridLabels(ctx, view);
  drawBoundary(ctx, view, data);
  if (marks) drawMarks(ctx, view, marks);
  if (layers.measured) drawMeasured(ctx, view, data, selectedMeasuredId, boxes);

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
        const size = isSelected ? 9 : 6;
        ctx.fillStyle = COLORS.tinta;
        ctx.strokeStyle = COLORS.papel;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.rect(x - size / 2, y - size / 2, size, size);
        ctx.fill();
        ctx.stroke();
        if (isSelected) {
          ctx.strokeStyle = COLORS.tinta;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 10, 0, Math.PI * 2);
          ctx.stroke();
        }
        boxes.push({ x, y, r: 6 });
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
    ctx.strokeStyle = "rgba(251, 250, 246, 0.95)";
    ctx.strokeText(label, 0, 1);
    ctx.fillStyle = rank >= 4 ? COLORS.azulProfundo : COLORS.grafito;
    ctx.fillText(label, 0, 1);
    ctx.restore();
    boxes.push(box);
    placed.push({ x, y });
    placedByName.set(seg.name, placed);
  }
}
