import { useEffect, useMemo, useRef, useState } from "react";
import { scaleLinear } from "d3";
import { formatClock } from "../sim/clock";
import { DAY_S } from "../sim/stream";
import { ratioColor } from "../scale";

interface Band {
  /** Rótulo corto de la banda, en palabras. */
  label: string;
  /** Hora de inicio de la banda, en horas. */
  h0: number;
  /** Hora de fin de la banda, en horas. */
  h1: number;
}

interface Peak {
  /** Rótulo corto del pico, en palabras. */
  label: string;
  /** Por qué saltar al pico, en minúsculas («punta mañana»). */
  reason: string;
  /** Hora del pico, en segundos desde la medianoche. */
  t: number;
}

interface Props {
  /** Razón entre la velocidad y la libre en cada bin: da el color. */
  values: number[];
  /** Autos en cada bin respecto del máximo del día: da la altura. Sin esto, todas las barras son iguales. */
  heights?: number[];
  t: number;
  height: number;
  axis?: boolean;
  onScrub?: (t: number) => void;
  label: string;
  /** Bandas que se dibujan detrás de las barras, en horas [inicio, fin). */
  bands?: Band[];
  /** Picos que se marcan con una bandera sobre las barras. */
  peaks?: Peak[];
  /** Si se pasa, las banderas llaman con la hora y el motivo del salto. */
  onPeak?: (t: number, reason: string) => void;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];
// En una cinta angosta las horas cada tres se juntan: se marcan cada seis.
const HOURS_NARROW = [0, 6, 12, 18, 24];
const NARROW_PX = 220;
// Bajo este ancho las 21 h chocan con el rótulo final.
const CROWDED_PX = 360;
// Bajo este ancho la banda no lleva rótulo: no entra.
const MIN_BAND_LABEL_PX = 28;
// Franja superior del SVG que aloja las banderas de los picos.
const FLAG_SPACE_PX = 14;

/**
 * Cinta del día: barras coloreadas por velocidad, altura por tráfico, eje de horas y cabezal.
 *
 * Args:
 *   values: razón entre velocidad y libre en cada bin, que da el color de cada barra.
 *   heights: autos en cada bin respecto del máximo del día, que da la altura.
 *   t: hora actual del día, en segundos.
 *   height: alto de la cinta en píxeles.
 *   axis: si se dibuja el eje de horas bajo la cinta.
 *   onScrub: si se pasa, la cinta es arrastrable y llama con la hora en segundos.
 *   label: rótulo accesible de la cinta.
 *   bands: bandas de período que se dibujan detrás de las barras, en horas [inicio, fin).
 *   peaks: picos que se marcan con una bandera sobre las barras.
 *   onPeak: si se pasa, las banderas llaman con la hora y el motivo del salto.
 *
 * Returns:
 *   La cinta del día.
 */
export function DayRibbon({ values, heights, t, height, axis = false, onScrub, label, bands, peaks, onPeak }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const x = useMemo(() => scaleLinear().domain([0, DAY_S]).range([0, width]), [width]);
  const binW = width / values.length;
  const axisH = axis ? 16 : 0;
  const flagSpace = peaks && peaks.length > 0 ? FLAG_SPACE_PX : 0;

  // Barras y eje solo cambian con el tamaño o los datos; la hora mueve solo el cabezal
  const bars = useMemo(
    () =>
      values.map((v, i) => {
        const h = heights ? Math.max(2, Math.round(heights[i] * height)) : height;
        return <rect key={i} x={i * binW} y={height - h} width={binW + 0.5} height={h} fill={ratioColor(v)} />;
      }),
    [values, heights, binW, height],
  );
  const ticks = useMemo(
    () =>
      axis &&
      (width < NARROW_PX ? HOURS_NARROW : HOURS).map((h) => (
        <g key={h} transform={`translate(${Math.min(Math.max(x(h * 3600), 0.5), width - 0.5)},0)`}>
          <line y1={height} y2={height + 4} className="ribbon-tick" />
          <text y={height + 14} textAnchor={h === 0 ? "start" : h === 24 ? "end" : "middle"} className="ribbon-hour">
            {h === 24 ? (width < NARROW_PX ? "24" : "24 h") : h === 21 && width < CROWDED_PX ? "" : `${h}`}
          </text>
        </g>
      )),
    [axis, x, width, height],
  );

  const peakFlags = peaks?.map((p) => (
    <g
      key={p.label}
      className="ribbon-peak"
      transform={`translate(${x(p.t)},${flagSpace})`}
      role="button"
      tabIndex={0}
      aria-label={`Ir a la ${p.reason}, ${formatClock(p.t)}`}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onPeak?.(p.t, p.reason);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        onPeak?.(p.t, p.reason);
      }}
    >
      <rect x={-5} y={-11} width={18} height={17} fill="transparent" />
      <line className="ribbon-peak-pole" y1={0} y2={-11} />
      <path className="ribbon-peak-flag" d="M0 -11 L10 -8 L0 -5 Z" />
      <path className="ribbon-peak-triangle" d="M-4 0 L4 0 L0 6 Z" />
      <title>{`Ir a la ${p.reason}, ${formatClock(p.t)}`}</title>
    </g>
  ));

  const bandRects = bands?.map((b) => {
    const x0 = x(b.h0 * 3600);
    return <rect key={b.label} className="ribbon-band" x={x0} y={0} width={x(b.h1 * 3600) - x0} height={height} />;
  });
  const bandLabels = bands?.map((b) => {
    const x0 = x(b.h0 * 3600);
    if (x(b.h1 * 3600) - x0 < MIN_BAND_LABEL_PX) return null;
    return (
      <text key={b.label} className="ribbon-band-label" x={x0 + 4} y={11}>
        {b.label}
      </text>
    );
  });

  const scrubAt = (clientX: number, target: Element) => {
    if (!onScrub) return;
    const rect = target.getBoundingClientRect();
    onScrub(Math.round(x.invert(Math.min(Math.max(clientX - rect.left, 0), width - 0.5)) / 60) * 60);
  };

  return (
    <div className="ribbon" ref={ref}>
      {width > 0 && (
        <svg
          width={width}
          height={height + axisH + flagSpace}
          role={onScrub ? "slider" : "img"}
          aria-label={label}
          aria-valuemin={onScrub ? 0 : undefined}
          aria-valuemax={onScrub ? DAY_S : undefined}
          aria-valuenow={onScrub ? Math.round(t) : undefined}
          aria-valuetext={onScrub ? formatClock(t) : undefined}
          tabIndex={onScrub ? 0 : undefined}
          onKeyDown={(event) => {
            if (!onScrub) return;
            if (event.key === "ArrowRight") onScrub(t + 900);
            else if (event.key === "ArrowLeft") onScrub(t - 900);
            else return;
            event.preventDefault();
            event.stopPropagation();
          }}
          onPointerDown={(event) => {
            if (!onScrub) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            scrubAt(event.clientX, event.currentTarget);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) scrubAt(event.clientX, event.currentTarget);
          }}
          style={{ cursor: onScrub ? "ew-resize" : undefined, touchAction: "none" }}
        >
          <g transform={`translate(0,${flagSpace})`}>
            {heights && <rect className="ribbon-track" x={0} y={0} width={width} height={height} />}
            {bandRects}
            {bars}
            {bandLabels}
            {ticks}
            <g transform={`translate(${x(t)},0)`} className="ribbon-playhead">
              <line y1={-2} y2={height + 2} />
              {onScrub && <rect x={-5} y={height / 2 - 7} width={10} height={14} rx={3} />}
            </g>
          </g>
          {peakFlags}
        </svg>
      )}
    </div>
  );
}
