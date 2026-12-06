import type { Kpi, Permiso } from "../project";
import type { Rule } from "../regulations";
import { RULE_TO_VERDICT, StatusTag, type Verdict, VerdictCounts } from "./status";

/** Indicadores que Inercia no simula y la norma de la lista que ya habla de ellos. */
const KPI_TO_RULE: Record<string, string> = { emisiones: "aire", ruido: "ruido" };

const PERMISO_TO_SOURCE_NOTE: Record<Permiso["estado"], string | null> = {
  verificado: null,
  por_verificar: "por verificar",
  corregido: "leído por el asistente, revisar",
  sin_fuente: "sin fuente",
};

/** Siglas de organismos que la hoja escribe con su nombre. */
const ORGANISMO_TO_NAME: Record<string, string> = { SEREMITT: "SEREMI de Transportes" };

/** Id de la norma de impacto vial, que se lee en la página de Tránsito. */
export const TRAFFIC_RULE = "transito";

/**
 * Estado de cada norma en el vocabulario de la evaluación.
 *
 * Args:
 *   rules: normas evaluadas.
 *
 * Returns:
 *   Sus estados, en el mismo orden.
 */
export function ruleVerdicts(rules: Rule[]): Verdict[] {
  return rules.map((r) => RULE_TO_VERDICT[r.estado]);
}

function RuleRow({ rule, open, gap, onTraffic }: { rule: Rule; open: boolean; gap?: Kpi; onTraffic?: () => void }) {
  const verdict = RULE_TO_VERDICT[rule.estado];
  return (
    <li>
      <details className="disclosure rule-row" open={open}>
        <summary>
          <span className="rule-row-name">{rule.nombre}</span>
          <StatusTag verdict={verdict} />
        </summary>
        <div className="rule-row-body">
          <p>{rule.detalle}</p>
          {rule.falta && <p className="rule-missing">{rule.falta}</p>}
          {gap && (
            <p className="rule-missing">
              Inercia no lo simula: {gap.umbral} ({gap.norma}).
            </p>
          )}
          {rule.id === TRAFFIC_RULE && onTraffic && (
            <button type="button" className="link" onClick={onTraffic}>
              Ver los criterios de tránsito ›
            </button>
          )}
          <p className="rule-source">Fuente: {rule.norma}</p>
        </div>
      </details>
    </li>
  );
}

function GapRow({ kpi }: { kpi: Kpi }) {
  return (
    <li>
      <details className="disclosure rule-row">
        <summary>
          <span className="rule-row-name">{kpi.nombre}</span>
          <span className="rule-row-why">no la simula Inercia</span>
        </summary>
        <div className="rule-row-body">
          <p>Exigencia: {kpi.umbral}.</p>
          <p className="rule-source">Fuente: {kpi.norma}</p>
        </div>
      </details>
    </li>
  );
}

function PermitRow({ permiso }: { permiso: Permiso }) {
  const note = PERMISO_TO_SOURCE_NOTE[permiso.estado];
  return (
    <li>
      <details className="disclosure rule-row">
        <summary>
          <span className="rule-row-name">{permiso.resultado ?? permiso.nombre}</span>
          <span className="rule-row-why">{ORGANISMO_TO_NAME[permiso.organismo] ?? permiso.organismo}</span>
        </summary>
        <div className="rule-row-body">
          <p>{permiso.cuando}</p>
          {permiso.cita && (
            <p className="rule-quote">
              «{permiso.cita}» ({permiso.fuente})
            </p>
          )}
          {permiso.nota && <p className="rule-missing">{permiso.nota}</p>}
          <p className="rule-source">
            Fuente: {permiso.norma}
            {note && ` · ${note}`}
          </p>
        </div>
      </details>
    </li>
  );
}

interface Props {
  rules: Rule[];
  /** Permisos que vienen después; antes de simular no se conocen. */
  permisos?: Permiso[];
  /** Exigencias que el modelo no simula. */
  gaps?: Kpi[];
  /** Lleva a los criterios de tránsito desde la norma de impacto vial. */
  onTraffic?: () => void;
  /** Muestra el conteo de estados arriba; lo omite quien ya lo muestra en su resumen. */
  showCounts?: boolean;
}

/** Exigencias que el modelo no simula y que ninguna norma de la lista cubre: cuentan como sin evaluar. */
export function looseGaps(rules: Rule[], gaps: Kpi[]): Kpi[] {
  const ruleIds = new Set(rules.map((r) => r.id));
  return gaps.filter((k) => !ruleIds.has(KPI_TO_RULE[k.id]));
}

/**
 * Normas y permisos en una lista: lo que no cumple abierto, lo sin evaluar agrupado, lo que cumple plegado y los permisos al final.
 *
 * Args:
 *   rules: normas evaluadas.
 *   permisos: permisos que vienen después del IMIV.
 *   gaps: exigencias que el modelo no simula.
 *   onTraffic: abre los criterios de tránsito.
 *   showCounts: si muestra el conteo de estados arriba.
 *
 * Returns:
 *   La lista agrupada.
 */
export function NormasList({ rules, permisos = [], gaps = [], onTraffic, showCounts = true }: Props) {
  const byVerdict = (verdicts: Verdict[]) => rules.filter((r) => verdicts.includes(RULE_TO_VERDICT[r.estado]));
  const attention = byVerdict(["falla", "revisar"]);
  const unknown = byVerdict(["sin_evaluar"]);
  const passing = byVerdict(["cumple"]);
  const ruleIds = new Set(rules.map((r) => r.id));
  const ruleToGap = new Map(gaps.filter((k) => ruleIds.has(KPI_TO_RULE[k.id])).map((k) => [KPI_TO_RULE[k.id], k]));
  const loose = looseGaps(rules, gaps);
  const row = (rule: Rule, open: boolean) => (
    <RuleRow key={rule.id + rule.nombre} rule={rule} open={open} gap={ruleToGap.get(rule.id)} onTraffic={onTraffic} />
  );
  return (
    <div className="normas">
      {showCounts && (
        <p className="normas-counts">
          <VerdictCounts list={[...ruleVerdicts(rules), ...loose.map((): Verdict => "sin_evaluar")]} />
          {permisos.length > 0 && <span> · {permisos.length} permisos después del IMIV</span>}
        </p>
      )}
      {attention.length > 0 && <ul className="rule-rows">{attention.map((r) => row(r, true))}</ul>}
      {unknown.length + loose.length > 0 && (
        <details className="disclosure rule-group" open>
          <summary>
            <StatusTag verdict="sin_evaluar" label={`Próximamente (${unknown.length + loose.length})`} />
          </summary>
          <ul className="rule-rows">
            {unknown.map((r) => row(r, false))}
            {loose.map((k) => (
              <GapRow key={k.id} kpi={k} />
            ))}
          </ul>
        </details>
      )}
      {passing.length > 0 && (
        <details className="disclosure rule-group">
          <summary>
            <StatusTag verdict="cumple" label={`Cumplen (${passing.length})`} />
          </summary>
          <ul className="rule-rows">{passing.map((r) => row(r, false))}</ul>
        </details>
      )}
      {permisos.length > 0 && (
        <details className="disclosure rule-group">
          <summary>
            <span className="rule-group-plain">Permisos después del IMIV ({permisos.length})</span>
          </summary>
          <ul className="rule-rows">
            {permisos.map((p) => (
              <PermitRow key={p.nombre} permiso={p} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
