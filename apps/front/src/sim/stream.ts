export const DAY_S = 86400;

export interface Stream {
  binS: number;
  bins: number;
  distance: Float64Array;
  count: Float64Array;
  speed: Float64Array;
  rate: Float64Array;
}

export function makeStream(speedKmh: number[], flowVehH: number[], binS: number): Stream {
  const bins = speedKmh.length;
  const total = bins * 2;
  const speed = new Float64Array(total);
  const rate = new Float64Array(total);
  const distance = new Float64Array(total + 1);
  const count = new Float64Array(total + 1);
  for (let i = 0; i < total; i++) {
    speed[i] = Math.max(speedKmh[i % bins], 0.5) / 3.6;
    rate[i] = Math.max(flowVehH[i % bins], 0.01) / 3600;
    distance[i + 1] = distance[i] + speed[i] * binS;
    count[i + 1] = count[i] + rate[i] * binS;
  }
  return { binS, bins, distance, count, speed, rate };
}

function evalCum(cum: Float64Array, slope: Float64Array, binS: number, t: number): number {
  const b = Math.min(Math.max(Math.floor(t / binS), 0), slope.length - 1);
  return cum[b] + slope[b] * (t - b * binS);
}

function invertCum(cum: Float64Array, slope: Float64Array, binS: number, value: number): number {
  if (value <= 0) return 0;
  let lo = 0;
  let hi = slope.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= value) lo = mid;
    else hi = mid;
  }
  return lo * binS + (value - cum[lo]) / slope[lo];
}

export function distanceAt(s: Stream, t: number): number {
  return evalCum(s.distance, s.speed, s.binS, t);
}

export function timeAtDistance(s: Stream, d: number): number {
  return invertCum(s.distance, s.speed, s.binS, d);
}

export function countAt(s: Stream, t: number): number {
  return evalCum(s.count, s.rate, s.binS, t);
}

export function timeAtCount(s: Stream, n: number): number {
  return invertCum(s.count, s.rate, s.binS, n);
}

const MAX_PER_LANE = 400;

export function forEachVehicle(
  s: Stream,
  length: number,
  lanes: number,
  phase: number,
  tDay: number,
  visit: (lane: number, along: number) => void,
): void {
  const t = tDay + DAY_S;
  const dNow = distanceAt(s, t);
  const tEntry = timeAtDistance(s, dNow - length);
  const nEntry = countAt(s, tEntry) / lanes;
  const nNow = countAt(s, t) / lanes;
  for (let lane = 0; lane < lanes; lane++) {
    const lanePhase = (phase + lane * 0.381966) % 1;
    const kMin = Math.ceil(nEntry - lanePhase);
    const kMax = Math.min(Math.floor(nNow - lanePhase), kMin + MAX_PER_LANE);
    for (let k = kMin; k <= kMax; k++) {
      const tk = timeAtCount(s, (k + lanePhase) * lanes);
      const along = dNow - distanceAt(s, tk);
      if (along >= 0 && along <= length) visit(lane, along);
    }
  }
}

/** Valor interpolado entre los centros de dos bins vecinos; `tb` es el bin fraccional. */
export function lerpBins(a: ArrayLike<number>, tb: number): number {
  const n = a.length;
  const x = tb - 0.5;
  const i = Math.floor(x);
  const f = x - i;
  const i0 = ((i % n) + n) % n;
  const i1 = (i0 + 1) % n;
  return a[i0] + (a[i1] - a[i0]) * f;
}
