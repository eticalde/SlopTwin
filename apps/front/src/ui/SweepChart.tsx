import { useState } from "react";
import { scaleLinear } from "d3";
import type { Sweep, SweepPoint } from "../project";
import { decimal, integer, signed } from "./ResultsPanel";

export const SERIES = ["#4338CA", "#0E7490", "#64748B", "#A21CAF"];
const W = 312;
const H = 160;
const M = { top: 10, right: 10, bottom: 26, left: 34 };

const thousands = (m2: number) => (m2 >= 1000 ? `${integer.format(m2 / 1000)} mil` : integer.format(m2));

/** Superficie donde la curva cruza el tope, interpolando entre muestras. */
function fits(points: SweepPoint[], max: number): string {
  if (!points.length || points[0].costo_social_max > max) return "Ni el más chico";
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (b.costo_social_max > max) {
      const f = (max - a.costo_social_max) / (b.costo_social_max - a.costo_social_max);
      const m2 = a.superficie_m2 + f * (b.superficie_m2 - a.superficie_m2);
      return `${integer.format(Math.floor(m2 / 100) * 100)} m²`;
    }
  }
  return `Más de ${integer.format(points.at(-1)!.superficie_m2)} m²`;
}

interface Props {
  sweep: Sweep;
  current: number;
  onPick: (superficie: number, acceso: string) => void;
}

export function SweepChart({ sweep, current, onPick }: Props) {
  const [hover, setHover] = useState<SweepPoint | null>(null);
  const max = sweep.criterios.costo_social_max_pct;
  const byAccess = sweep.accesos.map((acceso) =>
    sweep.puntos.filter((p) => p.acceso === acceso).sort((a, b) => a.superficie_m2 - b.superficie_m2),
  );
  const values = sweep.puntos.map((p) => p.costo_social_max);
  const x = scaleLinear()
    .domain([0, Math.max(current, ...sweep.superficies)])
    .range([M.left, W - M.right]);
  const y = scaleLinear()
    .domain([Math.min(0, ...values), Math.max(max * 1.3, ...values)])
    .nice()
    .range([H - M.bottom, M.top]);
  const color = (acceso: string) => SERIES[sweep.accesos.indexOf(acceso)];
  const path = (pts: SweepPoint[]) =>
    pts.map((p, i) => `${i ? "L" : "M"}${x(p.superficie_m2).toFixed(1)},${y(p.costo_social_max).toFixed(1)}`).join("");

  return (
    <figure className="sweep">
      <figcaption>Costo social según la superficie, por acceso</figcaption>
      <ul className="sweep-legend">
        {sweep.accesos.map((a) => (
          <li key={a}>
            <span className="key" style={{ background: color(a) }} aria-hidden="true" />
            {a}
          </li>
        ))}
      </ul>
      <div className="sweep-plot">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Costo social de la red según la superficie construida, una línea por acceso">
          {y.ticks(4).map((t) => (
            <g key={t}>
              <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
              <text className="tick" x={M.left - 6} y={y(t)} textAnchor="end" dominantBaseline="middle">
                {integer.format(t)} %
              </text>
            </g>
          ))}
          {x.ticks(4).map((t) => (
            <text key={t} className="tick" x={x(t)} y={H - M.bottom + 14} textAnchor="middle">
              {thousands(t)} m²
            </text>
          ))}
          <line className="limit" x1={M.left} x2={W - M.right} y1={y(max)} y2={y(max)} />
          <text className="limit-label" x={W - M.right} y={y(max) - 4} textAnchor="end">
            Máximo {max} %
          </text>
          <line className="current" x1={x(current)} x2={x(current)} y1={M.top} y2={H - M.bottom} />
          {/* Arriba, donde no pasan las curvas; hacia el lado con más espacio. */}
          <text
            className="tick"
            x={x(current) > W / 2 ? x(current) - 4 : x(current) + 4}
            y={M.top + 8}
            textAnchor={x(current) > W / 2 ? "end" : "start"}
          >
            Tu proyecto
          </text>
          {byAccess.map((pts, k) => (
            <path key={sweep.accesos[k]} d={path(pts)} fill="none" stroke={SERIES[k]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {sweep.puntos.map((p) => (
            <g key={`${p.acceso}-${p.superficie_m2}`}>
              <circle cx={x(p.superficie_m2)} cy={y(p.costo_social_max)} r={hover === p ? 5.5 : 4} fill={color(p.acceso)} stroke="#fff" strokeWidth={2} />
              <circle
                className="hit"
                cx={x(p.superficie_m2)}
                cy={y(p.costo_social_max)}
                r={11}
                tabIndex={0}
                role="button"
                aria-label={`${p.acceso}, ${integer.format(p.superficie_m2)} m²: costo social ${signed.format(p.costo_social_max)} %. Usar esta combinación`}
                onMouseEnter={() => setHover(p)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(p)}
                onBlur={() => setHover(null)}
                onClick={() => onPick(p.superficie_m2, p.acceso)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onPick(p.superficie_m2, p.acceso);
                }}
              />
            </g>
          ))}
        </svg>
        {hover && (
          <div
            className="sweep-tooltip"
            style={{
              left: `${(x(hover.superficie_m2) / W) * 100}%`,
              top: `${(y(hover.costo_social_max) / H) * 100}%`,
            }}
          >
            <strong>
              <span className="key" style={{ background: color(hover.acceso) }} aria-hidden="true" />
              {hover.acceso}
            </strong>
            <span>
              {integer.format(hover.superficie_m2)} m², {integer.format(hover.viajes_auto_punta)} autos por hora
            </span>
            <span>Costo social {signed.format(hover.costo_social_max)} %</span>
            <span>
              {hover.tramos_sobre_tope} tramos sobre 85 % ({hover.tramos_nuevos} por el proyecto)
            </span>
            <small>Clic para usar esta combinación</small>
          </div>
        )}
      </div>
      <table className="sweep-table">
        <thead>
          <tr>
            <th scope="col">Acceso</th>
            <th scope="col">Cabe hasta</th>
            <th scope="col">Por calles locales, a tu tamaño</th>
          </tr>
        </thead>
        <tbody>
          {byAccess.map((pts, k) => {
            const limit = fits(pts, max);
            const at = pts.reduce((a, b) => (Math.abs(b.superficie_m2 - current) < Math.abs(a.superficie_m2 - current) ? b : a));
            return (
              <tr key={sweep.accesos[k]}>
                <th scope="row">
                  <span className="key" style={{ background: SERIES[k] }} aria-hidden="true" />
                  {sweep.accesos[k]}
                </th>
                <td>{limit}</td>
                <td>{decimal.format(at.pct_local_max)} %</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sweep-note">
        «Cabe hasta» es la superficie con que el costo social llega a {max} %, con la misma proporción de estacionamientos. Se
        probó hasta {integer.format(Math.max(...sweep.superficies))} m².
        {!sweep.puntos.some((p) => p.tramos_sobre_tope === 0) &&
          " Ninguna combinación cumple el tope de 85 % de saturación, porque la base sintética ya viene saturada."}
      </p>
    </figure>
  );
}
