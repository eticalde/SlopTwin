export const EARTH_CIRCUMFERENCE_M = 40075016.686;
export const TILE_SIZE = 256;

export function lonToU(lon: number): number {
  return (lon + 180) / 360;
}

export function latToV(lat: number): number {
  const phi = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + phi / 2)) / Math.PI) / 2;
}

export function uToLon(u: number): number {
  return u * 360 - 180;
}

export function vToLat(v: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180) / Math.PI;
}

export function metersPerUnit(lat: number): number {
  return EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180);
}

export function zoomFromScale(k: number): number {
  return Math.log2(k / TILE_SIZE);
}

export function scaleFromZoom(z: number): number {
  return TILE_SIZE * 2 ** z;
}

export interface Line {
  u: Float64Array;
  v: Float64Array;
  cum: Float64Array;
  length: number;
  bbox: [number, number, number, number];
}

export function makeLine(u: Float64Array, v: Float64Array, mpu: number): Line {
  const n = u.length;
  const cum = new Float64Array(n);
  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < n; i++) {
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(u[i] - u[i - 1], v[i] - v[i - 1]) * mpu;
    if (u[i] < minU) minU = u[i];
    if (v[i] < minV) minV = v[i];
    if (u[i] > maxU) maxU = u[i];
    if (v[i] > maxV) maxV = v[i];
  }
  return { u, v, cum, length: cum[n - 1], bbox: [minU, minV, maxU, maxV] };
}

export function lineFromLonLat(flat: number[], mpu: number): Line {
  const n = flat.length / 2;
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    u[i] = lonToU(flat[2 * i]);
    v[i] = latToV(flat[2 * i + 1]);
  }
  return makeLine(u, v, mpu);
}

export function offsetLine(line: Line, meters: number, mpu: number): Line {
  if (meters === 0) return line;
  const d = meters / mpu;
  const n = line.u.length;
  const u = new Float64Array(n);
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let nx = 0;
    let ny = 0;
    for (const j of [i - 1, i]) {
      if (j < 0 || j + 1 >= n) continue;
      const du = line.u[j + 1] - line.u[j];
      const dv = line.v[j + 1] - line.v[j];
      const len = Math.hypot(du, dv) || 1;
      nx += -dv / len;
      ny += du / len;
    }
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    let miter = 1;
    if (i > 0 && i < n - 1) {
      const du = line.u[i + 1] - line.u[i];
      const dv = line.v[i + 1] - line.v[i];
      const segLen = Math.hypot(du, dv) || 1;
      const cos = nx * (-dv / segLen) + ny * (du / segLen);
      miter = Math.min(1 / Math.max(cos, 0.5), 2);
    }
    u[i] = line.u[i] + nx * d * miter;
    v[i] = line.v[i] + ny * d * miter;
  }
  return { u, v, cum: line.cum, length: line.length, bbox: line.bbox };
}

export interface PointOnLine {
  u: number;
  v: number;
  du: number;
  dv: number;
}

export function pointAt(line: Line, s: number, out: PointOnLine): PointOnLine {
  const { cum, u, v } = line;
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const span = cum[hi] - cum[lo] || 1;
  const f = Math.min(Math.max((s - cum[lo]) / span, 0), 1);
  const du = u[hi] - u[lo];
  const dv = v[hi] - v[lo];
  const len = Math.hypot(du, dv) || 1;
  out.u = u[lo] + du * f;
  out.v = v[lo] + dv * f;
  out.du = du / len;
  out.dv = dv / len;
  return out;
}

export function distanceToLine(
  line: Line,
  px: number,
  py: number,
  tx: number,
  ty: number,
  k: number,
): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.u.length; i++) {
    const ax = tx + k * line.u[i];
    const ay = ty + k * line.v[i];
    const bx = tx + k * line.u[i + 1];
    const by = ty + k * line.v[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.min(Math.max(((px - ax) * dx + (py - ay) * dy) / len2, 0), 1);
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    if (d < best) best = d;
  }
  return best;
}

export function bearingLabel(line: Line): string {
  const n = line.u.length - 1;
  const du = line.u[n] - line.u[0];
  const dv = line.v[n] - line.v[0];
  if (Math.abs(du) >= Math.abs(dv)) return du > 0 ? "hacia el oriente" : "hacia el poniente";
  return dv > 0 ? "hacia el sur" : "hacia el norte";
}
