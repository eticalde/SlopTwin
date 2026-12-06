import type { ReactNode } from "react";
import type { Rule } from "../regulations";
import type { Bienestar, Candidate, ProjectResult, Sweep } from "../project";
import type { Criteria, Metrics } from "../scenarios";
import { clock } from "../sim/clock";
import { decimal, integer, MetricsTable, PERIOD_LABEL, signed } from "./ResultsPanel";
import { SweepChart } from "./SweepChart";
import { ImivChecklist } from "./ImivChecklist";
import { ImivDraft } from "./ImivDraft";
import { Gauge, KpiCard } from "./KpiCard";
import { MovilidadSection } from "./movilidad/MovilidadSection";
import { AccessSplit } from "./movilidad/AccessSplit";
import { type EvaluationTab, EvaluationTabs, panelId, TAB_TO_MAP_STEP, tabId } from "./EvaluationTabs";
import { type MapStep, mapStep, MapStepButton, useSheetMap } from "./sheetMap";
import type { CapaMovilidad, Ocupacion } from "../movilidad";
import { Requirements } from "./ProjectPanel";
import { RegulationsPanel } from "./RegulationsPanel";

type Periodos = Record<string, [number, number]>;

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

// Secciones de la pestaña IMIV a las que salta su índice, con el estado del mapa de cada una.
const IMIV_INDEX: { id: string; label: string; step: MapStep }[] = [
  { id: "ev-criterios", label: "Criterios", step: "veredicto" },
  { id: "ev-normas", label: "Normas", step: "keep" },
  { id: "ev-checklist", label: "Checklist", step: "keep" },
  { id: "ev-borrador", label: "Borrador", step: "keep" },
  { id: "ev-base", label: "Situación base", step: "base" },
  { id: "ev-periodos", label: "Períodos", step: "keep" },
  { id: "ev-supuestos", label: "Supuestos", step: "keep" },
];

/** Lleva la hoja a una sección y le pasa el foco, para que el teclado siga desde ahí. */
function jumpTo(id: string) {
  const target = document.getElementById(id);
  if (!target) return;
  if (target instanceof HTMLDetailsElement) target.open = true;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  target.focus({ preventScroll: true });
}

function goTo(h0: number, reason: string) {
  clock.jump((h0 + 0.5) * 3600, reason);
}

function worst(periodos: Periodos, score: (name: string) => number) {
  const names = Object.keys(periodos);
  const name = names.reduce((a, b) => (score(b) > score(a) ? b : a), names[0]);
  return { name, label: (PERIOD_LABEL[name] ?? name).toLowerCase(), h0: periodos[name][0], h1: periodos[name][1] };
}

/**
 * Período en que el proyecto más sube el costo social de la red, el que decide el veredicto.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   El nombre del período en minúsculas y sus horas de inicio y fin.
 */
export function worstCostPeriod(result: ProjectResult) {
  return worst(result.periodos, (n) => result.metricas.periodos[n].costo_social_delta_pct);
}

function PeriodLink({ label, h0 }: { label: string; h0: number }) {
  return (
    <button type="button" className="link" onClick={() => goTo(h0, label)}>
      {label}
    </button>
  );
}

function TrafficCards({
  periodos,
  criterios,
  metricas: m,
  group,
}: {
  periodos: Periodos;
  criterios: Criteria;
  metricas: Metrics;
  group: "criteria" | "reference";
}) {
  const tope = Math.round(criterios.saturacion_max * 100);
  const cost = worst(periodos, (n) => m.periodos[n].costo_social_delta_pct);
  const costValue = m.periodos[cost.name].costo_social_delta_pct;
  const sat = worst(periodos, (n) => m.periodos[n].arcos_sobre_85.length * 10 + m.periodos[n].saturacion_max);
  const satP = m.periodos[sat.name];
  const fallas = satP.arcos_sobre_85;
  const nombres = [...new Set(fallas.map((f) => f.nombre).filter(Boolean))];
  const local = worst(periodos, (n) => m.periodos[n].pct_local);
  const localValue = m.periodos[local.name].pct_local;
  const vel = worst(periodos, (n) => {
    const v = m.periodos[n].vel_corredores;
    return v.base !== null && v.con_proyecto !== null ? v.base - v.con_proyecto : -Infinity;
  });
  const v = m.periodos[vel.name].vel_corredores;
  const imiv = m.viajes_auto_punta >= 20;

  if (group === "criteria") {
    return (
      <>
        <KpiCard
          title="Costo social de la red"
          status={costValue <= criterios.costo_social_max_pct ? "ok" : "fail"}
          value={signed.format(costValue)}
          unit="%"
          gauge={<Gauge value={costValue} max={criterios.costo_social_max_pct * 1.6} limit={criterios.costo_social_max_pct} />}
        >
          Peor en la <PeriodLink label={cost.label} h0={cost.h0} />. El máximo es {criterios.costo_social_max_pct} %.
        </KpiCard>
        <KpiCard
          title={`Tramos sobre el ${tope} %`}
          status={fallas.length ? "fail" : "ok"}
          value={fallas.length}
          unit={fallas.length === 1 ? "tramo" : "tramos"}
          gauge={<Gauge value={satP.saturacion_max * 100} max={110} limit={tope} />}
        >
          {fallas.length ? (
            <>
              {nombres.slice(0, 2).join(" y ")}
              {nombres.length > 2 && ` y ${nombres.length - 2} más`}, en la <PeriodLink label={sat.label} h0={sat.h0} />. La
              calle más cargada queda al {integer.format(satP.saturacion_max * 100)} %.
            </>
          ) : (
            <>La calle más cargada queda al {integer.format(satP.saturacion_max * 100)} % de su capacidad.</>
          )}
        </KpiCard>
      </>
    );
  }

  return (
    <>
      <KpiCard
        title="Autos en su hora punta"
        status="info"
        value={integer.format(m.viajes_auto_punta)}
        unit="autos/h"
      >
        {imiv ? (
          <>
            Le corresponde un <strong>IMIV {m.categoria_imiv.toLowerCase()}</strong>.
          </>
        ) : (
          "Menos de 20 autos por hora: no requiere IMIV."
        )}
      </KpiCard>
      <KpiCard
        title="Autos por calles locales"
        status="info"
        value={decimal.format(localValue)}
        unit="%"
        gauge={<Gauge value={localValue} max={100} />}
      >
        De los autos del proyecto, en la <PeriodLink label={local.label} h0={local.h0} />.
      </KpiCard>
      {v.con_proyecto !== null && (
        <KpiCard
          title="Velocidad en los corredores"
          status="info"
          value={integer.format(v.con_proyecto)}
          unit="km/h"
        >
          Independencia y Vespucio
          {v.base !== null && Math.round(v.base) !== Math.round(v.con_proyecto)
            ? `, antes ${integer.format(v.base)} km/h`
            : ", igual que sin proyecto"}
          , en la <PeriodLink label={vel.label} h0={vel.h0} />.
        </KpiCard>
      )}
    </>
  );
}

function BienestarCards({ bienestar }: { bienestar: Bienestar }) {
  return (
    <>
      {bienestar.kpis.map((k) => {
        const fmt = (n: number) => number.format(n);
        const unit = k.unidad === "%" ? "%" : k.unidad;
        return (
          <KpiCard key={k.id} title={k.nombre} status="info" value={fmt(k.despues)} unit={unit}>
            {k.antes !== null && k.antes !== 0 && <>Antes {fmt(k.antes)} {unit}. </>}
            Meta: {k.meta}.
          </KpiCard>
        );
      })}
    </>
  );
}

function verdictReason(result: ProjectResult) {
  const { metricas: m, criterios, periodos } = result;
  const cost = worst(periodos, (n) => m.periodos[n].costo_social_delta_pct);
  const costFail = m.periodos[cost.name].costo_social_delta_pct > criterios.costo_social_max_pct;
  const sat = worst(periodos, (n) => m.periodos[n].arcos_sobre_85.length);
  const n = m.periodos[sat.name].arcos_sobre_85.length;
  const tope = Math.round(criterios.saturacion_max * 100);
  const reasons = [
    costFail && `el costo social de la red sube más de ${criterios.costo_social_max_pct} %`,
    n > 0 && `${n === 1 ? "un tramo pasa" : `${n} tramos pasan`} el ${tope} % de saturación`,
  ].filter(Boolean);
  if (!reasons.length) return "Pasa los dos criterios del DS 30: costo social de la red y saturación de tramos.";
  const text = `${reasons.join(" y ")} con el proyecto.`;
  return text[0].toUpperCase() + text.slice(1);
}

/** Normas que no cumple el proyecto, en una línea que nombra las primeras. */
function failingLine(rules: Rule[]) {
  const failing = rules.filter((r) => r.estado === "falla");
  if (!failing.length) return null;
  const names = failing.slice(0, 2).map((r) => r.nombre);
  const more = failing.length > 2 ? ` y ${failing.length - 2} más` : "";
  return `${failing.length === 1 ? "1 norma no cumple" : `${failing.length} normas no cumplen`}: ${names.join(", ")}${more}`;
}

interface Props {
  title: string;
  subtitle: string;
  result: ProjectResult | null;
  loading: boolean;
  error: string | null;
  capa: CapaMovilidad | null;
  onCapa: (capa: CapaMovilidad | null, tramo?: string) => void;
  ocupacion: Ocupacion;
  onOcupacion: (ocupacion: Ocupacion) => void;
  tab: EvaluationTab;
  onTab: (tab: EvaluationTab) => void;
  fields: ReactNode;
  imiv?: ReactNode;
  /** La comparación de accesos, con su tabla y su estimación de peajes. */
  accesos?: ReactNode;
  /** Normas evaluadas con el resultado. */
  rules: Rule[] | null;
  /** Si la hoja está ancha; el botón «Ampliar» la cambia. */
  wide: boolean;
  onWide: () => void;
  sweep: Sweep | null;
  sweeping: boolean;
  onSweep: () => void;
  onPickCombination: (superficie: number, acceso: string) => void;
  optimizer: ReactNode;
  /** La opción del optimizador que está en uso en el mapa, para el borrador del IMIV. */
  opcion: Candidate | null;
  onRedraw: () => void;
  onClose: () => void;
  /** Abre la ficha breve; solo se muestra con un resultado. */
  onFicha?: () => void;
}

/**
 * Evaluación del proyecto simulado: veredicto, pestañas IMIV, Movilidad y Ajustar.
 *
 * Args:
 *   props: resultado de la simulación, estado de la vista y acciones de la evaluación.
 *
 * Returns:
 *   La evaluación, que vive dentro de la hoja.
 */
export function EvaluationPane(props: Props) {
  const { result, loading, error } = props;
  const { reach } = useSheetMap();
  const tabStep = TAB_TO_MAP_STEP[props.tab];
  const publico = result?.promotor === "publico";
  const verdict = result && (publico ? (result.metricas.cumple ? "Suma" : "Resta") : result.metricas.cumple ? "Cumple" : "No cumple");
  const failing = props.rules ? failingLine(props.rules) : null;
  const showRules = () => {
    props.onTab("imiv");
    window.requestAnimationFrame(() => jumpTo("ev-normas"));
  };

  return (
    <article className="evaluation" aria-labelledby="evaluation-title" aria-busy={loading}>
      <div className="evaluation-summary" {...mapStep(tabStep)}>
        <header className="evaluation-head">
          <div>
            <p className="evaluation-kicker">Evaluación del proyecto</p>
            <h2 id="evaluation-title" tabIndex={-1}>
              {props.title}
            </h2>
            <p className="evaluation-sub">{props.subtitle}</p>
          </div>
          <button type="button" className="close" onClick={props.onClose} aria-label="Cerrar la evaluación">
            ×
          </button>
        </header>
        <div className="evaluation-actions">
          <button type="button" className="secondary" onClick={props.onRedraw}>
            Otro terreno
          </button>
          {result && props.onFicha && (
            <button type="button" className="secondary" onClick={props.onFicha}>
              Ficha breve
            </button>
          )}
          <button type="button" className="secondary sheet-widen" aria-pressed={props.wide} onClick={props.onWide}>
            {props.wide ? "Reducir" : "Ampliar"}
          </button>
          {result && <MapStepButton step={tabStep} label="la evaluación" />}
        </div>

        {error && (
          <p className="scenario-error" role="alert">
            {error}
          </p>
        )}

        {result && (
          <section className={result.metricas.cumple ? "verdict-hero ok" : "verdict-hero fail"} aria-label="Veredicto">
            <div className="verdict-line">
              <span key={verdict} className={result.metricas.cumple ? "verdict big ok" : "verdict big fail"}>
                {verdict}
              </span>
              <span className="verdict-scope">Criterios de tránsito DS 30</span>
            </div>
            <p>{verdictReason(result)}</p>
            {failing && (
              <p className="verdict-rules">
                <span className="verdict-rules-mark" aria-hidden="true">
                  ✕
                </span>
                {failing}
                <button type="button" className="link" onClick={showRules}>
                  Ver normas
                </button>
              </p>
            )}
          </section>
        )}
      </div>

      {!result ? (
        <div className="evaluation-loading" role="status">
          <p>Simulando el tránsito con el proyecto…</p>
          <div className="kpi-grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="kpi kpi-skeleton" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="evaluation-nav">
            <EvaluationTabs tab={props.tab} onTab={props.onTab} />
            {props.tab === "imiv" && (
              <nav className="evaluation-index" aria-label="Secciones de IMIV">
                {IMIV_INDEX.filter((item) => item.id !== "ev-borrador" || result.metricas.viajes_auto_punta >= 20)
                  .filter((item) => item.id !== "ev-base" || props.imiv)
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        reach(item.step);
                        jumpTo(item.id);
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
              </nav>
            )}
          </div>

          <div id={panelId(props.tab)} role="tabpanel" aria-labelledby={tabId(props.tab)} className="evaluation-panel">
            {props.tab === "imiv" && (
              <>
                <div id="ev-criterios" className="kpi-grid kpi-criteria ev-anchor" tabIndex={-1} {...mapStep("veredicto")}>
                  <TrafficCards group="criteria" periodos={result.periodos} criterios={result.criterios} metricas={result.metricas} />
                </div>
                <div className="kpi-grid kpi-reference">
                  {result.bienestar && <BienestarCards bienestar={result.bienestar} />}
                  <TrafficCards group="reference" periodos={result.periodos} criterios={result.criterios} metricas={result.metricas} />
                </div>
                {result.bienestar && result.bienestar.ganan_acceso.length > 0 && (
                  <p className="scenario-hint">
                    <span className="chip verde" aria-hidden="true" /> En el mapa, los edificios que ganan un área verde a{" "}
                    {result.bienestar.radio_m} m o menos. La franja verde es el alcance de {result.bienestar.radio_m} m.
                  </p>
                )}

                {props.rules && (
                  <div id="ev-normas" className="ev-anchor" tabIndex={-1} {...mapStep("keep")}>
                    <RegulationsPanel rules={props.rules} />
                  </div>
                )}

                <div id="ev-checklist" className="ev-anchor" tabIndex={-1} {...mapStep("keep")}>
                  <ImivChecklist result={result} />
                </div>
                {result.metricas.viajes_auto_punta >= 20 && (
                  <div id="ev-borrador" className="ev-anchor" tabIndex={-1} {...mapStep("keep")}>
                    <ImivDraft result={result} opcion={props.opcion} />
                  </div>
                )}

                {props.imiv && (
                  <div id="ev-base" className="ev-anchor" tabIndex={-1}>
                    {props.imiv}
                  </div>
                )}

                <section id="ev-periodos" className="evaluation-section ev-anchor" tabIndex={-1} {...mapStep("keep")}>
                  <h3>Por período</h3>
                  <div className="scenario-metrics">
                    <MetricsTable periodos={result.periodos} criterios={result.criterios} metricas={result.metricas} />
                  </div>
                </section>

                <Requirements result={result} />

                <details id="ev-supuestos" className="results-section ev-anchor" tabIndex={-1} {...mapStep("keep")}>
                  <summary>Supuestos</summary>
                  <ul className="assumptions">
                    {result.supuestos.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </details>
              </>
            )}

            {props.tab === "accesos" && props.accesos && (
              <section className="evaluation-section first">
                <h3>Accesos</h3>
                {props.accesos}
              </section>
            )}

            {props.tab === "movilidad" &&
              (result.movilidad ? (
                <MovilidadSection
                  result={result}
                  ocupacion={props.ocupacion}
                  onOcupacion={props.onOcupacion}
                  capa={props.capa}
                  onCapa={props.onCapa}
                />
              ) : (
                // Un servidor del modelo anterior a los indicadores no los entrega; mejor avisar que botar la app.
                <p className="scenario-error" role="alert">
                  El servidor del modelo no entregó los indicadores de movilidad. Reinícialo y vuelve a simular.
                </p>
              ))}

            {props.tab === "ajustar" && (
              <>
                <section className="evaluation-section first">
                  <h3>Ajustar el proyecto</h3>
                  <p className="scenario-hint">Cada cambio vuelve a simular.</p>
                  <div className="evaluation-fields">{props.fields}</div>
                </section>

                {result.tipo !== "parque" && (
                  <section className="evaluation-section">
                    <h3>Cuánto proyecto cabe</h3>
                    {props.sweep ? (
                      <>
                        <SweepChart sweep={props.sweep} current={result.caracteristicas.superficie_m2} onPick={props.onPickCombination} />
                        <AccessSplit sweep={props.sweep} superficie={result.caracteristicas.superficie_m2} />
                      </>
                    ) : (
                      <>
                        <p className="scenario-hint">
                          Prueba seis tamaños con las tres calles de acceso más cercanas y mira con cuál cabe más proyecto.
                        </p>
                        <button type="button" className="secondary" disabled={props.sweeping} onClick={props.onSweep}>
                          {props.sweeping ? "Probando combinaciones…" : "Probar tamaños y accesos"}
                        </button>
                      </>
                    )}
                  </section>
                )}

                {result.tipo !== "parque" && (
                  <section className="evaluation-section">
                    <h3>Cómo hacer que cumpla</h3>
                    {props.optimizer}
                  </section>
                )}
              </>
            )}
          </div>
        </>
      )}
    </article>
  );
}
