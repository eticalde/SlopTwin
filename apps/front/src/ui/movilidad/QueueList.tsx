import type { Cola } from "../../movilidad";
import { CLASES_COLA, colasPorAumento, colorDeClase } from "../../movilidad";
import { binClock, decimal, goToBin, integer } from "./format";

const MAX_ROWS = 5;
const SPARK_W = 160;
const SPARK_H = 26;

function sparkline(serie: number[], max: number): string {
  const last = serie.length - 1 || 1;
  return serie.map((m, b) => `${((b / last) * SPARK_W).toFixed(1)},${(SPARK_H - 1 - (m / max) * (SPARK_H - 3)).toFixed(1)}`).join(" ");
}

interface Props {
  colas: Cola[];
  metrosPorAuto: number;
  binS: number;
  onFocus: (tramo: string) => void;
}

/** Colas más largas: largo contra la cuadra, su curva en el día y un botón que lleva el reloj al peor momento. */
export function QueueList({ colas, metrosPorAuto, binS, onFocus }: Props) {
  if (!colas.length) return null;
  const rows = colasPorAumento(colas).slice(0, MAX_ROWS);
  const scale = Math.max(...rows.map((c) => Math.max(c.cola_max_m, c.cuadra_m)));
  const pct = (m: number) => `${Math.min(100, (100 * m) / scale)}%`;
  return (
    <div className="movilidad-block">
      <h4>Colas que crea el proyecto</h4>
      <ul className="movilidad-list">
        {rows.map((c) => (
          <li key={c.id}>
            <div className="movilidad-row">
              <strong>{c.nombre}</strong>
              <button
                type="button"
                className="link mono"
                onClick={() => {
                  goToBin(c.bin_max, binS, `cola en ${c.nombre}`);
                  onFocus(c.id);
                }}
              >
                Ir a {binClock(c.bin_max, binS)}
              </button>
            </div>
            <div className="queue-bar" aria-hidden="true">
              <span className="queue-block" style={{ width: pct(c.cuadra_m) }} />
              <span className="queue-fill" style={{ width: pct(Math.min(c.cola_max_m, c.cuadra_m)), background: colorDeClase(CLASES_COLA, c.cola_max_m / c.cuadra_m) }} />
              {c.pasa_al_cruce && <span className="queue-over" style={{ left: pct(c.cuadra_m), width: pct(c.cola_max_m - c.cuadra_m) }} />}
            </div>
            <div className="movilidad-row">
              <button
                type="button"
                className="spark"
                aria-label={`Ir al peor momento, ${binClock(c.bin_max, binS)}`}
                onClick={() => {
                  goToBin(c.bin_max, binS, `cola en ${c.nombre}`);
                  onFocus(c.id);
                }}
              >
                <svg width={SPARK_W} height={SPARK_H} aria-hidden="true">
                  <polyline points={sparkline(c.serie_m, c.cola_max_m)} />
                </svg>
              </button>
              <span className="mono small">
                {integer.format(c.cola_max_m)} m, cuadra de {integer.format(c.cuadra_m)} m
                <br />
                {binClock(c.desde_bin, binS)} a {binClock(c.hasta_bin + 1, binS)}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="movilidad-foot">
        Autos detenidos en el tramo y los que esperan detrás, con la cola que forma cada luz roja, a {decimal.format(metrosPorAuto)} m por auto y pista.
        {colas.length > MAX_ROWS && ` Hay ${colas.length - MAX_ROWS} colas más en el mapa.`}
      </p>
    </div>
  );
}
