import type { ReactNode } from "react";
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

function goTo(h0: number) {
  clock.setTime((h0 + 0.5) * 3600);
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
              <button type="button" onClick={() => goTo(h0)} title={`Ir a las ${formatClock((h0 + 0.5) * 3600)}`}>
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

function worst(periodos: Periodos, score: (name: string) => number) {
  const names = Object.keys(periodos);
  const name = names.reduce((a, b) => (score(b) > score(a) ? b : a), names[0]);
  return { name, label: (PERIOD_LABEL[name] ?? name).toLowerCase(), h0: periodos[name][0] };
}

function Criteria({ periodos, criterios, metricas: m }: { periodos: Periodos; criterios: Criteria; metricas: Metrics }) {
  const cost = worst(periodos, (n) => m.periodos[n].costo_social_delta_pct);
  const costValue = m.periodos[cost.name].costo_social_delta_pct;
  const costOk = costValue <= criterios.costo_social_max_pct;
  const sat = worst(periodos, (n) => m.periodos[n].arcos_sobre_85.length);
  const fallas = m.periodos[sat.name].arcos_sobre_85;
  const nuevos = fallas.filter((f) => f.tipo === "nuevo").length;
  const tope = Math.round(criterios.saturacion_max * 100);
  const local = worst(periodos, (n) => m.periodos[n].pct_local);
  const localValue = m.periodos[local.name].pct_local;

  return (
    <ul className="criteria">
      <li className={costOk ? "ok" : "fail"}>
        <span className="mark" aria-label={costOk ? "Cumple" : "No cumple"}>
          {costOk ? "✓" : "✕"}
        </span>
        <span>
          El costo social de la red sube <strong>{signed.format(costValue)} %</strong> en la{" "}
          <button type="button" className="link" onClick={() => goTo(cost.h0)}>
            {cost.label}
          </button>
          . El máximo es {criterios.costo_social_max_pct} %.
        </span>
      </li>
      <li className={fallas.length ? "fail" : "ok"}>
        <span className="mark" aria-label={fallas.length ? "No cumple" : "Cumple"}>
          {fallas.length ? "✕" : "✓"}
        </span>
        {fallas.length ? (
          <span>
            <strong>{fallas.length} tramos</strong> no cumplen el {tope} % en la{" "}
            <button type="button" className="link" onClick={() => goTo(sat.h0)}>
              {sat.label}
            </button>
            : {nuevos} pasan el {tope} % por el proyecto y {fallas.length - nuevos} ya estaban sobre {tope} % y suben más de{" "}
            {Math.round(criterios.tolerancia_sobre_tope * 100)} punto.
          </span>
        ) : (
          <span>Ningún tramo pasa el {tope} % de saturación por el proyecto.</span>
        )}
      </li>
      <li className="info">
        <span className="mark" aria-hidden="true">
          i
        </span>
        <span>
          <strong>{decimal.format(localValue)} %</strong> de los autos del proyecto pasa por calles locales en la {local.label}.
        </span>
      </li>
    </ul>
  );
}

interface Props {
  heading: string;
  periodos: Periodos;
  criterios: Criteria;
  metricas: Metrics;
  supuestos: string[];
  loading?: boolean;
  basis?: ReactNode;
  publico?: boolean;
  lead?: ReactNode;
  children?: ReactNode;
}

export function ResultsPanel({
  heading,
  periodos,
  criterios,
  metricas,
  supuestos,
  loading = false,
  basis,
  publico = false,
  lead,
  children,
}: Props) {
  const verdict = publico ? (metricas.cumple ? "Suma" : "Resta") : metricas.cumple ? "Cumple" : "No cumple";
  const imiv = metricas.viajes_auto_punta >= 20 ? `IMIV ${metricas.categoria_imiv}` : "No requiere IMIV";
  return (
    <section className="results panel" aria-labelledby="results-title" aria-busy={loading}>
      <header className="results-head">
        <div>
          <h2 id="results-title">{heading}</h2>
          <p>
            <strong>{integer.format(metricas.viajes_auto_punta)} autos/h</strong> en su hora punta: {imiv}
            {loading && <span className="visually-hidden"> Actualizando</span>}
          </p>
          {basis && <p className="basis">{basis}</p>}
        </div>
        <span key={verdict} className={metricas.cumple ? "verdict big ok" : "verdict big fail"}>
          {verdict}
        </span>
      </header>
      {lead}
      <Criteria periodos={periodos} criterios={criterios} metricas={metricas} />
      <details className="results-section" open={!publico}>
        <summary>Indicadores por período</summary>
        <div className="scenario-metrics">
          <MetricsTable periodos={periodos} criterios={criterios} metricas={metricas} />
        </div>
      </details>
      {children}
      <details className="results-section">
        <summary>Supuestos</summary>
        <ul className="assumptions">
          {supuestos.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
