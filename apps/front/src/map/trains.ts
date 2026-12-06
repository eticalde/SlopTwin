import { pointAt, type PointOnLine } from "../geo";
import type { Metro, MetroRuns } from "../data";
import { COLORS } from "../scale";
import { DAY_S } from "../sim/stream";
import { drawnCounts, pxPerMeter, type View, zoomOf } from "./render";

// Trenes de Metro según el horario de un día laboral del GTFS: la posición de cada tren sale de la
// hora del reloj, sin estado, así que adelantar o retroceder la hora los deja en su lugar.

const CAR_M = 18;
const CARS: Record<string, number> = { L3: 6, L4A: 3, L6: 6 };
const DEFAULT_CARS = 7;
// Fracción del tramo entre estaciones que el tren pasa acelerando, y la misma frenando.
const ACCEL = 0.3;
// Fracción del tiempo programado entre estaciones que el tren pasa andando; el resto lo espera en el
// andén de llegada. Sube la velocidad máxima sin salirse del horario.
const RUN = 0.88;
const SAMPLE_M = 6;
const MIN_TRAIN_PX = 28;

interface Stop {
  /** Índice de la estación en runs.stops. */
  i: number;
  arr: number;
  dep: number;
}

interface Prepared {
  /** Paradas de cada patrón, solo las estaciones donde para. */
  stops: Stop[][];
  /** Duración más larga de un viaje, para saber desde qué hora buscar trenes en servicio. */
  longest: number;
}

const prepared = new WeakMap<MetroRuns, Prepared>();

function prepare(runs: MetroRuns): Prepared {
  let p = prepared.get(runs);
  if (p) return p;
  const stops = runs.patterns.map((pattern) => {
    const list: Stop[] = [];
    for (let i = 0; i < runs.stops.length; i++) {
      const arr = pattern[2 * i];
      const dep = pattern[2 * i + 1];
      if (arr !== null && dep !== null) list.push({ i, arr, dep });
    }
    return list;
  });
  const longest = Math.max(0, ...stops.map((list) => list.at(-1)?.dep ?? 0));
  p = { stops, longest };
  prepared.set(runs, p);
  return p;
}

/** Avance entre 0 y 1 con aceleración y frenado constantes y velocidad crucero al medio. */
export function ease(f: number): number {
  const vmax = 1 / (1 - ACCEL);
  if (f < ACCEL) return (vmax * f * f) / (2 * ACCEL);
  if (f > 1 - ACCEL) return 1 - (vmax * (1 - f) * (1 - f)) / (2 * ACCEL);
  return vmax * (f - ACCEL / 2);
}

/** Metros recorridos sobre el trazado a los `rel` segundos del viaje; null si no está en servicio. */
export function frontAt(stops: Stop[], at: number[], length: number, rel: number): { s: number; moving: boolean } | null {
  if (!stops.length || rel < stops[0].arr || rel > stops[stops.length - 1].dep) return null;
  for (let k = 0; k < stops.length; k++) {
    const a = stops[k];
    if (rel <= a.dep) return { s: at[a.i] * length, moving: false };
    const b = stops[k + 1];
    if (rel < b.arr) {
      const run = (b.arr - a.dep) * RUN;
      if (rel - a.dep >= run) return { s: at[b.i] * length, moving: false };
      const f = ease((rel - a.dep) / run);
      return { s: (at[a.i] + (at[b.i] - at[a.i]) * f) * length, moving: true };
    }
  }
  return null;
}

function onScreen(view: View, bbox: [number, number, number, number], marginPx: number): boolean {
  const m = marginPx / view.k;
  return (
    bbox[2] >= -view.tx / view.k - m &&
    bbox[0] <= (view.w - view.tx) / view.k + m &&
    bbox[3] >= -view.ty / view.k - m &&
    bbox[1] <= (view.h - view.ty) / view.k + m
  );
}

const pt: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };
const xs: number[] = [];
const ys: number[] = [];

/** Puntos en pantalla del tren, de la cabeza a la cola, corridos a su derecha para que los dos sentidos no se tapen. */
function trace(view: View, runs: MetroRuns, s: number, lengthM: number, offsetPx: number) {
  xs.length = 0;
  ys.length = 0;
  const tail = Math.max(0, s - lengthM);
  for (let d = s; ; d -= SAMPLE_M) {
    const at = Math.max(d, tail);
    pointAt(runs.path, at, pt);
    xs.push(view.tx + view.k * pt.u - pt.dv * offsetPx);
    ys.push(view.ty + view.k * pt.v + pt.du * offsetPx);
    if (at === tail) break;
  }
}

function strokeTrace(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(xs[0], ys[0]);
  for (let i = 1; i < xs.length; i++) ctx.lineTo(xs[i], ys[i]);
  ctx.stroke();
}

const BODY = "#F3F4F8";

/** Carrocería clara con la franja del color de la línea, uniones entre carros, ventanas y foco. */
function drawTrain(ctx: CanvasRenderingContext2D, color: string, width: number, carPx: number, moving: boolean) {
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  ctx.strokeStyle = COLORS.tinta;
  ctx.lineWidth = width + 2;
  strokeTrace(ctx);
  ctx.strokeStyle = BODY;
  ctx.lineWidth = width;
  strokeTrace(ctx);

  ctx.lineCap = "butt";
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, width * 0.38);
  strokeTrace(ctx);
  if (carPx >= 14) {
    // Ventanas: tramos oscuros sobre la franja, separados en cada carro.
    ctx.setLineDash([carPx * 0.62, carPx * 0.38]);
    ctx.lineDashOffset = -carPx * 0.19;
    ctx.strokeStyle = "rgba(21, 24, 51, 0.45)";
    ctx.lineWidth = Math.max(1, width * 0.18);
    strokeTrace(ctx);
  }
  if (carPx >= 5) {
    // Uniones entre carros: una raya corta al final de cada carro, contando desde la cabeza.
    const gap = Math.max(1, carPx * 0.07);
    ctx.setLineDash([gap, carPx - gap]);
    ctx.lineDashOffset = -(carPx - gap);
    ctx.strokeStyle = COLORS.tinta;
    ctx.lineWidth = width;
    strokeTrace(ctx);
  }
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Foco de la cabeza; detenido en una estación queda apagado.
  const r = Math.max(1.2, width * 0.24);
  const dx = xs.length > 1 ? xs[0] - xs[1] : 0;
  const dy = ys.length > 1 ? ys[0] - ys[1] : 0;
  const len = Math.hypot(dx, dy) || 1;
  ctx.beginPath();
  ctx.arc(xs[0] - (dx / len) * r * 0.6, ys[0] - (dy / len) * r * 0.6, r, 0, Math.PI * 2);
  ctx.fillStyle = moving ? "#FFD23F" : "#C9CCD6";
  ctx.fill();
}

/** Dibuja los trenes en servicio a la hora t (segundos del día). */
export function drawTrains(ctx: CanvasRenderingContext2D, view: View, metro: Metro, t: number) {
  const z = zoomOf(view);
  const track = z >= 16 ? 6 : z >= 14.5 ? 5 : 4;
  // Un poco más anchos que la vía y uno a cada lado, para que los dos sentidos se vean como doble vía.
  const width = track + (z >= 15.5 ? 2 : 3);
  const offset = width / 2 + 0.5;
  const ppm = pxPerMeter(view);
  let drawn = 0;
  ctx.save();
  ctx.lineJoin = "round";
  for (const line of metro.lines) {
    const cars = CARS[line.id] ?? DEFAULT_CARS;
    const carPx = CAR_M * ppm;
    const lengthM = Math.max(cars * CAR_M, MIN_TRAIN_PX / ppm);
    for (const runs of line.trains) {
      if (!onScreen(view, runs.path.bbox, 60)) continue;
      const { stops, longest } = prepare(runs);
      // Los horarios del GTFS pasan de las 24:00 para los viajes de la madrugada.
      for (const now of [t, t + DAY_S]) {
        const from = now - longest;
        let lo = 0;
        let hi = runs.trips.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (runs.trips[mid][0] < from) lo = mid + 1;
          else hi = mid;
        }
        for (let k = lo; k < runs.trips.length && runs.trips[k][0] <= now; k++) {
          const [start, pattern] = runs.trips[k];
          const front = frontAt(stops[pattern], runs.stops, runs.path.length, now - start);
          if (!front) continue;
          // El horario ubica el centro del tren: detenido, queda centrado en el andén.
          trace(view, runs, Math.min(front.s + lengthM / 2, runs.path.length), lengthM, offset);
          drawTrain(ctx, line.color, width, carPx, front.moving);
          drawn++;
        }
      }
    }
  }
  ctx.restore();
  drawnCounts.trains = drawn;
}
