import type { Scenario, ScenarioIndex } from "../scenarios";
import { clock, formatClock } from "../sim/clock";

interface Props {
  index: ScenarioIndex;
  selectedId: string;
  onSelect: (id: string) => void;
  diff: boolean;
  onDiff: (diff: boolean) => void;
}

const PERIOD_LABEL: Record<string, string> = {
  "PM-L": "Punta mañana",
  "PMd-L": "Punta mediodía",
  "PT-L": "Punta tarde",
  "PMd-F": "Mediodía fin de semana",
  "PT-F": "Tarde fin de semana",
};

const signed = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero" });
const decimal = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
export const integer = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

function Verdict({ ok }: { ok: boolean }) {
  return <span className={ok ? "verdict ok" : "verdict fail"}>{ok ? "Cumple" : "No cumple"}</span>;
}

interface TableProps {
  periodos: Record<string, [number, number]>;
  criterios: ScenarioIndex["criterios"];
  metricas: Scenario["metricas"];
}

export function MetricsTable({ periodos, criterios, metricas: m }: TableProps) {
  const periods = Object.entries(periodos);
  const tope = Math.round(criterios.saturacion_max * 100);
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">Indicador</th>
          {periods.map(([name, [h0]]) => (
            <th key={name} scope="col">
              <button type="button" onClick={() => clock.setTime((h0 + 0.5) * 3600)} title={`Ir a las ${formatClock((h0 + 0.5) * 3600)}`}>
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
              <td key={name} className={over ? "bad" : undefined}>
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
              <td key={name} className={n ? "bad" : undefined}>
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

function Metrics({ index, scenario }: { index: ScenarioIndex; scenario: Scenario }) {
  const m = scenario.metricas;
  return (
    <div className="scenario-metrics">
      <p className="scenario-headline">
        {integer.format(m.viajes_auto_punta)} autos por hora en la punta del mall: IMIV {m.categoria_imiv}
      </p>
      <MetricsTable periodos={index.periodos} criterios={index.criterios} metricas={m} />
      <ul className="scenario-measures">
        {scenario.intervenciones
          .filter((i) => i.tipo !== "generador")
          .map((i, k) => (
            <li key={k}>{i.motivo ?? MEASURE_LABEL[i.tipo] ?? i.tipo}</li>
          ))}
      </ul>
    </div>
  );
}

const MEASURE_LABEL: Record<string, string> = {
  editar_tramo: "Una pista más en la caletera frente al mall",
  editar_semaforo: "Semáforo nuevo en el acceso",
  restringir_paso: "Paso restringido por las calles de la villa",
  reparto_modal: "Menos viajes en auto",
};

export function ScenarioPanel({ index, selectedId, onSelect, diff, onDiff }: Props) {
  const selected = index.escenarios.find((s) => s.id === selectedId) ?? index.escenarios[0];
  const isBase = !selected.archivo;
  return (
    <section className="scenarios panel" aria-labelledby="scenarios-title">
      <h2 id="scenarios-title">{index.proyecto}</h2>
      <div className="scenario-list" role="radiogroup" aria-label="Escenario">
        {index.escenarios.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={s.id === selected.id}
            className={s.id === selected.id ? "active" : undefined}
            onClick={() => onSelect(s.id)}
          >
            <span>{s.nombre}</span>
            {s.archivo && <Verdict ok={s.metricas.cumple} />}
          </button>
        ))}
      </div>
      <label className="diff-toggle">
        <input type="checkbox" checked={diff} disabled={isBase} onChange={(e) => onDiff(e.target.checked)} />
        Ver la diferencia con la situación sin mall
      </label>
      {isBase ? (
        <p className="scenario-hint">Elige un escenario con el mall para ver sus indicadores del IMIV.</p>
      ) : (
        <Metrics index={index} scenario={selected} />
      )}
      <details className="scenario-assumptions">
        <summary>Supuestos</summary>
        <ul>
          {index.supuestos.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
