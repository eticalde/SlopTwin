import { interpolateLab, scaleLinear } from "d3";
import { type Line, latToV, lonToU, pointAt, type PointOnLine } from "../geo";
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
  stops: boolean;
  buildings: boolean;
}

export const FONT = '"Overpass Variable", "Overpass", system-ui, sans-serif';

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
  .range(["#E2E6EB", "#D9DEE5", "#C5CCD6"])
  .interpolate(interpolateLab)
  .clamp(true);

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

  ctx.fillStyle = COLORS.verde;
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

  if (z >= 15) {
    const minor: Record<string, { color: string; meters: number; minPx: number; dash?: number[] }> = {
      service: { color: "#FFFFFF", meters: 4, minPx: 1 },
      living_street: { color: "#FFFFFF", meters: 5, minPx: 1.2 },
      pedestrian: { color: "#F4F6F8", meters: 6, minPx: 1.2 },
      footway: { color: "#B9C2CC", meters: 0, minPx: 1, dash: [2, 3] },
      cycleway: { color: "#7FA3C4", meters: 0, minPx: 1.4, dash: [5, 3] },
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
    ctx.strokeStyle = pass === "casing" ? "#D3D9E0" : "#FFFFFF";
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
) {
  ctx.clearRect(0, 0, view.w, view.h);
  const z = zoomOf(view);
  const ppm = pxPerMeter(view);
  const high = z >= 15;
  const list = data.segments.filter((seg) => {
    const rank = CLASS_RANK[seg.cls] ?? 1;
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
    ctx.globalAlpha = unchanged ? 0.25 : mode === "diff" ? 0.9 : high ? 0.5 : 0.9;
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
        ctx.strokeStyle = pass === "halo" ? "#FFFFFF" : color;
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
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawTerrain(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks) {
  const pts = marks.terreno.map((p) => [view.tx + view.k * p.u, view.ty + view.k * p.v] as const);
  if (!pts.length) return;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (!marks.terrenoAbierto) {
    ctx.closePath();
    ctx.fillStyle = "rgba(28, 36, 48, 0.12)";
    ctx.fill();
  }
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 2.5;
  if (marks.terrenoAbierto) ctx.setLineDash([6, 4]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!marks.terrenoAbierto) return;
  pts.forEach(([x, y], i) => {
    ctx.beginPath();
    ctx.arc(x, y, i === 0 ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? COLORS.tinta : "#FFFFFF";
    ctx.fill();
    ctx.strokeStyle = COLORS.tinta;
    ctx.lineWidth = 2;
    ctx.stroke();
  });
}

function drawMarks(ctx: CanvasRenderingContext2D, view: View, marks: MapMarks) {
  drawTerrain(ctx, view, marks);
  for (const a of marks.accesos) {
    const x = view.tx + view.k * a.u;
    const y = view.ty + view.k * a.v;
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = COLORS.tinta;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (!marks.sitio || !marks.etiqueta) return;
  const x = view.tx + view.k * marks.sitio.u;
  const y = view.ty + view.k * marks.sitio.v;
  ctx.font = `800 12px ${FONT}`;
  const label = marks.etiqueta;
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = COLORS.tinta;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 34, w, 22, 4);
  ctx.moveTo(x - 6, y - 12);
  ctx.lineTo(x, y - 4);
  ctx.lineTo(x + 6, y - 12);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y - 22);
}

export function drawLabels(
  ctx: CanvasRenderingContext2D,
  view: View,
  data: TwinData,
  layers: LayerVisibility,
  selectedStopId: string | null,
  marks?: MapMarks,
) {
  ctx.clearRect(0, 0, view.w, view.h);
  const z = zoomOf(view);
  const boxes: Box[] = [];

  drawBoundary(ctx, view, data);
  if (marks) drawMarks(ctx, view, marks);

  if (layers.stops && z >= 15) {
    for (const stop of data.stops) {
      const x = view.tx + view.k * stop.u;
      const y = view.ty + view.k * stop.v;
      if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
      const isSelected = stop.id === selectedStopId;
      if (stop.kind !== "bus") {
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = COLORS.tinta;
        ctx.lineWidth = isSelected ? 3 : 2;
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = COLORS.tinta;
        ctx.font = `800 11px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(stop.kind === "brt" ? "T" : "M", x, y + 1);
        boxes.push({ x, y, r: 12 });
        if (z >= 15.5) {
          ctx.font = `700 12px ${FONT}`;
          ctx.textAlign = "left";
          ctx.lineWidth = 3.5;
          ctx.strokeStyle = "#FFFFFF";
          ctx.strokeText(stop.name, x + 14, y + 1);
          ctx.fillText(stop.name, x + 14, y + 1);
          boxes.push({ x: x + 14 + ctx.measureText(stop.name).width / 2, y, r: ctx.measureText(stop.name).width / 2 });
        }
      } else if (z >= 16) {
        const size = isSelected ? 9 : 6;
        ctx.fillStyle = COLORS.tinta;
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(x - size / 2, y - size / 2, size, size, 1.5);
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
    ctx.font = `${rank >= 4 ? 700 : 600} ${rank >= 4 ? 12.5 : 11.5}px ${FONT}`;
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
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.strokeText(label, 0, 1);
    ctx.fillStyle = rank >= 4 ? COLORS.tinta : COLORS.grafito;
    ctx.fillText(label, 0, 1);
    ctx.restore();
    boxes.push(box);
    placed.push({ x, y });
    placedByName.set(seg.name, placed);
  }
}
