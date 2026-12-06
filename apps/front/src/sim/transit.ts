import { pointAt, type PointOnLine } from "../geo";
import type { MicroNet } from "./network";

export interface BusRun {
  /** Índice del recorrido en data.buses. */
  route: number;
  /** Arcos seguidos que recorre el bus dentro de la red. */
  links: Int32Array;
  length: number;
}

const CELL_M = 40;
const STEP_M = 10;
const MATCH_M = 16;
const STOP_M = 24;
const MIN_RUN_M = 200;

interface Grid {
  u0: number;
  v0: number;
  cell: number;
  cells: Map<number, number[]>;
  /** Puntos de la pista derecha de cada arco: u, v, du, dv, arco y posición en el arco. */
  pts: number[];
}

const grids = new WeakMap<MicroNet, Grid>();
const p: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

function gridOf(net: MicroNet): Grid {
  let grid = grids.get(net);
  if (grid) return grid;
  let u0 = Infinity;
  let v0 = Infinity;
  for (let n = 0; n < net.nNodes; n++) {
    if (net.nodeU[n] < u0) u0 = net.nodeU[n];
    if (net.nodeV[n] < v0) v0 = net.nodeV[n];
  }
  const cell = CELL_M / net.data.mpu;
  u0 -= 4 * cell;
  v0 -= 4 * cell;
  grid = { u0, v0, cell, cells: new Map(), pts: [] };
  const { cells, pts } = grid;
  for (let l = 0; l < net.nLinks; l++) {
    const lines = net.data.segments[net.seg[l]].laneLines;
    const curb = lines[lines.length - 1];
    const n = Math.max(1, Math.ceil(net.len[l] / STEP_M));
    for (let k = 0; k <= n; k++) {
      const x = (k / n) * net.len[l];
      pointAt(curb, net.s0[l] + x, p);
      const key = Math.floor((p.u - u0) / cell) * 65536 + Math.floor((p.v - v0) / cell);
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(pts.length);
      pts.push(p.u, p.v, p.du, p.dv, l, x);
    }
  }
  grids.set(net, grid);
  return grid;
}

/**
 * Punto de la red más cercano a (u, v) que avanza en el sentido (du, dv). Con `curbM`, el punto
 * buscado tiene que quedar al lado derecho de la calle, a lo más a esa distancia a la izquierda.
 */
function nearest(net: MicroNet, grid: Grid, u: number, v: number, du: number, dv: number, maxM: number, curbM = -1): number {
  const { cell, cells, pts } = grid;
  const mpu = net.data.mpu;
  const cu = Math.floor((u - grid.u0) / cell);
  const cv = Math.floor((v - grid.v0) / cell);
  let best = -1;
  let bestD = maxM;
  for (let a = cu - 1; a <= cu + 1; a++) {
    for (let b = cv - 1; b <= cv + 1; b++) {
      const list = cells.get(a * 65536 + b);
      if (!list) continue;
      for (const q of list) {
        if (curbM < 0) {
          if (pts[q + 2] * du + pts[q + 3] * dv < 0.6) continue;
        } else if (((u - pts[q]) * -pts[q + 3] + (v - pts[q + 1]) * pts[q + 2]) * mpu < -curbM) {
          continue;
        }
        const d = Math.hypot(u - pts[q], v - pts[q + 1]) * mpu;
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
    }
  }
  return best;
}

/** Arcos que hay que recorrer después de `from` para llegar a `to`, si entre medio hay a lo más `maxM` metros. */
function pathBetween(net: MicroNet, from: number, to: number, maxM: number): number[] | null {
  let frontier: { link: number; path: number[]; m: number }[] = [{ link: from, path: [], m: 0 }];
  const seen = new Set<number>([from]);
  for (let depth = 0; depth < 8 && frontier.length; depth++) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      for (let k = net.turnStart[node.link]; k < net.turnStart[node.link + 1]; k++) {
        const j = net.turnTo[k];
        if (j === to) return [...node.path, j];
        if (seen.has(j)) continue;
        seen.add(j);
        const m = node.m + net.len[j];
        if (m < maxM) next.push({ link: j, path: [...node.path, j], m });
      }
    }
    frontier = next;
  }
  return null;
}

interface Piece {
  links: number[];
  /** Puntos del trazado donde parte y termina el tramo. */
  k0: number;
  k1: number;
}

function lengthOf(net: MicroNet, links: ArrayLike<number>): number {
  let m = 0;
  for (let k = 0; k < links.length; k++) m += net.len[links[k]];
  return m;
}

/**
 * Une dos tramos seguidos si en la red se llega de uno al otro. Los arcos de las puntas a veces son
 * de una calle vecina, así que también prueba sin los últimos de `a` y sin los primeros de `b`.
 */
function join(net: MicroNet, a: Piece, b: Piece, step: number): Piece | null {
  const maxM = (b.k0 - a.k1) * step * 1.5 + 120;
  for (let cut = 0; cut <= 2 && cut < a.links.length; cut++) {
    for (let skip = 0; skip <= 1 && skip < b.links.length; skip++) {
      const from = a.links[a.links.length - 1 - cut];
      const to = b.links[skip];
      const path = from === to ? [] : pathBetween(net, from, to, maxM);
      if (!path) continue;
      const head = a.links.slice(0, a.links.length - cut);
      const tail = b.links.slice(skip + 1);
      return { links: [...head, ...path, ...tail], k0: a.k0, k1: b.k1 };
    }
  }
  return null;
}

/** Calza el trazado de cada recorrido con la red: por qué arcos pasa, en orden. */
export function matchRoutes(net: MicroNet): BusRun[] {
  const grid = gridOf(net);
  const { pts } = grid;
  const runs: BusRun[] = [];
  net.data.buses.forEach((bus, route) => {
    const line = bus.line;
    const n = Math.max(1, Math.ceil(line.length / STEP_M));
    const step = line.length / n;
    // Tramos seguidos del trazado que caen sobre un mismo arco: arco, primer punto y cuántos puntos.
    const hits: number[] = [];
    for (let k = 0; k <= n; k++) {
      pointAt(line, k * step, p);
      const q = nearest(net, grid, p.u, p.v, p.du, p.dv, MATCH_M);
      if (q < 0) continue;
      const link = pts[q + 4];
      if (hits.length && hits[hits.length - 3] === link) hits[hits.length - 1]++;
      else hits.push(link, k, 1);
    }
    const pieces: Piece[] = [];
    let piece: Piece | null = null;
    for (let h = 0; h < hits.length; h += 3) {
      const link = hits[h];
      const first = hits[h + 1];
      const count = hits[h + 2];
      const last = first + count - 1;
      if (piece && piece.links[piece.links.length - 1] === link) {
        piece.k1 = last;
        continue;
      }
      // Un arco que apenas se toca suele ser de una calle vecina, salvo que sea muy corto.
      if (count < 2 && net.len[link] > 25) continue;
      if (piece) {
        const path = pathBetween(net, piece.links[piece.links.length - 1], link, (first - piece.k1) * step * 1.5 + 60);
        if (path) {
          for (const l of path) piece.links.push(l);
          piece.k1 = last;
          continue;
        }
        if (count < 4) continue;
        pieces.push(piece);
      }
      piece = { links: [link], k0: first, k1: last };
    }
    if (piece) pieces.push(piece);

    // Los cortes entre tramos suelen ser un calce malo de unos metros: se unen los que se pueden.
    const merged: Piece[] = [];
    for (const next of pieces) {
      let done = false;
      // También se prueba saltándose un tramo corto intermedio, que suele ser de la calle del lado.
      for (let back = 1; back <= 2 && back <= merged.length && !done; back++) {
        if (back === 2 && lengthOf(net, merged[merged.length - 1].links) > MIN_RUN_M) break;
        const joined = join(net, merged[merged.length - back], next, step);
        if (!joined) continue;
        merged.length -= back;
        merged.push(joined);
        done = true;
      }
      if (!done) merged.push(next);
    }
    for (const m of merged) {
      const length = lengthOf(net, m.links);
      if (length >= MIN_RUN_M) runs.push({ route, links: Int32Array.from(m.links), length });
    }
  });
  return runs;
}

/** Paraderos de cada arco, como posiciones a lo largo de su pista derecha. */
export function stopsByLink(net: MicroNet): (Float32Array | null)[] {
  const grid = gridOf(net);
  const { pts } = grid;
  const found: number[][] = Array.from({ length: net.nLinks }, () => []);
  for (const stop of net.data.stops) {
    if (stop.kind !== "bus") continue;
    const q = nearest(net, grid, stop.u, stop.v, 0, 0, STOP_M, 3);
    // En autopistas no hay paraderos: uno que queda cerca es de la calle de al lado.
    if (q >= 0 && net.rank[pts[q + 4]] < 5) found[pts[q + 4]].push(pts[q + 5]);
  }
  const out = found.map((list, l) => {
    const lo = net.a[l] + 16;
    const hi = net.len[l] - net.b[l] - 4;
    if (!list.length || hi - lo < 10) return null;
    list.sort((x, y) => x - y);
    const kept: number[] = [];
    for (const x of list) {
      const at = Math.min(Math.max(x, lo), hi);
      if (!kept.length || at - kept[kept.length - 1] > 30) kept.push(at);
    }
    return Float32Array.from(kept);
  });
  return out;
}
