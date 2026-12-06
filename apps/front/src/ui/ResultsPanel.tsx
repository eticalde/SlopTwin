import type { Criteria, Metrics } from "../scenarios";
import { clock, formatClock } from "../sim/clock";

export const PERIOD_LABEL: Record<string, string> = {
  "PM-L": "Punta mañana",
  "PMd-L": "Punta mediodía",
  "PT-L": "Punta tarde",
  "PMd-F": "Mediodía fin de semana",
  "PT-F": "Tarde fin de semana",
};

export const signed = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero" });
export const decimal = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const integer = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

type Periodos = Record<string, [number, number]>;

function goTo(h0: number, reason: string) {
  clock.jump((h0 + 0.5) * 3600, reason);
}

export function MetricsTable({ periodos, criterios, metricas: m }: { periodos: Periodos; criterios: Criteria; metricas: Metrics }) {
  const periods = Object.entries(periodos);
  const tope = Math.round(criterios.saturacion_max * 100);
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Indicador</th>
          {periods.map(([name, [h0]]) => (
            <th key={name} scope="col">
              <button type="button" onClick={() => goTo(h0, (PERIOD_LABEL[name] ?? name).toLowerCase())} title={`Ir a las ${formatClock((h0 + 0.5) * 3600)}`}>
                {PERIOD_LABEL[name] ?? name}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Costo social (máx. {criterios.costo_social_max_pct} %)</th>
          {periods.map(([name]) => {
            const p = m.periodos[name];
            const over = p.costo_social_delta_pct > criterios.costo_social_max_pct;
            return (
              <td key={name} className={over ? "bad" : "ok"}>
                {signed.format(p.costo_social_delta_pct)} %
              </td>
            );
          })}
        </tr>
        <tr>
          <th scope="row">Tramos que no cumplen el {tope} %</th>
          {periods.map(([name]) => {
            const n = m.periodos[name].arcos_sobre_85.length;
            return (
              <td key={name} className={n ? "bad" : "ok"}>
                {n}
              </td>
            );
          })}
        </tr>
        <tr>
          <th scope="row">Autos del proyecto por calles locales</th>
          {periods.map(([name]) => (
            <td key={name}>{decimal.format(m.periodos[name].pct_local)} %</td>
          ))}
        </tr>
        <tr>
          <th scope="row">Velocidad en Independencia y Vespucio</th>
          {periods.map(([name]) => {
            const v = m.periodos[name].vel_corredores;
            return (
              <td key={name}>
                {v.con_proyecto === null ? "—" : `${integer.format(v.con_proyecto)} km/h`}
                {v.base !== null && v.con_proyecto !== null && Math.round(v.base) !== Math.round(v.con_proyecto) && (
                  <small> antes {integer.format(v.base)}</small>
                )}
              </td>
            );
          })}
        </tr>
      </tbody>
    </table>
  );
}
