import type { FitMarks } from "../scenarios";
import { COLORS, alpha } from "../scale";
import type { View } from "./render";

const FILL_FITS = alpha(COLORS.ok, 0.34);
const FILL_NOT = alpha(COLORS.mal, 0.16);
const GAP_PX = 2;

export function drawFit(ctx: CanvasRenderingContext2D, view: View, cabe: FitMarks) {
  const w = 2 * cabe.hu * view.k - GAP_PX;
  const h = 2 * cabe.hv * view.k - GAP_PX;
  if (w <= 0 || h <= 0) return;
  for (const fits of [false, true]) {
    ctx.fillStyle = fits ? FILL_FITS : FILL_NOT;
    ctx.beginPath();
    for (const c of cabe.cells) {
      if (c.fits !== fits) continue;
      const x = view.tx + view.k * (c.u - cabe.hu) + GAP_PX / 2;
      const y = view.ty + view.k * (c.v - cabe.hv) + GAP_PX / 2;
      if (x > view.w + 2 * GAP_PX || y > view.h + 2 * GAP_PX || x + w < 0 || y + h < 0) continue;
      ctx.rect(x, y, w, h);
    }
    ctx.fill();
  }
  if (!cabe.hover) return;
  const x = view.tx + view.k * (cabe.hover.u - cabe.hu);
  const y = view.ty + view.k * (cabe.hover.v - cabe.hv);
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, 2 * cabe.hu * view.k - 2, 2 * cabe.hv * view.k - 2);
}
