import type { Line } from "../geo";
import { latToV, lonToU } from "../geo";
import type { Context, TwinData } from "../data";
import { COLORS } from "../scale";
import { FONT, pxPerMeter, screenOf, type View, zoomOf } from "./render";

// Ancho en metros y mínimo en píxeles por jerarquía (0 autopista … 4 local).
const ROAD = [
  { meters: 22, minPx: 2.6 },
  { meters: 16, minPx: 1.8 },
  { meters: 12, minPx: 1.3 },
  { meters: 9, minPx: 0.9 },
  { meters: 7, minPx: 0.6 },
];

const CASING = "#D0D1DC";
const FILL = "#FBFBFD";
const GREEN = "#E2EBDF";
const WATER = "#D6DCEC";
const HATCH = "rgba(21, 24, 51, 0.07)";

let hatch: CanvasPattern | null | undefined;

function hatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (hatch !== undefined) return hatch;
  const tile = document.createElement("canvas");
  tile.width = tile.height = 10;
  const t = tile.getContext("2d");
  if (!t) return (hatch = null);
  t.strokeStyle = HATCH;
  t.lineWidth = 1;
  t.beginPath();
  t.moveTo(0, 10);
  t.lineTo(10, 0);
  t.moveTo(-5, 5);
  t.lineTo(5, -5);
  t.moveTo(5, 15);
  t.lineTo(15, 5);
  t.stroke();
  return (hatch = ctx.createPattern(tile, "repeat"));
}

// Vías de contexto agrupadas por jerarquía, una vez por área.
const roadsByRank = new WeakMap<Context, Line[][]>();

function bucketsOf(context: Context): Line[][] {
  let buckets = roadsByRank.get(context);
  if (buckets) return buckets;
  buckets = [];
  for (const road of context.roads) (buckets[road.rank] ??= []).push(road.line);
  roadsByRank.set(context, buckets);
  return buckets;
}

// Límites de la pantalla en unidades del mapa, [u0, v0, u1, v1], para probar muchas figuras contra la misma vista.
const screenBounds = new Float64Array(4);

/** Guarda los límites de la pantalla de la vista, para usarlos con `onScreen`. */
function setScreenBounds(view: View) {
  screenBounds[0] = -view.tx / view.k;
  screenBounds[1] = -view.ty / view.k;
  screenBounds[2] = (view.w - view.tx) / view.k;
  screenBounds[3] = (view.h - view.ty) / view.k;
}

/** Si una caja toca la pantalla guardada con `setScreenBounds`. */
function onScreen(bbox: Line["bbox"]): boolean {
  return bbox[2] >= screenBounds[0] && bbox[0] <= screenBounds[2] && bbox[3] >= screenBounds[1] && bbox[1] <= screenBounds[3];
}

function trace(ctx: CanvasRenderingContext2D, view: View, line: Line, close = false) {
  const { u, v } = line;
  const x0 = view.tx + view.k * u[0];
  const y0 = view.ty + view.k * v[0];
  ctx.moveTo(x0, y0);
  for (let i = 1; i < u.length; i++) ctx.lineTo(view.tx + view.k * u[i], view.ty + view.k * v[i]);
  // Se cierra volviendo al primer punto: con muchas figuras en un path, closePath de Chrome tarda en proporción al path entero.
  if (close) ctx.lineTo(x0, y0);
}

function simRect(view: View, data: TwinData) {
  const [w, s, e, n] = data.meta.bbox;
  const x0 = view.tx + view.k * lonToU(w);
  const y0 = view.ty + view.k * latToV(n);
  const x1 = view.tx + view.k * lonToU(e);
  const y1 = view.ty + view.k * latToV(s);
  return { x0, y0, x1, y1 };
}

/** Recorta lo que viene después al área simulada; el llamador hace `restore`. */
export function clipToSim(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  const { x0, y0, x1, y1 } = simRect(view, data);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip();
}

/** Ciudad alrededor del área simulada: misma tinta, más tenue y achurada. */
export function drawContext(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  setScreenBounds(view);
  const context = data.context;
  const { x0, y0, x1, y1 } = simRect(view, data);
  const z = zoomOf(view);
  const ppm = pxPerMeter(view);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, view.w, view.h);
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.clip("evenodd");
  // Tapa la grilla y la geometría base que asoman fuera del marco.
  ctx.fillStyle = COLORS.planoOut;
  ctx.fillRect(0, 0, view.w, view.h);

  if (context) {
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    for (const g of context.green) if (onScreen(g.bbox)) trace(ctx, view, g, true);
    ctx.fill();

    ctx.fillStyle = WATER;
    ctx.beginPath();
    for (const g of context.water) if (onScreen(g.bbox)) trace(ctx, view, g, true);
    ctx.fill();
    ctx.strokeStyle = WATER;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(1.5, 12 * ppm);
    ctx.beginPath();
    for (const g of context.waterways) if (onScreen(g.bbox)) trace(ctx, view, g);
    ctx.stroke();

    const maxRank = z >= 14.5 ? 4 : z >= 13.5 ? 3 : 2;
    const buckets = bucketsOf(context);
    for (const pass of ["casing", "fill"] as const) {
      for (let rank = maxRank; rank >= 0; rank--) {
        const style = ROAD[rank];
        const width = Math.max(style.minPx, style.meters * ppm);
        ctx.strokeStyle = pass === "casing" ? CASING : FILL;
        ctx.lineWidth = pass === "casing" ? width + 1.5 : width;
        ctx.beginPath();
        for (const line of buckets[rank] ?? []) if (onScreen(line.bbox)) trace(ctx, view, line);
        ctx.stroke();
      }
    }

    ctx.strokeStyle = COLORS.grafito;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (const r of context.rail) if (onScreen(r.bbox)) trace(ctx, view, r);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = hatchPattern(ctx) ?? "transparent";
  ctx.fillRect(0, 0, view.w, view.h);
  ctx.restore();

  drawAreaOutline(ctx, x0, y0, x1, y1);
}

const CORNER_PX = 26;

/** Contorno de la zona elegida: marco de tinta con sombra dura y escuadras azules en las esquinas. */
function drawAreaOutline(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.lineJoin = "miter";
  ctx.strokeStyle = "rgba(21, 24, 51, 0.14)";
  ctx.lineWidth = 3;
  ctx.strokeRect(x0 + 4, y0 + 4, x1 - x0, y1 - y0);
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);

  const arm = Math.min(CORNER_PX, (x1 - x0) / 4, (y1 - y0) / 4);
  const gap = 5;
  ctx.strokeStyle = COLORS.marca;
  ctx.lineWidth = 4;
  ctx.lineCap = "butt";
  ctx.beginPath();
  for (const [cx, sx] of [[x0 - gap, 1], [x1 + gap, -1]] as const) {
    for (const [cy, sy] of [[y0 - gap, 1], [y1 + gap, -1]] as const) {
      ctx.moveTo(cx + sx * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + sy * arm);
    }
  }
  ctx.stroke();
}

/** Nombres de las vías principales fuera del área, y el rótulo del límite. */
export function drawContextLabels(ctx: CanvasRenderingContext2D, view: View, data: TwinData) {
  setScreenBounds(view);
  const { x0, y0, x1, y1 } = simRect(view, data);
  const context = data.context;
  const z = zoomOf(view);

  if (context && z >= 14) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, view.w, view.h);
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.clip("evenodd");
    ctx.font = `500 11px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const placed: { x: number; y: number }[] = [];
    const seen = new Set<string>();
    for (const road of context.roads) {
      if (!road.name || road.rank > (z >= 15 ? 2 : 1) || seen.has(road.name)) continue;
      const line = road.line;
      const lengthPx = line.length * view.k;
      if (lengthPx < 160 || !onScreen(line.bbox)) continue;
      const i = Math.floor(line.u.length / 2);
      const j = Math.min(i + 1, line.u.length - 1);
      const x = view.tx + view.k * line.u[i];
      const y = view.ty + view.k * line.v[i];
      if (x < 20 || y < 20 || x > view.w - 20 || y > view.h - 20) continue;
      if (x > x0 && x < x1 && y > y0 && y < y1) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.y - y) < 140)) continue;
      let angle = Math.atan2(line.v[j] - line.v[i], line.u[j] - line.u[i]);
      if (angle > Math.PI / 2) angle -= Math.PI;
      if (angle < -Math.PI / 2) angle += Math.PI;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLORS.planoOut;
      ctx.strokeText(road.name, 0, 0);
      ctx.fillStyle = COLORS.grafito;
      ctx.fillText(road.name, 0, 0);
      ctx.restore();
      placed.push({ x, y });
      seen.add(road.name);
    }
    ctx.restore();
  }

  const name = data.meta.area.toUpperCase();
  const label = "Fuera de este marco no se simula el tránsito";
  ctx.font = `700 11px ${FONT}`;
  const nameW = ctx.measureText(name).width + 12;
  ctx.font = `600 11px ${FONT}`;
  const tw = ctx.measureText(label).width + nameW;
  const pad = 6;
  const bw = tw + 2 * pad;
  const sc = screenOf(view);
  const clampX = (x: number) => Math.max(sc.x0 + 8, Math.min(x, sc.x1 - bw - 8));
  // Rótulo por fuera del borde: arriba a la izquierda, arriba a la derecha o abajo, donde no lo tape un panel.
  const spots = [
    { bx: clampX(x0 + 12), by: y0 - 20 },
    { bx: clampX(x1 - bw - 12), by: y0 - 20 },
    { bx: clampX(x0 + 12), by: y1 + 2 },
  ];
  const panels = panelRects(ctx.canvas, sc.x0, sc.y0);
  const fits = ({ bx, by }: { bx: number; by: number }) =>
    by > sc.y0 + 4 &&
    by < sc.y1 - 24 &&
    !panels.some((r) => bx < r.right && bx + bw > r.left && by < r.bottom && by + 18 > r.top);
  const spot = spots.find(fits);
  if (spot && x1 > sc.x0 && x0 < sc.x1) {
    const { bx, by } = spot;
    ctx.fillStyle = COLORS.papel;
    ctx.fillRect(bx, by, tw + 2 * pad, 18);
    ctx.strokeStyle = COLORS.tinta;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, tw + 2 * pad - 1, 17);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    // Nombre de la zona en una pestaña azul, pegada al rótulo.
    ctx.fillStyle = COLORS.marca;
    ctx.fillRect(bx, by, nameW, 18);
    ctx.font = `700 11px ${FONT}`;
    ctx.fillStyle = COLORS.papel;
    ctx.fillText(name, bx + pad, by + 9.5);
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = COLORS.tinta;
    ctx.fillText(label, bx + nameW + pad, by + 9.5);
  }
}

/** Paneles flotantes sobre el mapa, en coordenadas del canvas. */
function panelRects(canvas: HTMLCanvasElement, dx: number, dy: number) {
  // El contenedor no se transforma durante los gestos, el canvas sí.
  const box = (canvas.parentElement ?? canvas).getBoundingClientRect();
  const origin = { left: box.left - dx, top: box.top - dy };
  const nodes = document.querySelectorAll(".overlay > *, .layer-bar, .map-controls");
  const rects = Array.from(nodes, (node) => {
    const r = node.getBoundingClientRect();
    return { left: r.left - origin.left, right: r.right - origin.left, top: r.top - origin.top, bottom: r.bottom - origin.top };
  });
  return rects;
}
