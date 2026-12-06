import type { Rule, RuleStatus } from "../regulations";

const STATUS: Record<RuleStatus, { label: string; mark: string; cls: string }> = {
  falla: { label: "No cumple", mark: "✕", cls: "rule-falla" },
  tramite: { label: "Exige trámite", mark: "!", cls: "rule-tramite" },
  cumple: { label: "Cumple", mark: "✓", cls: "rule-cumple" },
  sin_dato: { label: "Sin evaluar", mark: "○", cls: "rule-sin-dato" },
};

const ORDER: RuleStatus[] = ["falla", "tramite", "cumple", "sin_dato"];

/** Normas que aplican al tipo de proyecto, con lo que no cumple primero. */
export function RegulationsPanel({ rules }: { rules: Rule[] }) {
  const counts = ORDER.map((estado) => ({ estado, n: rules.filter((r) => r.estado === estado).length })).filter((c) => c.n > 0);
  return (
    <section className="evaluation-section rules" aria-labelledby="rules-title">
      <h3 id="rules-title">Normas que aplican a este proyecto</h3>
      <div className="rules-bar" aria-hidden="true">
        {counts.map((c) => (
          <span key={c.estado} className={STATUS[c.estado].cls} style={{ flexGrow: c.n }} />
        ))}
      </div>
      <p className="rules-summary">
        {counts.map((c, i) => (
          <span key={c.estado} className={STATUS[c.estado].cls}>
            {i > 0 && " · "}
            <strong>{c.n}</strong> {STATUS[c.estado].label.toLowerCase()}
          </span>
        ))}
      </p>
      <ol className="rules-list">
        {rules.map((rule) => (
          <li key={rule.id} className={`rule ${STATUS[rule.estado].cls}`}>
            <span className="rule-mark" aria-hidden="true">
              {STATUS[rule.estado].mark}
            </span>
            <div>
              <p className="rule-name">
                {rule.nombre}
                <span className="rule-status">{STATUS[rule.estado].label}</span>
              </p>
              <p className="rule-detail">{rule.detalle}</p>
              {rule.falta && <p className="rule-missing">{rule.falta}</p>}
              <p className="rule-source">{rule.norma}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
