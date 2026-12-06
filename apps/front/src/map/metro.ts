import type { Line } from "../geo";
import type { Metro } from "../data";
import { drawIcon } from "../iconShapes";
import { COLORS } from "../scale";
import { FONT, screenOf, type View, zoomOf } from "./render";

// El número de la línea no se pone encima de una estación ni de su nombre.
const STATION_CLEAR_PX = 40;
const FONT_DISPLAY = '"Space Grotesk", "Inter", system-ui, sans-serif';

function onScreen(view: View, bbox: Line["bbox"], marginPx = 40): boolean {
  const m = marginPx / view.k;
  const u0 = -view.tx / view.k - m;
  const v0 = -view.ty / view.k - m;
  const u1 = (view.w - view.tx) / view.k + m;
  const v1 = (view.h - view.ty) / view.k + m;
  return bbox[2] >= u0 && bbox[0] <= u1 && bbox[3] >= v0 && bbox[1] <= v1;
}

function trace(ctx: CanvasRenderingContext2D, view: View, line: Line) {
  ctx.moveTo(view.tx + view.k * line.u[0], view.ty + view.k * line.v[0]);
  for (let i = 1; i < line.u.length; i++) ctx.lineTo(view.tx + view.k * line.u[i], view.ty + view.k * line.v[i]);
}

/** Vértice visible más cercano al centro de la pantalla, para el número de la línea. */
function badgeSpot(view: View, parts: Line[], margin: number, avoid: { x: number; y: number }[]) {
  const sc = screenOf(view);
  const cx = (sc.x0 + sc.x1) / 2;
  const cy = (sc.y0 + sc.y1) / 2;
  let best: { x: number; y: number; d: number } | null = null;
  for (const line of parts) {
    for (let i = 0; i < line.u.length; i++) {
      const x = view.tx + view.k * line.u[i];
      const y = view.ty + view.k * line.v[i];
      if (x < sc.x0 + margin || y < sc.y0 + margin || x > sc.x1 - margin || y > sc.y1 - margin) continue;
      if (avoid.some((p) => Math.hypot(p.x - x, p.y - y) < STATION_CLEAR_PX)) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  return best;
}

/** Líneas de Metro con el color y el número oficiales, y sus estaciones. */
export function drawMetro(ctx: CanvasRenderingContext2D, view: View, metro: Metro) {
  const z = zoomOf(view);
  const width = z >= 16 ? 6 : z >= 14.5 ? 5 : 4;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (const line of metro.lines) {
    const parts = line.parts.filter((p) => onScreen(view, p.bbox));
    if (!parts.length) continue;
    ctx.beginPath();
    for (const p of parts) trace(ctx, view, p);
    ctx.strokeStyle = COLORS.papel;
    ctx.lineWidth = width + 3;
    ctx.stroke();
    ctx.strokeStyle = line.color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  const colorOf = new Map(metro.lines.map((l) => [l.id, l.color]));
  // De cerca cada estación lleva el ícono de Metro, con el borde del color de su línea.
  const badge = z >= 14.5;
  const r = badge ? 9 : 4.5;
  const placed: { x: number; y: number }[] = [];
  ctx.font = `600 11px ${FONT}`;
  ctx.textBaseline = "middle";
  for (const s of metro.stations) {
    const x = view.tx + view.k * s.u;
    const y = view.ty + view.k * s.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    placed.push({ x, y });
    const transfer = s.lines.length > 1;
    ctx.beginPath();
    ctx.arc(x, y, transfer ? r + 2 : r, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.papel;
    ctx.fill();
    ctx.lineWidth = badge ? 2.5 : transfer ? 2.5 : 2;
    ctx.strokeStyle = transfer ? COLORS.tinta : (colorOf.get(s.lines[0]) ?? COLORS.tinta);
    ctx.stroke();
    if (badge) drawIcon(ctx, "metro", x, y, 12, COLORS.tinta, COLORS.papel);
    if (z >= 15) {
      ctx.textAlign = "left";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = COLORS.papel;
      ctx.strokeText(s.name, x + r + 6, y);
      ctx.fillStyle = COLORS.tinta;
      ctx.fillText(s.name, x + r + 6, y);
    }
  }

  ctx.font = `700 12px ${FONT_DISPLAY}`;
  ctx.textAlign = "center";
  for (const line of metro.lines) {
    const spot = badgeSpot(view, line.parts, 60, placed);
    if (!spot) continue;
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, 11, 0, Math.PI * 2);
    ctx.fillStyle = line.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.papel;
    ctx.stroke();
    ctx.fillStyle = line.text;
    ctx.fillText(line.number, spot.x, spot.y + 0.5);
  }
  ctx.restore();
}
