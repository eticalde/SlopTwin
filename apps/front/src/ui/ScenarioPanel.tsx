import type { Scenario, ScenarioIndex } from "../scenarios";

interface Props {
  index: ScenarioIndex;
  selectedId: string;
  onSelect: (id: string) => void;
  diff: boolean;
  onDiff: (diff: boolean) => void;
}

const MEASURE_LABEL: Record<string, string> = {
  editar_tramo: "Una pista más en la caletera frente al mall",
  editar_semaforo: "Semáforo nuevo en el acceso",
  restringir_paso: "Paso restringido por las calles de la villa",
  reparto_modal: "Menos viajes en auto",
};

export function Measures({ scenario }: { scenario: Scenario }) {
  const measures = scenario.intervenciones.filter((i) => i.tipo !== "generador");
  if (!measures.length) return null;
  return (
    <details className="results-section" open>
      <summary>Medidas de mitigación</summary>
      <ul className="measures">
        {measures.map((i, k) => (
          <li key={k}>{i.motivo ?? MEASURE_LABEL[i.tipo] ?? i.tipo}</li>
        ))}
      </ul>
    </details>
  );
}

function Verdict({ ok }: { ok: boolean }) {
  return <span className={ok ? "verdict ok" : "verdict fail"}>{ok ? "Cumple" : "No cumple"}</span>;
}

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
      {isBase && <p className="scenario-hint">Elige un escenario con el mall para ver sus indicadores del IMIV.</p>}
    </section>
  );
}
