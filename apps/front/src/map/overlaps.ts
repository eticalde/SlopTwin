// Utilidad de medición solo para desarrollo: cuenta cuántas parejas de vehículos se superponen en pantalla.
import { CAR_L, CAR_W, BUS_L, BUS_W } from "./vehicles";

const OVERLAP_TOLERANCE = 0.9;
const HASH_MULTIPLIER = 100003;

interface Pose {
  x: number;
  y: number;
  du: number;
  dv: number;
  halfL: number;
  halfW: number;
}

function footprintsOverlap(a: Pose, b: Pose): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dotA = dx * a.du + dy * a.dv;
  const crossA = dx * a.dv - dy * a.du;
  if (Math.abs(dotA) >= (a.halfL + b.halfL) * OVERLAP_TOLERANCE) return false;
  if (Math.abs(crossA) >= (a.halfW + b.halfW) * OVERLAP_TOLERANCE) return false;
  const dotB = -dx * b.du - dy * b.dv;
  const crossB = -dx * b.dv + dy * b.du;
  if (Math.abs(dotB) >= (a.halfL + b.halfL) * OVERLAP_TOLERANCE) return false;
  if (Math.abs(crossB) >= (a.halfW + b.halfW) * OVERLAP_TOLERANCE) return false;
  return true;
}

/**
 * Cuenta las parejas de vehículos (auto-auto, auto-bus, bus-bus) cuyas huellas se superponen en pantalla.
 *
 * Args:
 *   carLists: listas de poses de autos; cada pose tiene carStride valores [x, y, du, dv, brake].
 *   carStride: valores por pose de auto (5).
 *   busLists: listas de poses de buses; cada pose tiene busStride valores [x, y, du, dv].
 *   busStride: valores por pose de bus (4).
 *   ppm: píxeles por metro.
 *
 * Returns: número de parejas cuyas huellas se superponen; los bumpers que solo se tocan no cuentan.
 */
export function countOverlaps(carLists: readonly (readonly number[])[], carStride: number, busLists: readonly (readonly number[])[], busStride: number, ppm: number): number {
  const carScale = Math.max(ppm, 0.95);
  const busScale = Math.max(ppm, 0.85);
  const halfCarL = CAR_L / 2 * carScale;
  const halfCarW = CAR_W / 2 * carScale;
  const halfBusL = BUS_L / 2 * busScale;
  const halfBusW = BUS_W / 2 * busScale;

  const vehicles: Pose[] = [];
  for (const poses of carLists) {
    for (let i = 0; i < poses.length; i += carStride) {
      vehicles.push({ x: poses[i], y: poses[i + 1], du: poses[i + 2], dv: poses[i + 3], halfL: halfCarL, halfW: halfCarW });
    }
  }
  for (const poses of busLists) {
    for (let i = 0; i < poses.length; i += busStride) {
      vehicles.push({ x: poses[i], y: poses[i + 1], du: poses[i + 2], dv: poses[i + 3], halfL: halfBusL, halfW: halfBusW });
    }
  }

  const cellSize = Math.max(CAR_L * carScale, BUS_L * busScale);
  const buckets = new Map<number, number[]>();
  for (let i = 0; i < vehicles.length; i++) {
    const cellX = Math.floor(vehicles[i].x / cellSize);
    const cellY = Math.floor(vehicles[i].y / cellSize);
    const key = cellX * HASH_MULTIPLIER + cellY;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(i);
    else buckets.set(key, [i]);
  }

  let overlaps = 0;
  for (let i = 0; i < vehicles.length; i++) {
    const cellX = Math.floor(vehicles[i].x / cellSize);
    const cellY = Math.floor(vehicles[i].y / cellSize);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const bucket = buckets.get((cellX + ox) * HASH_MULTIPLIER + (cellY + oy));
        if (!bucket) continue;
        for (const j of bucket) {
          if (j <= i) continue;
          if (footprintsOverlap(vehicles[i], vehicles[j])) overlaps++;
        }
      }
    }
  }
  return overlaps;
}
