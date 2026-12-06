import { type ReactNode, useContext, useLayoutEffect, useRef } from "react";
import type { Rule } from "../regulations";
import { baseSituationFigures, type Bienestar, type Candidate, type ProjectResult, type Sweep } from "../project";
import type { CapaMovilidad, Ocupacion } from "../movilidad";
import { decimal, integer, PERIOD_LABEL, signed } from "./ResultsPanel";
import { SweepChart } from "./SweepChart";
import { IMIV_MIN_TRIPS, ImivChecklist, requiresImiv } from "./ImivChecklist";
import { ImivDraft } from "./ImivDraft";
import { KpiCard } from "./KpiCard";
import { MovilidadSection, readBarrio } from "./movilidad/MovilidadSection";
import { AccessSplit } from "./movilidad/AccessSplit";
import { mapStep, useSheetMap } from "./sheetMap";
import { looseGaps, NormasList, ruleVerdicts } from "./NormasList";
import type { ImivVariant, NearbyCounts } from "./ImivSection";
import { TransitoPage } from "./TransitoPage";
import { type PageId, PAGE_TO_MAP_STEP, PAGE_TO_TITLE, ROOT_MAP_STEP, ROOT_TITLE } from "./pages";
import { InfoTag, StatusTag, type Verdict, worstOf } from "./status";
import { answerSentence, periodLabel, trafficFigures, worstCostPeriod } from "./verdict";
import { type Blocker, type ReadinessPoint, readinessBlockers, readinessPoints } from "./readiness";
import { ReadinessSummary, TallyCounts } from "./ReadinessSummary";
import { SheetContext } from "./Sheet";

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

// Códigos que el modelo deja en sus supuestos y la hoja escribe en palabras.
const PERIOD_CODE = /\b(PMd|PM|PT)-(L|F)\b/g;
const ACRONYM_TO_WORDS: Record<string, string> = { OGUC: "Ordenanza de Urbanismo" };

function plainWords(text: string) {
  const withPeriods = text.replace(PERIOD_CODE, (code) => periodLabel(code));
  return Object.entries(ACRONYM_TO_WORDS).reduce((acc, [code, words]) => acc.split(code).join(words), withPeriods);
}

// Indicador que el modelo calcula con una persona por auto; la tarjeta lo lleva a la ocupación elegida en Barrio.
const KPI_PER_CAR_OCCUPANT = "tiempo";

function BienestarCards({ bienestar, ocupacion }: { bienestar: Bienestar; ocupacion: Ocupacion }) {
  return (
    <div className="kpi-grid">
      {bienestar.kpis.map((k) => {
        const unit = k.unidad === "%" ? "%" : k.unidad;
        const value = k.id === KPI_PER_CAR_OCCUPANT ? k.despues * ocupacion.personasPorAuto : k.despues;
        return (
          <KpiCard key={k.id} title={k.nombre} status="info" value={number.format(value)} unit={unit}>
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

const CATEGORY_PAGES: PageId[] = ["transito", "barrio", "normas", "tramite"];

interface CategoryRowsProps {
  result: ProjectResult;
  rules: Rule[];
  ocupacion: Ocupacion;
  points: ReadinessPoint[];
  imivParts: string[] | null;
  onOpen: (page: PageId) => void;
}

/** Las cuatro filas de categorías y el grupo «Más detalle», en la raíz y en el riel. */
function CategoryRows({ result, rules, ocupacion, points, imivParts, onOpen }: CategoryRowsProps) {
  const m = result.metricas;
  const traffic = trafficFigures(result);
  // Con proyectos aprobados sumados, la fila muestra las cifras sobre la situación base, que es lo que compara el DS 30.
  const base = baseSituationFigures(result.situacion_base, result.criterios);
  const costPct = base ? base.costPct : traffic.costPct;
  const atLimit = base ? base.atLimit : traffic.atLimit;
  const barrio = result.movilidad ? readBarrio(result.movilidad, ocupacion, result.overlay.bin_s) : null;
  const verdicts = ruleVerdicts(rules);
  const rulesWorst = worstOf(verdicts);
  const failingRules = rules.filter((r) => r.estado === "falla").map((r) => r.nombre);
  const toReview = verdicts.filter((v) => v === "revisar").length;
  const unevaluated = verdicts.filter((v) => v === "sin_evaluar").length + looseGaps(rules, result.kpis.filter((k) => !k.simulable)).length;
  const rulesData =
    [failingRules.join(", "), toReview > 0 && `${toReview} a revisar`, unevaluated > 0 && `${unevaluated} próximamente`].filter(Boolean).join(" · ") ||
    "Todas cumplen";
  const requires = requiresImiv(result);
  const goals = result.bienestar?.kpis.slice(0, 2) ?? [];

  return (
    <>
      <h3 className="verdict-list-title">Veredicto por categoría</h3>
      <section className="verdict-list" aria-label="Veredicto por categoría">
        <button type="button" className="verdict-row" data-opens="transito" onClick={() => onOpen("transito")}>
          <span className="verdict-row-status">
            <StatusTag verdict={m.cumple ? "cumple" : "falla"} />
          </span>
          <span className="verdict-row-main">
            <span className="verdict-row-title">Tránsito · DS 30</span>
            <span className="verdict-row-data">
              {base && "Con los proyectos sumados: "}
              {base ? "demora" : "Demora"} <span className="num">{signed.format(costPct)} %</span> (máx. {traffic.costLimitPct} %) ·{" "}
              <span className="num">{atLimit}</span> {atLimit === 1 ? "cuadra" : "cuadras"} al límite
            </span>
          </span>
          <span className="verdict-row-chevron" aria-hidden="true">
            ›
          </span>
        </button>
        {barrio && (
          <button type="button" className="verdict-row" data-opens="barrio" onClick={() => onOpen("barrio")}>
            <span className="verdict-row-status">
              {barrio.toReview ? <StatusTag verdict="revisar" /> : <InfoTag label="Nada a revisar" />}
            </span>
            <span className="verdict-row-main">
              <span className="verdict-row-title">Barrio</span>
              <span className="verdict-row-data">{barrio.headline}</span>
            </span>
            <span className="verdict-row-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        )}
        <button type="button" className="verdict-row" data-opens="normas" onClick={() => onOpen("normas")}>
          <span className="verdict-row-status">{rulesWorst && <StatusTag verdict={rulesWorst} />}</span>
          <span className="verdict-row-main">
            <span className="verdict-row-title">Normas y permisos</span>
            <span className="verdict-row-data">{rulesData}</span>
          </span>
          <span className="verdict-row-chevron" aria-hidden="true">
            ›
          </span>
        </button>
        {requires ? (
          <button type="button" className="verdict-row" data-opens="tramite" onClick={() => onOpen("tramite")}>
            <span className="verdict-row-status">
              <InfoTag label={`IMIV ${m.categoria_imiv}`} />
            </span>
            <span className="verdict-row-main">
              <span className="verdict-row-title">Trámite IMIV</span>
              <span className="verdict-row-data">
                <TallyCounts points={points} />
              </span>
            </span>
            <span className="verdict-row-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        ) : (
          <div className="verdict-row static">
            <span className="verdict-row-status">
              <InfoTag label="No requiere" />
            </span>
            <span className="verdict-row-main">
              <span className="verdict-row-title">Trámite IMIV</span>
              <span className="verdict-row-data">Menos de {IMIV_MIN_TRIPS} autos por hora en su punta.</span>
            </span>
          </div>
        )}
      </section>
      <section className="more-detalle" aria-label="Más detalle">
        <h4 className="more-detalle-title">Más detalle</h4>
        {result.bienestar && (
          <button type="button" className="more-detalle-row" data-opens="beneficio" onClick={() => onOpen("beneficio")}>
            <span className="more-detalle-row-title">Beneficio público</span>
            <span className="more-detalle-row-value">
              {goals[0] ? `${goals[0].nombre}: ${number.format(goals[0].despues)} ${goals[0].unidad}` : "Frente a sus metas"}
            </span>
            <span className="verdict-row-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        )}
        {requires && imivParts && (
          <button type="button" className="more-detalle-row" data-opens="aprobados" onClick={() => onOpen("aprobados")}>
            <span className="more-detalle-row-title">Proyectos aprobados cerca</span>
            <span className="more-detalle-row-value">{imivParts[0]} · {imivParts[2]}</span>
            <span className="verdict-row-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        )}
        <button type="button" className="more-detalle-row" data-opens="calculo" onClick={() => onOpen("calculo")}>
          <span className="more-detalle-row-title">Cómo se calculó</span>
          <span className="more-detalle-row-value">{result.supuestos.length} supuestos</span>
          <span className="verdict-row-chevron" aria-hidden="true">
            ›
          </span>
        </button>
      </section>
    </>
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
  const barrio = result.movilidad ? readBarrio(result.movilidad, ocupacion, result.overlay.bin_s) : null;
  const verdicts = ruleVerdicts(rules);
  const rulesWorst = worstOf(verdicts);
  const tone = worstOf([m.cumple ? "cumple" : "falla", rulesWorst ?? "cumple", barrio?.toReview ? "revisar" : "cumple"] as Verdict[]);
  const blockers = readinessBlockers(result, rules);
  const { openDetails } = useContext(SheetContext);

  return (
    <div className="evaluation-root" {...mapStep(ROOT_MAP_STEP)}>
      <div className="verdict-band">
        <span className={`verdict-dot tone-${tone}`} aria-hidden="true" />
        <p className="answer">{answerSentence(result, rules, barrio?.toReview ?? 0)}</p>
      </div>
      {blockers.length > 0 && (
        <div className="verdict-blockers">
          {blockers.map((b) => (
            <button key={b.name} type="button" className="verdict-blocker" onClick={() => onOpen(b.page)}>
              {b.name}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="verdict-more" onClick={openDetails}>
        Ver detalles
      </button>
      <CategoryRows result={result} rules={rules} ocupacion={ocupacion} points={points} imivParts={imivParts} onOpen={onOpen} />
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
  sweep: Sweep | null;
  sweeping: boolean;
  onSweep: () => void;
  onPickCombination: (superficie: number, acceso: string) => void;
  optimizer: ReactNode;
}

/** Lo que la simulación del mapa considera y que el barrido y el optimizador dejan fuera, en una frase; null si no dejan nada fuera. */
function leftOutByTools(result: ProjectResult): string | null {
  const parts = [
    result.accesos_marcados && "la entrada y la salida marcadas",
    result.obras_dibujadas && "las obras dibujadas",
    result.situacion_base && "los proyectos aprobados sumados",
  ].filter((part): part is string => Boolean(part));
  if (!parts.length) return null;
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} ni ${parts[parts.length - 1]}`;
  return `Calcula sin ${list}, que el mapa sí considera.`;
}

/** Todo lo que cambia la simulación: el proyecto, los proyectos sumados, el barrido y el optimizador. */
function AjustarPage(props: AjustarProps) {
  const { result } = props;
  const park = result.tipo === "parque";
  const leftOut = leftOutByTools(result);
  return (
    <>
      {props.previous && (
        <section className="panel-section">
          <h3 className="panel-subhead">Cambio con el último ajuste</h3>
          <Deltas result={result} previous={props.previous} />
        </section>
      )}
      <section className="panel-section">
        <h3 className="panel-subhead">Proyecto</h3>
        <p className="scenario-hint">
          Cada cambio vuelve a simular. «Público» suma los indicadores de beneficio público y no cambia los viajes. La entrada y la salida de autos, los
          semáforos y las calles nuevas se marcan en la barra de accesos y obras, sobre el mapa.
        </p>
        <div className="evaluation-fields">{props.fields}</div>
      </section>
      {props.imiv && requiresImiv(result) && (
        <section className="panel-section">
          <h3 className="panel-subhead">Proyectos aprobados en la simulación</h3>
          {props.imiv("sum")}
        </section>
      )}
      {!park && (
        <section className="panel-section">
          <h3 className="panel-subhead">Cuánto proyecto cabe</h3>
          {leftOut && <p className="scenario-hint">{leftOut}</p>}
          {props.sweep ? (
            <>
              <SweepChart sweep={props.sweep} current={result.caracteristicas.superficie_m2} onPick={props.onPickCombination} />
              <AccessSplit sweep={props.sweep} superficie={result.caracteristicas.superficie_m2} acceso={result.caracteristicas.acceso} />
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
        <section className="panel-section">
          <h3 className="panel-subhead">{result.metricas.cumple ? "Opciones con menos obras" : "Cómo hacer que cumpla"}</h3>
          {leftOut && <p className="scenario-hint">{leftOut}</p>}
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
      <section className="panel-section">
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
      </section>
      <section className="panel-section">
        <h3 className="panel-subhead">Supuestos</h3>
        <ul className="assumptions">
          {result.supuestos.map((s) => (
            <li key={s}>{plainWords(s)}</li>
          ))}
        </ul>
      </section>
      {gaps.length > 0 && (
        <section className="panel-section">
          <h3 className="panel-subhead">Lo que el modelo no simula</h3>
          <ul className="assumptions">
            {gaps.map((k) => (
              <li key={k.id}>{k.nombre}</li>
            ))}
          </ul>
          <button type="button" className="link" onClick={onNormas}>
            Ver cómo quedan en Normas y permisos ›
          </button>
        </section>
      )}
      <p className="page-note">El mapa muestra las estaciones de conteo con que se calibró el tránsito de hoy.</p>
    </>
  );
}

/**
 * Pie fijo del resumen: la entrada a Ajustar, con el borrador del IMIV bajo ella si corresponde.
 *
 * Args:
 *   result: el resultado de la simulación.
 *   opcion: la opción del optimizador en uso, para el borrador.
 *   onAdjust: abre la página Ajustar.
 *
 * Returns:
 *   El pie.
 */
export function EvaluationFooter({ result, opcion, onAdjust }: { result: ProjectResult; opcion: Candidate | null; onAdjust: () => void }) {
  return (
    <div className="evaluation-footer">
      <button type="button" className="primary" data-opens="ajustar" onClick={onAdjust}>
        Ajustar<span className="footer-long"> proyecto</span> ›
      </button>
      {requiresImiv(result) && <ImivDraft variant="link" result={result} opcion={opcion} />}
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
          onOcupacion={props.onOcupacion}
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
          <BienestarCards bienestar={result.bienestar} ocupacion={props.ocupacion} />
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

function Rail({ result, rules, ocupacion, points, imivParts, onRail }: { result: ProjectResult; rules: Rule[]; ocupacion: Ocupacion; points: ReadinessPoint[]; imivParts: string[] | null; onRail: (page: PageId) => void }) {
  return (
    <nav className="evaluation-rail" aria-label="Categorías">
      <CategoryRows result={result} rules={rules} ocupacion={ocupacion} points={points} imivParts={imivParts} onOpen={onRail} />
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
  const { show } = useSheetMap();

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
  // Categorías en el orden del resumen, para pasar de una a la siguiente sin volver a él.
  const categories = CATEGORY_PAGES.filter((p) => p !== "barrio" || Boolean(result?.movilidad));
  const at = top ? categories.indexOf(top) : -1;
  const before = at > 0 ? categories[at - 1] : undefined;
  const after = at >= 0 ? categories[at + 1] : undefined;
  const parentTitle = stack.length > 1 ? PAGE_TO_TITLE[stack[stack.length - 2]] : ROOT_TITLE;
  const page = result && readiness && top && (
    <div key={top} className="sheet-page" {...mapStep(PAGE_TO_MAP_STEP[top])}>
      <div className="page-head">
        <button type="button" className="page-back" onClick={props.onBack}>
          <span aria-hidden="true">‹</span> {parentTitle}
        </button>
        {top !== "seleccion" && (
          <button type="button" className="page-map-link" onClick={() => show(PAGE_TO_MAP_STEP[top])}>
            Ver en el mapa
          </button>
        )}
      </div>
      <div className="page-title-row">
        <h2 id="evaluation-page-title" tabIndex={-1} className={top === "seleccion" ? "visually-hidden" : undefined}>
          {PAGE_TO_TITLE[top]}
        </h2>
      </div>
      <PageBody page={top} props={props} result={result} readiness={readiness} />
      {stack.length === 1 && at >= 0 && (
        <nav className="page-steps" aria-label="Otras categorías">
          {before ? (
            <button type="button" className="page-back" onClick={() => props.onRail(before)}>
              <span aria-hidden="true">‹</span> {PAGE_TO_TITLE[before]}
            </button>
          ) : (
            <span />
          )}
          {after && (
            <button type="button" className="page-back page-next" onClick={() => props.onRail(after)}>
              {PAGE_TO_TITLE[after]} <span aria-hidden="true">›</span>
            </button>
          )}
        </nav>
      )}
    </div>
  );

  return (
    <article ref={ref} className="evaluation" aria-labelledby={page ? "evaluation-page-title" : "evaluation-title"} aria-busy={loading}>
      {!page && (
        <header className="evaluation-head">
          <button type="button" className="page-back evaluation-back" onClick={props.onClose}>
            <span aria-hidden="true">‹</span> Editar proyecto
          </button>
          <div className="evaluation-head-text">
            <h2 id="evaluation-title" tabIndex={-1}>
              {props.title}
            </h2>
            <p className="evaluation-sub">{props.subtitle}</p>
          </div>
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
          <Rail result={result} rules={props.rules ?? []} ocupacion={props.ocupacion} points={readiness?.points ?? []} imivParts={props.imivParts} onRail={props.onRail} />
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
