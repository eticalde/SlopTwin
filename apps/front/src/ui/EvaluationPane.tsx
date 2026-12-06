import { type ReactNode, useLayoutEffect, useRef } from "react";
import type { Rule } from "../regulations";
import type { Bienestar, Candidate, ProjectResult, Sweep } from "../project";
import type { CapaMovilidad, Ocupacion } from "../movilidad";
import { decimal, integer, PERIOD_LABEL, signed } from "./ResultsPanel";
import { SweepChart } from "./SweepChart";
import { IMIV_MIN_TRIPS, ImivChecklist, requiresImiv } from "./ImivChecklist";
import { ImivDraft } from "./ImivDraft";
import { KpiCard } from "./KpiCard";
import { MovilidadSection, readBarrio } from "./movilidad/MovilidadSection";
import { OcupacionFields } from "./movilidad/DelayBreakdown";
import { AccessSplit } from "./movilidad/AccessSplit";
import { mapStep, MapStepButton } from "./sheetMap";
import { NormasList, ruleVerdicts } from "./NormasList";
import type { ImivVariant, NearbyCounts } from "./ImivSection";
import { TransitoPage } from "./TransitoPage";
import { type PageId, PAGE_TO_MAP_STEP, PAGE_TO_TITLE, ROOT_MAP_STEP, ROOT_TITLE } from "./pages";
import { StatusTag, type Verdict, VerdictCounts, worstOf } from "./status";
import { answerSentence, periodLabel, trafficFigures, worstCostPeriod } from "./verdict";
import { type Blocker, type ReadinessPoint, readinessBlockers, readinessPoints } from "./readiness";
import { ReadinessMini, ReadinessSummary } from "./ReadinessSummary";

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

// Códigos que el modelo deja en sus supuestos y la hoja escribe en palabras.
const PERIOD_CODE = /\b(PMd|PM|PT)-(L|F)\b/g;
const ACRONYM_TO_WORDS: Record<string, string> = { OGUC: "Ordenanza de Urbanismo" };

/** Páginas del riel que queda junto a la página abierta con la hoja ancha, en el orden del resumen. */
const RAIL_PAGES: PageId[] = ["transito", "beneficio", "barrio", "normas", "tramite", "aprobados", "calculo", "ajustar"];

function plainWords(text: string) {
  const withPeriods = text.replace(PERIOD_CODE, (code) => periodLabel(code));
  return Object.entries(ACRONYM_TO_WORDS).reduce((acc, [code, words]) => acc.split(code).join(words), withPeriods);
}

/** Menú «⋯» con las acciones que no son parte de la lectura: otro terreno y el ancho de la hoja. */
function MoreMenu({ wide, onWide, onRedraw }: { wide: boolean; onWide: () => void; onRedraw: () => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const run = (action: () => void) => () => {
    if (ref.current) ref.current.open = false;
    action();
  };
  return (
    <details ref={ref} className="more-menu">
      <summary aria-label="Más acciones" title="Más acciones">
        <span aria-hidden="true">⋯</span>
      </summary>
      <div className="more-menu-list">
        <button type="button" onClick={run(onRedraw)}>
          Otro terreno
        </button>
        <button type="button" className="sheet-widen" aria-pressed={wide} onClick={run(onWide)}>
          {wide ? "Reducir la hoja" : "Ampliar la hoja"}
        </button>
      </div>
    </details>
  );
}

interface ScoreRowProps {
  page: PageId;
  title: string;
  status: ReactNode;
  lines: ReactNode[];
  onOpen: (page: PageId) => void;
  /** Lo que va bajo el título en lugar de las líneas de texto, como la barra del trámite. */
  children?: ReactNode;
}

/** Fila del resumen: categoría, estado y su dato clave; abre la página de la categoría. */
function ScoreRow({ page, title, status, lines, onOpen, children }: ScoreRowProps) {
  return (
    <button type="button" className="score-row" data-opens={page} onClick={() => onOpen(page)}>
      <span className="score-head">
        <span className="score-title">{title}</span>
        <span className="score-status">{status}</span>
      </span>
      {lines.map((line, i) => (
        <span key={i} className="score-line">
          {line}
        </span>
      ))}
      {children}
      <span className="score-chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** Fila corta del resumen, para lo que acompaña a las categorías. */
function SummaryRow({ page, title, value, onOpen }: { page: PageId; title: string; value: string; onOpen: (page: PageId) => void }) {
  return (
    <button type="button" className="summary-row" data-opens={page} onClick={() => onOpen(page)}>
      <span className="summary-row-title">{title}</span>
      <span className="summary-row-value">{value}</span>
      <span className="score-chevron" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** El tránsito en el vocabulario de la hoja; solo su píldora lleva la clase `verdict`. */
function TrafficPill({ result }: { result: ProjectResult }) {
  const ok = result.metricas.cumple;
  return (
    <span className={ok ? "status-tag status-cumple" : "status-tag status-falla"}>
      <span className="status-mark" aria-hidden="true">
        {ok ? "✓" : "✕"}
      </span>
      <span className={ok ? "verdict ok" : "verdict fail"}>{ok ? "Cumple" : "No cumple"}</span>
    </span>
  );
}

function BienestarCards({ bienestar }: { bienestar: Bienestar }) {
  return (
    <div className="kpi-grid">
      {bienestar.kpis.map((k) => {
        const unit = k.unidad === "%" ? "%" : k.unidad;
        return (
          <KpiCard key={k.id} title={k.nombre} status="info" value={number.format(k.despues)} unit={unit}>
            {k.antes !== null && k.antes !== 0 && (
              <>
                Antes {number.format(k.antes)} {unit}.{" "}
              </>
            )}
            Meta: {k.meta}.
          </KpiCard>
        );
      })}
    </div>
  );
}

interface RootProps {
  result: ProjectResult;
  rules: Rule[];
  ocupacion: Ocupacion;
  imivParts: string[] | null;
  /** Los 8 puntos para ingresar el IMIV, que la fila del trámite resume. */
  points: ReadinessPoint[];
  onOpen: (page: PageId) => void;
}

/** Resumen en una pantalla: la respuesta y una fila por categoría, cada una con su estado y su dato clave. */
function Root({ result, rules, ocupacion, imivParts, points, onOpen }: RootProps) {
  const m = result.metricas;
  const traffic = trafficFigures(result);
  const barrio = result.movilidad ? readBarrio(result.movilidad, ocupacion, result.overlay.bin_s) : null;
  const verdicts = ruleVerdicts(rules);
  const rulesWorst = worstOf(verdicts);
  const failingRules = rules.filter((r) => r.estado === "falla").map((r) => r.nombre);
  const tone = worstOf([m.cumple ? "cumple" : "falla", rulesWorst ?? "cumple", barrio?.toReview ? "revisar" : "cumple"] as Verdict[]);
  const requires = requiresImiv(result);
  const goals = result.bienestar?.kpis.slice(0, 2) ?? [];

  return (
    <div className="evaluation-root" {...mapStep(ROOT_MAP_STEP)}>
      <p className="answer">{answerSentence(result, rules, barrio?.toReview ?? 0)}</p>
      <section className={`verdict-hero tone-${tone}`} aria-label="Resultado por categoría">
        <ScoreRow
          page="transito"
          title="Tránsito · DS 30"
          status={<TrafficPill result={result} />}
          lines={[
            `Demora total ${signed.format(traffic.costPct)} % (máx. ${traffic.costLimitPct} %)`,
            `${traffic.atLimit} ${traffic.atLimit === 1 ? "cuadra" : "cuadras"} al límite · peor en ${traffic.costPeriod.label}`,
          ]}
          onOpen={onOpen}
        />
        {result.bienestar && (
          <ScoreRow
            page="beneficio"
            title="Beneficio público"
            status={<span className="score-plain">Frente a sus metas</span>}
            lines={goals.map((k) => `${k.nombre}: ${number.format(k.despues)} ${k.unidad} (meta ${k.meta})`)}
            onOpen={onOpen}
          />
        )}
        {barrio && (
          <ScoreRow
            page="barrio"
            title="Barrio"
            status={
              barrio.toReview ? (
                <StatusTag verdict="revisar" />
              ) : (
                <span className="score-plain">Sin puntos a revisar</span>
              )
            }
            lines={[barrio.headline]}
            onOpen={onOpen}
          />
        )}
        <ScoreRow
          page="normas"
          title="Normas y permisos"
          status={rulesWorst && <StatusTag verdict={rulesWorst} />}
          lines={[
            <>
              {failingRules.length > 0 && `${failingRules.join(", ")} · `}
              <VerdictCounts list={verdicts.filter((v) => v !== "falla")} />
            </>,
            ...(result.permisos.length ? [`${result.permisos.length} permisos después del IMIV`] : []),
          ]}
          onOpen={onOpen}
        />
        {requires ? (
          <ScoreRow
            page="tramite"
            title="Trámite IMIV"
            status={<span className="score-plain">IMIV {m.categoria_imiv.toLowerCase()}</span>}
            lines={[]}
            onOpen={onOpen}
          >
            <ReadinessMini points={points} />
          </ScoreRow>
        ) : (
          <div className="score-row static">
            <span className="score-head">
              <span className="score-title">Trámite IMIV</span>
              <span className="score-status">
                <span className="score-plain">No requiere IMIV</span>
              </span>
            </span>
            <span className="score-line">Menos de {IMIV_MIN_TRIPS} autos por hora en su punta.</span>
          </div>
        )}
      </section>
      <div className="summary-rows">
        {requires && imivParts && (
          <SummaryRow page="aprobados" title="Proyectos aprobados cerca" value={`${imivParts[0]} · ${imivParts[2]}`} onOpen={onOpen} />
        )}
        <SummaryRow page="calculo" title="Cómo se calculó" value={`${result.supuestos.length} supuestos`} onOpen={onOpen} />
      </div>
    </div>
  );
}

function Deltas({ result, previous }: { result: ProjectResult; previous: ProjectResult }) {
  const peakCost = (r: ProjectResult) => r.metricas.periodos[worstCostPeriod(r).name]?.costo_social_delta_pct ?? 0;
  const atLimit = (r: ProjectResult) => Math.max(...Object.values(r.metricas.periodos).map((p) => p.arcos_sobre_85.length));
  const rows = [
    { label: "Demora total en la zona", now: `${signed.format(peakCost(result))} %`, before: `${signed.format(peakCost(previous))} %` },
    { label: "Cuadras al límite", now: String(atLimit(result)), before: String(atLimit(previous)) },
    {
      label: "Autos en su hora punta",
      now: `${integer.format(result.metricas.viajes_auto_punta)} autos/h`,
      before: `${integer.format(previous.metricas.viajes_auto_punta)} autos/h`,
    },
    { label: "Tránsito", now: result.metricas.cumple ? "Cumple" : "No cumple", before: previous.metricas.cumple ? "Cumple" : "No cumple" },
  ];
  return (
    <dl className="delta-list">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>
            <strong>{r.now}</strong>
            <small>{r.now === r.before ? "igual" : `antes ${r.before}`}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

interface AjustarProps {
  result: ProjectResult;
  previous: ProjectResult | null;
  fields: ReactNode;
  imiv: ((variant: ImivVariant) => ReactNode) | null;
  ocupacion: Ocupacion;
  onOcupacion: (ocupacion: Ocupacion) => void;
  sweep: Sweep | null;
  sweeping: boolean;
  onSweep: () => void;
  onPickCombination: (superficie: number, acceso: string) => void;
  optimizer: ReactNode;
}

/** Todo lo que cambia la simulación: el proyecto, los proyectos sumados, la ocupación, el barrido y el optimizador. */
function AjustarPage(props: AjustarProps) {
  const { result } = props;
  const park = result.tipo === "parque";
  return (
    <>
      {props.previous && (
        <section className="page-section">
          <h3 className="page-subhead">Cambio con el último ajuste</h3>
          <Deltas result={result} previous={props.previous} />
        </section>
      )}
      <section className="page-section">
        <h3 className="page-subhead">Proyecto</h3>
        <p className="scenario-hint">Cada cambio vuelve a simular. La entrada y la salida de autos, los semáforos y las calles nuevas se marcan en la barra de accesos y obras, sobre el mapa.</p>
        <div className="evaluation-fields">{props.fields}</div>
      </section>
      {props.imiv && requiresImiv(result) && (
        <section className="page-section">
          <h3 className="page-subhead">Proyectos aprobados en la simulación</h3>
          {props.imiv("sum")}
        </section>
      )}
      {result.movilidad && (
        <section className="page-section">
          <h3 className="page-subhead">Ocupación de autos y buses</h3>
          <p className="scenario-hint">Pasa el tiempo perdido en el barrio a horas de personas. No tiene fuente oficial urbana.</p>
          <OcupacionFields ocupacion={props.ocupacion} onOcupacion={props.onOcupacion} />
        </section>
      )}
      {!park && (
        <section className="page-section">
          <h3 className="page-subhead">Cuánto proyecto cabe</h3>
          {props.sweep ? (
            <>
              <SweepChart sweep={props.sweep} current={result.caracteristicas.superficie_m2} onPick={props.onPickCombination} />
              <AccessSplit sweep={props.sweep} superficie={result.caracteristicas.superficie_m2} />
            </>
          ) : (
            <>
              <p className="scenario-hint">Prueba seis tamaños con las tres calles de acceso más cercanas y mira con cuál cabe más proyecto.</p>
              <button type="button" className="secondary" disabled={props.sweeping} onClick={props.onSweep}>
                {props.sweeping ? "Probando combinaciones…" : "Probar tamaños y accesos"}
              </button>
            </>
          )}
        </section>
      )}
      {!park && (
        <section className="page-section">
          <h3 className="page-subhead">{result.metricas.cumple ? "Opciones con menos obras" : "Cómo hacer que cumpla"}</h3>
          {props.optimizer}
        </section>
      )}
    </>
  );
}

/** Con qué datos y supuestos se calculó, y lo que el modelo no simula. */
function CalculoPage({ result, onNormas }: { result: ProjectResult; onNormas: () => void }) {
  const gaps = result.kpis.filter((k) => !k.simulable);
  const periods = Object.entries(result.periodos);
  return (
    <>
      <dl className="summary-list">
        <div>
          <dt>Zona estudiada</dt>
          <dd>{integer.format(result.metricas.tramos_area)} cuadras alrededor del proyecto</dd>
        </div>
        <div>
          <dt>Períodos simulados</dt>
          <dd>{periods.map(([name, [h0, h1]]) => `${PERIOD_LABEL[name] ?? name}, de ${h0} a ${h1} h`).join("; ")}</dd>
        </div>
        {result.base_viajes && (
          <div>
            <dt>Tasa de viajes</dt>
            <dd>
              {decimal.format(result.base_viajes.tasa_veh_h_100m2)} autos por hora cada 100 m² construidos, al{" "}
              {integer.format(result.base_viajes.factor_auto * 100)} %
            </dd>
          </div>
        )}
      </dl>
      <h3 className="page-subhead">Supuestos</h3>
      <ul className="assumptions">
        {result.supuestos.map((s) => (
          <li key={s}>{plainWords(s)}</li>
        ))}
      </ul>
      {gaps.length > 0 && (
        <>
          <h3 className="page-subhead">Lo que el modelo no simula</h3>
          <ul className="assumptions">
            {gaps.map((k) => (
              <li key={k.id}>{k.nombre}</li>
            ))}
          </ul>
          <button type="button" className="link" onClick={onNormas}>
            Ver cómo quedan en Normas y permisos ›
          </button>
        </>
      )}
      <p className="page-note">El mapa muestra las estaciones de conteo con que se calibró el tránsito de hoy.</p>
    </>
  );
}

/**
 * Pie fijo del resumen: el borrador del IMIV, si corresponde, y la entrada a Ajustar.
 *
 * Args:
 *   result: el resultado de la simulación.
 *   opcion: la opción del optimizador en uso, para el borrador.
 *   onAdjust: abre la página Ajustar.
 *
 * Returns:
 *   Los dos botones.
 */
export function EvaluationFooter({ result, opcion, onAdjust }: { result: ProjectResult; opcion: Candidate | null; onAdjust: () => void }) {
  return (
    <div className="evaluation-footer">
      {requiresImiv(result) && <ImivDraft result={result} opcion={opcion} />}
      <button type="button" className="primary" data-opens="ajustar" onClick={onAdjust}>
        Ajustar<span className="footer-long"> proyecto</span> ›
      </button>
    </div>
  );
}

interface Props {
  title: string;
  subtitle: string;
  result: ProjectResult | null;
  /** El resultado anterior, para mostrar qué cambió con el último ajuste. */
  previous: ProjectResult | null;
  loading: boolean;
  error: string | null;
  /** Páginas abiertas sobre el resumen, de abajo hacia arriba. */
  stack: PageId[];
  onPush: (page: PageId) => void;
  onBack: () => void;
  /** Con la hoja ancha, el riel abre una página en lugar de la pila. */
  onRail: (page: PageId) => void;
  capa: CapaMovilidad | null;
  onCapa: (capa: CapaMovilidad | null, tramo?: string) => void;
  ocupacion: Ocupacion;
  onOcupacion: (ocupacion: Ocupacion) => void;
  fields: ReactNode;
  /** Informes aprobados cerca; null si no hay terreno. */
  imiv: ((variant: ImivVariant) => ReactNode) | null;
  /** Resumen de los informes cercanos: encontrados, sumables, sumados y rechazados. */
  imivParts: string[] | null;
  /** Informes cercanos contados; null si no hay terreno. */
  nearby: NearbyCounts | null;
  /** Semáforos y calles dibujados como obras del proyecto. */
  worksCount: number;
  /** Normas evaluadas con el resultado. */
  rules: Rule[] | null;
  /** Detalle de lo elegido en el mapa, que se abre como una página más. */
  selectionDetail: ReactNode;
  /** Si la hoja está ancha; «Ampliar la hoja» la cambia. */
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
}

interface Readiness {
  points: ReadinessPoint[];
  blockers: Blocker[];
}

/** Contenido de una página de la pila. */
function PageBody({ page, props, result, readiness }: { page: PageId; props: Props; result: ProjectResult; readiness: Readiness }) {
  switch (page) {
    case "transito":
      return <TransitoPage result={result} onTramite={() => props.onPush("tramite")} />;
    case "barrio":
      return result.movilidad ? (
        <MovilidadSection
          result={result}
          ocupacion={props.ocupacion}
          onChangeOcupacion={() => props.onPush("ajustar")}
          capa={props.capa}
          onCapa={props.onCapa}
        />
      ) : (
        // Un servidor del modelo anterior a los indicadores no los entrega; mejor avisar que botar la app.
        <p className="scenario-error" role="alert">
          El servidor del modelo no entregó los indicadores de movilidad. Reinícialo y vuelve a simular.
        </p>
      );
    case "normas":
      return (
        <NormasList
          rules={props.rules ?? []}
          permisos={result.permisos}
          gaps={result.kpis.filter((k) => !k.simulable)}
          onTraffic={() => props.onPush("transito")}
        />
      );
    case "tramite":
      return (
        <>
          <ReadinessSummary points={readiness.points} blockers={readiness.blockers} trafficOk={result.metricas.cumple} onPage={props.onPush} />
          <ImivChecklist result={result} />
          {requiresImiv(result) && (
            <div className="page-actions">
              <ImivDraft result={result} opcion={props.opcion} />
            </div>
          )}
          {requiresImiv(result) && props.imiv && props.imivParts && (
            <div className="summary-rows">
              <SummaryRow page="aprobados" title="Proyectos aprobados cerca" value={props.imivParts.join(" · ")} onOpen={props.onPush} />
            </div>
          )}
        </>
      );
    case "aprobados":
      return props.imiv?.("studies") ?? null;
    case "ajustar":
      return (
        <AjustarPage
          result={result}
          previous={props.previous}
          fields={props.fields}
          imiv={props.imiv}
          ocupacion={props.ocupacion}
          onOcupacion={props.onOcupacion}
          sweep={props.sweep}
          sweeping={props.sweeping}
          onSweep={props.onSweep}
          onPickCombination={props.onPickCombination}
          optimizer={props.optimizer}
        />
      );
    case "calculo":
      return <CalculoPage result={result} onNormas={() => props.onPush("normas")} />;
    case "beneficio":
      return result.bienestar ? (
        <>
          <BienestarCards bienestar={result.bienestar} />
          {result.bienestar.ganan_acceso.length > 0 && (
            <p className="scenario-hint">
              <span className="chip verde" aria-hidden="true" /> En el mapa, los edificios que ganan un área verde a {result.bienestar.radio_m} m o
              menos. La franja verde es el alcance de {result.bienestar.radio_m} m.
            </p>
          )}
        </>
      ) : null;
    case "seleccion":
      return <div className="page-selection">{props.selectionDetail}</div>;
  }
}

function Rail({ stack, result, onRail }: { stack: PageId[]; result: ProjectResult; onRail: (page: PageId) => void }) {
  const shown = RAIL_PAGES.filter(
    (p) =>
      (p !== "beneficio" || result.bienestar) &&
      (p !== "barrio" || result.movilidad) &&
      ((p !== "tramite" && p !== "aprobados") || requiresImiv(result)),
  );
  return (
    <nav className="evaluation-rail" aria-label="Categorías">
      <ul>
        {shown.map((p) => (
          <li key={p}>
            <button type="button" aria-current={stack.includes(p) ? "page" : undefined} onClick={() => onRail(p)}>
              {PAGE_TO_TITLE[p]}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Evaluación del proyecto simulado: un resumen en una pantalla con una fila por categoría, y una página por categoría
 * que se abre encima, con su flecha de vuelta.
 *
 * Args:
 *   props: resultado de la simulación, pila de páginas y acciones de la evaluación.
 *
 * Returns:
 *   La evaluación, que vive dentro de la hoja.
 */
export function EvaluationPane(props: Props) {
  const { result, loading, error, stack } = props;
  const top = stack.at(-1);
  const ref = useRef<HTMLElement>(null);
  const shownStack = useRef(stack);

  // Al abrir una página el foco va a su título; al volver, a la fila que la abrió.
  useLayoutEffect(() => {
    const before = shownStack.current;
    shownStack.current = stack;
    if (before === stack || before.join("/") === stack.join("/")) return;
    const root = ref.current;
    if (!root) return;
    const closed = before.at(-1);
    const back = stack.length < before.length && closed !== undefined;
    if (!back) {
      root.closest(".sheet-body")?.scrollTo({ top: 0 });
      root.querySelector<HTMLElement>("#evaluation-page-title")?.focus({ preventScroll: true });
      return;
    }
    const opener = root.querySelector<HTMLElement>(`[data-opens="${closed}"]`) ?? document.querySelector<HTMLElement>(`[data-opens="${closed}"]`);
    (opener ?? root.querySelector<HTMLElement>("#evaluation-page-title") ?? root.querySelector<HTMLElement>("#evaluation-title"))?.focus({
      preventScroll: false,
    });
  }, [stack]);

  const readiness = result && {
    points: readinessPoints(result, props.rules ?? [], props.nearby, props.worksCount, props.ocupacion),
    blockers: readinessBlockers(result, props.rules ?? []),
  };
  const parentTitle = stack.length > 1 ? PAGE_TO_TITLE[stack[stack.length - 2]] : ROOT_TITLE;
  const page = result && readiness && top && (
    <div key={top} className="sheet-page" {...mapStep(PAGE_TO_MAP_STEP[top])}>
      <div className="page-head">
        <button type="button" className="page-back" onClick={props.onBack}>
          <span aria-hidden="true">‹</span> {parentTitle}
        </button>
        <button type="button" className="close" onClick={props.onClose} aria-label="Cerrar la evaluación">
          ×
        </button>
      </div>
      <div className="page-title-row">
        <h2 id="evaluation-page-title" tabIndex={-1} className={top === "seleccion" ? "visually-hidden" : undefined}>
          {PAGE_TO_TITLE[top]}
        </h2>
        {top !== "seleccion" && <MapStepButton step={PAGE_TO_MAP_STEP[top]} label={PAGE_TO_TITLE[top]} />}
      </div>
      <PageBody page={top} props={props} result={result} readiness={readiness} />
    </div>
  );

  return (
    <article ref={ref} className="evaluation" aria-labelledby={page ? "evaluation-page-title" : "evaluation-title"} aria-busy={loading}>
      {!page && (
        <header className="evaluation-head">
          <div className="evaluation-head-text">
            <h2 id="evaluation-title" tabIndex={-1}>
              {props.title}
            </h2>
            <p className="evaluation-sub">{props.subtitle}</p>
          </div>
          <MoreMenu wide={props.wide} onWide={props.onWide} onRedraw={props.onRedraw} />
          <button type="button" className="close" onClick={props.onClose} aria-label="Cerrar la evaluación">
            ×
          </button>
        </header>
      )}

      {error && (
        <p className="scenario-error" role="alert">
          {error}
        </p>
      )}

      {!result ? (
        <div className="evaluation-loading" role="status">
          <p>Simulando el tránsito con el proyecto…</p>
          <div className="kpi-grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="kpi kpi-skeleton" />
            ))}
          </div>
        </div>
      ) : page && props.wide ? (
        <div className="evaluation-split">
          <Rail stack={stack} result={result} onRail={props.onRail} />
          {page}
        </div>
      ) : (
        (page ?? (
          <Root
            result={result}
            rules={props.rules ?? []}
            ocupacion={props.ocupacion}
            imivParts={props.imivParts}
            points={readiness?.points ?? []}
            onOpen={props.onPush}
          />
        ))
      )}
    </article>
  );
}
