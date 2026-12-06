import { COLORS } from "../../scale";
import { binClock, goToBin, short } from "./format";

const WIDTH = 160;
const HEIGHT = 28;
const BASE_Y = 21;
const PLOT_H = 17;
const MIN_BAR_H = 0.8;
const TICK_HOURS = [6, 12, 18];
const TICK_TEXT_Y = 27;

interface Props {
  /** Minutos extra por bus en cada bin del día. */
  minutes: number[];
  /** Segundos de cada bin. */
  binS: number;
  /** Pico compartido para comparar tiras; si falta, se calcula de `minutes`. */
  max?: number;
  /** Qué pide el salto del reloj, para anunciarlo. */
  reason?: string;
}

/**
 * Tira de barras con los minutos extra por bus en cada bin del día.
 *
 * Args:
 *   minutes: minutos extra por bus en cada bin del día.
 *   binS: segundos de cada bin.
 *   max: pico compartido para que las tiras sean comparables; si falta, se calcula de `minutes`.
 *   reason: qué pide el salto del reloj, para anunciarlo.
 *
 * Returns:
 *   La tira de barras, o null si no hay bins.
 */
export function RouteDelayStrip({ minutes, binS, max, reason = "recorrido" }: Props) {
  if (!minutes.length) return null;
  const sharedMax = max ?? Math.max(...minutes);
  const worstBin = minutes.indexOf(Math.max(...minutes));
  const worst = minutes[worstBin];
  const barW = WIDTH / minutes.length;
  const tickX = (h: number) => (h / 24) * WIDTH;
  return (
    <svg
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="route-strip"
      role="img"
      aria-label={`Hasta ${short.format(worst)} min más por viaje, a las ${binClock(worstBin, binS)}`}
    >
      <line x1={0} x2={WIDTH} y1={BASE_Y} y2={BASE_Y} className="route-strip-baseline" />
      {minutes.map((m, i) => {
        const h = sharedMax > 0 ? (m / sharedMax) * PLOT_H : 0;
        return (
          <rect
            key={i}
            x={i * barW}
            y={BASE_Y - (m > 0 ? Math.max(h, MIN_BAR_H) : 0)}
            width={barW}
            height={m > 0 ? Math.max(h, MIN_BAR_H) : 0}
            fill={COLORS.lento}
            className="route-strip-bar"
            onClick={() => goToBin(i, binS, reason)}
          />
        );
      })}
      {TICK_HOURS.map((h) => (
        <g key={h}>
          <line x1={tickX(h)} x2={tickX(h)} y1={BASE_Y} y2={BASE_Y + 3} className="route-strip-tick" />
          <text x={tickX(h)} y={TICK_TEXT_Y} textAnchor="middle" className="route-strip-tick-label">
            {h}
          </text>
        </g>
      ))}
    </svg>
  );
}
