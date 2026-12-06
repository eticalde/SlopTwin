import { type Duracion, LEVE } from "../../movilidad";
import { COLORS } from "../../scale";
import { decimal } from "./format";

const CELL_W = 4;
const ROW_H = 9;
const LIGHT_LOAD = 0.7;
const HOUR_TICKS = [0, 6, 12, 18, 24];

function cellColor(x: number, tope: number): string {
  if (x > 1) return COLORS.lento;
  if (x > tope) return COLORS.medio;
  if (x > LIGHT_LOAD) return LEVE;
  return COLORS.plano;
}

function Strip({ serie, tope, label }: { serie: number[]; tope: number; label: string }) {
  return (
    <svg width={serie.length * CELL_W} height={ROW_H} role="img" aria-label={label} className="strip">
      {serie.map((x, b) => (
        <rect key={b} x={b * CELL_W} y={0} width={CELL_W} height={ROW_H} fill={cellColor(x, tope)} />
      ))}
    </svg>
  );
}

/** Saturación de cada tramo por bin, sin y con proyecto, para ver si la punta se alarga. */
export function CongestionStrip({ duracion }: { duracion: Duracion }) {
  if (!duracion.tramos.length) return null;
  const tope = duracion.tope;
  const pct = Math.round(tope * 100);
  const bins = duracion.tramos[0].x_base.length;
  return (
    <div className="movilidad-block">
      <h4>Cuántas horas al día va casi llena cada calle</h4>
      <div className="strip-grid">
        {duracion.tramos.map((t) => (
          <div key={t.id} className="strip-row">
            <strong>{t.nombre}</strong>
            <Strip serie={t.x_base} tope={tope} label={`${t.nombre} sin proyecto`} />
            <span className="mono small">{decimal.format(t.horas_base)} h</span>
            <Strip serie={t.x_con} tope={tope} label={`${t.nombre} con proyecto`} />
            <span className="mono small over">
              {decimal.format(t.horas_con)} h (+{decimal.format(t.horas_con - t.horas_base)})
            </span>
          </div>
        ))}
        <div className="strip-row strip-axis" aria-hidden="true">
          <span />
          <span style={{ width: bins * CELL_W }}>
            {HOUR_TICKS.map((h) => (
              <i key={h} style={{ left: `${(h / 24) * 100}%` }}>
                {h}
              </i>
            ))}
          </span>
          <span />
        </div>
      </div>
      <p className="movilidad-foot">
        Cada tramo: arriba sin proyecto, abajo con proyecto, cada 15 minutos. Amarillo claro: 70 a {pct} % de saturación. Amarillo: sobre{" "}
        {pct} %, el tope del IMIV. Rojo: sobre 100 %. A la derecha, horas al día sobre {pct} %.
      </p>
    </div>
  );
}
