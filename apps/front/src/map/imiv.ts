import type { ImivStudy, Resolucion } from "../imiv";
import { drawIcon } from "../iconShapes";
import type { MapPoint } from "../scenarios";
import { COLORS } from "../scale";
import type { View } from "./render";

export interface ImivMarks {
  pins: ImivStudy[];
  /** Centro y radio de búsqueda en unidades del mapa; null sin terreno o si se busca solo dentro del terreno. */
  search: { center: MapPoint; radius: number } | null;
  /** Cruces con conteo del estudio abierto. */
  junctions: MapPoint[];
  /** Medidas comprometidas del estudio abierto que tienen punto. */
  measures: MapPoint[];
}

const PIN_PX = 9;
const PIN_SELECTED_PX = 13;
const PICK_PX = 9;
const JUNCTION_RADIUS_PX = 10;
const MEASURE_HALF_PX = 6;

const RESOLUCION_TO_COLOR: Record<Resolucion, string> = {
  aprobado: COLORS.marca,
  rechazado: COLORS.lento,
  desistido: COLORS.gris,
};

function drawSearch(ctx: CanvasRenderingContext2D, view: View, search: NonNullable<ImivMarks["search"]>) {
  ctx.beginPath();
  ctx.arc(view.tx + view.k * search.center.u, view.ty + view.k * search.center.v, search.radius * view.k, 0, Math.PI * 2);
  ctx.strokeStyle = COLORS.marca;
  ctx.lineWidth = 1.75;
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawJunction(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.beginPath();
  ctx.arc(x, y, JUNCTION_RADIUS_PX, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.papel;
  ctx.fill();
  ctx.strokeStyle = COLORS.marca;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  drawIcon(ctx, "count", x, y, 13, COLORS.marca, COLORS.papel);
}

function drawMeasure(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - MEASURE_HALF_PX);
  ctx.lineTo(x + MEASURE_HALF_PX, y);
  ctx.lineTo(x, y + MEASURE_HALF_PX);
  ctx.lineTo(x - MEASURE_HALF_PX, y);
  ctx.closePath();
  ctx.fillStyle = COLORS.marca;
  ctx.fill();
  ctx.strokeStyle = COLORS.papel;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, study: ImivStudy, selected: boolean) {
  const size = selected ? PIN_SELECTED_PX : PIN_PX;
  const h = size / 2;
  const fill = study.resolucion ? RESOLUCION_TO_COLOR[study.resolucion] : COLORS.papel;
  ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
  ctx.fillRect(x - h + 1.5, y - h + 1.5, size, size);
  ctx.fillStyle = fill;
  ctx.fillRect(x - h, y - h, size, size);
  ctx.lineWidth = selected ? 2 : 1.25;
  ctx.strokeStyle = study.resolucion && !selected ? COLORS.papel : COLORS.tinta;
  ctx.strokeRect(x - h + 0.5, y - h + 0.5, size - 1, size - 1);
}

/** Radio de búsqueda, cruces y medidas del estudio abierto y un cuadrado por estudio, coloreado según su dictamen. */
export function drawImiv(ctx: CanvasRenderingContext2D, view: View, marks: ImivMarks, selectedId: string | null) {
  if (marks.search) drawSearch(ctx, view, marks.search);
  for (const j of marks.junctions) drawJunction(ctx, view.tx + view.k * j.u, view.ty + view.k * j.v);
  let selected: ImivStudy | undefined;
  for (const study of marks.pins) {
    const x = view.tx + view.k * study.u;
    const y = view.ty + view.k * study.v;
    if (x < -20 || y < -20 || x > view.w + 20 || y > view.h + 20) continue;
    if (study.id === selectedId) selected = study;
    else drawPin(ctx, x, y, study, false);
  }
  if (selected) drawPin(ctx, view.tx + view.k * selected.u, view.ty + view.k * selected.v, selected, true);
  // Las medidas van sobre los pines: una puede estar en el mismo predio del estudio abierto.
  for (const m of marks.measures) drawMeasure(ctx, view.tx + view.k * m.u, view.ty + view.k * m.v);
}

/** Estudio bajo el cursor; entre pines superpuestos gana el último dibujado, que es la versión más reciente. */
export function pickImiv(marks: ImivMarks, view: View, x: number, y: number): string | null {
  let best: string | null = null;
  let bestD = PICK_PX;
  for (const study of marks.pins) {
    const d = Math.hypot(view.tx + view.k * study.u - x, view.ty + view.k * study.v - y);
    if (d <= bestD) {
      bestD = d;
      best = study.id;
    }
  }
  return best;
}
