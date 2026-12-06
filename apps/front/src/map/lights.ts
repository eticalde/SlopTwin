import { LANE_M } from "../data";
import { pointAt, type PointOnLine } from "../geo";
import { type MicroNet, signalState } from "../sim/network";
import { COLORS } from "../scale";
import type { View } from "./render";

// Verde, amarillo y rojo, en el orden de los estados del semáforo.
const LIGHT = [COLORS.fluido, COLORS.medio, COLORS.lento];
const STRIDE = 6;

interface Heads {
  links: Int32Array;
  /** Por acceso: los dos extremos de la línea de detención y el farol, en coordenadas del mapa. */
  geo: Float64Array;
}

const cache = new WeakMap<MicroNet, Heads>();
const a: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };
const b: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };
// Pares (acceso, estado) de las luces en pantalla en el cuadro actual; se reutiliza entre cuadros.
let shown = new Int32Array(0);
// Estado de cada plan y grupo en el cuadro actual; -1 mientras no se calcula.
let planStates = new Int8Array(0);

function headsOf(net: MicroNet): Heads {
  let heads = cache.get(net);
  if (heads) return heads;
  const links: number[] = [];
  const geo: number[] = [];
  const mpu = net.data.mpu;
  const half = LANE_M / 2 / mpu;
  const curb = 1.9 / mpu;
  for (const plan of net.signals) {
    for (const l of plan.approaches) {
      const lines = net.data.segments[net.seg[l]].laneLines;
      const s = net.s0[l] + net.len[l] - net.b[l];
      pointAt(lines[0], s, a);
      pointAt(lines[lines.length - 1], s, b);
      // La normal hacia la derecha del sentido de avance es (-dv, du).
      const x1 = b.u - b.dv * half;
      const y1 = b.v + b.du * half;
      links.push(l);
      geo.push(a.u + a.dv * half, a.v - a.du * half, x1, y1, x1 - b.dv * curb, y1 + b.du * curb);
    }
  }
  heads = { links: Int32Array.from(links), geo: Float64Array.from(geo) };
  cache.set(net, heads);
  return heads;
}

/**
 * Luces de cada acceso con semáforo a la hora t: la línea de detención pintada y un farol en la vereda.
 *
 * Returns:
 *   Cuántas luces quedaron en pantalla.
 */
export function drawLights(ctx: CanvasRenderingContext2D, view: View, net: MicroNet, t: number): number {
  const { links, geo } = headsOf(net);
  const ppm = view.k / view.mpu;
  const bar = Math.max(2, Math.min(0.55 * ppm, 4.5));
  const r = Math.max(2.6, Math.min(1.25 * ppm, 6.5));
  const { tx, ty, k } = view;
  if (shown.length < links.length * 2) shown = new Int32Array(links.length * 2);
  const slots = net.signals.length * 2;
  if (planStates.length < slots) planStates = new Int8Array(slots);
  planStates.fill(-1, 0, slots);
  let count = 0;
  for (let q = 0; q < links.length; q++) {
    const x = tx + k * geo[q * STRIDE + 4];
    const y = ty + k * geo[q * STRIDE + 5];
    if (x < -30 || y < -30 || x > view.w + 30 || y > view.h + 30) continue;
    const l = links[q];
    shown[count++] = q;
    const slot = net.signal[l] * 2 + net.group[l];
    let state = planStates[slot];
    if (state < 0) {
      state = signalState(net.signals[net.signal[l]], net.group[l], t);
      planStates[slot] = state;
    }
    shown[count++] = state;
  }
  if (!count) return 0;

  ctx.lineCap = "butt";
  for (let pass = 0; pass < 4; pass++) {
    // Primero el borde de tinta de todas las líneas, después cada color.
    ctx.beginPath();
    for (let n = 0; n < count; n += 2) {
      if (pass > 0 && shown[n + 1] !== pass - 1) continue;
      const g = shown[n] * STRIDE;
      ctx.moveTo(tx + k * geo[g], ty + k * geo[g + 1]);
      ctx.lineTo(tx + k * geo[g + 2], ty + k * geo[g + 3]);
    }
    ctx.lineWidth = pass === 0 ? bar + 2 : bar;
    ctx.strokeStyle = pass === 0 ? COLORS.tinta : LIGHT[pass - 1];
    ctx.stroke();
  }

  ctx.lineWidth = 1.5;
  ctx.strokeStyle = COLORS.tinta;
  for (let state = 0; state < 3; state++) {
    ctx.beginPath();
    for (let n = 0; n < count; n += 2) {
      if (shown[n + 1] !== state) continue;
      const g = shown[n] * STRIDE;
      const x = tx + k * geo[g + 4];
      const y = ty + k * geo[g + 5];
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fillStyle = LIGHT[state];
    ctx.fill();
    ctx.stroke();
  }
  return count / 2;
}
