import { Fragment, useState } from "react";
import type { PageId } from "./pages";
import {
  type Blocker,
  POINT_TO_TARGET,
  POINT_TO_TITLE,
  pointLabel,
  type ReadinessPoint,
  type ReadinessPointId,
  type ReadinessTarget,
  TALLIES,
  TALLY_TO_WORDS,
  type Tally,
  tallyOf,
  tallyPoints,
} from "./readiness";
import { StatusTag, VERDICT_TO_MARK } from "./status";
import { useReducedMotion } from "./useReducedMotion";

const PAGE_TITLE_ID = "evaluation-page-title";
const BAR_HINT = "Elige un punto de la barra para ver dónde se resuelve.";

/**
 * Cuántos puntos hay en cada cuenta, en palabras y con el color de su estado: «1 no cumple · 4 a revisar · 3 listos».
 *
 * Args:
 *   points: los puntos para ingresar el IMIV.
 *
 * Returns:
 *   La línea.
 */
export function TallyCounts({ points }: { points: ReadinessPoint[] }) {
  const counts = tallyPoints(points);
  return (
    <span className="verdict-counts">
      {TALLIES.filter((t) => counts[t] > 0).map((t, i) => (
        <span key={t} className={`status-${t}`}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          {counts[t]} {TALLY_TO_WORDS[t][counts[t] === 1 ? 0 : 1]}
        </span>
      ))}
    </span>
  );
}

/**
 * Resumen corto para la fila del trámite en el resumen: una barra fina y las cuentas.
 *
 * Args:
 *   points: los puntos para ingresar el IMIV.
 *
 * Returns:
 *   La barra y la línea, sin botones: la fila entera abre el trámite.
 */
export function ReadinessMini({ points }: { points: ReadinessPoint[] }) {
  const counts = tallyPoints(points);
  return (
    <span className="score-ready">
      <span className="ready-minibar" aria-hidden="true">
        {TALLIES.filter((t) => counts[t] > 0).map((t) => (
          <span key={t} className={`tally-${t}`} style={{ flexGrow: counts[t] }} />
        ))}
      </span>
      <TallyCounts points={points} />
    </span>
  );
}

function Headline({ blockers, onPage }: { blockers: Blocker[]; onPage: (page: PageId) => void }) {
  if (!blockers.length) {
    return (
      <p className="ready-headline status-cumple">
        <span className="status-mark" aria-hidden="true">
          {VERDICT_TO_MARK.cumple}
        </span>
        Nada impide ingresar el IMIV
      </p>
    );
  }
  return (
    <p className="ready-headline status-falla">
      <span className="status-mark" aria-hidden="true">
        {VERDICT_TO_MARK.falla}
      </span>
      <span>
        {blockers.length === 1 ? "1 punto impide" : `${blockers.length} puntos impiden`} ingresar:{" "}
        {blockers.map((b, i) => (
          <Fragment key={b.name}>
            {i > 0 && ", "}
            <button type="button" className="ready-blocker" onClick={() => onPage(b.page)}>
              {b.name}
            </button>
          </Fragment>
        ))}
      </span>
    </p>
  );
}

interface CellProps {
  point: ReadinessPoint;
  onOpen: (id: ReadinessPointId) => void;
  onShow: (id: ReadinessPointId | null) => void;
}

function Cell({ point, onOpen, onShow }: CellProps) {
  const target = POINT_TO_TARGET[point.id];
  const label = pointLabel(point);
  const verdict = point.verdict ?? "cumple";
  return (
    <button
      type="button"
      className={`ready-cell status-${verdict}`}
      data-opens={target.anchor ? undefined : target.page}
      aria-label={`${POINT_TO_TITLE[point.id]}: ${label}. ${point.line}`}
      onClick={() => onOpen(point.id)}
      onMouseEnter={() => onShow(point.id)}
      onMouseLeave={() => onShow(null)}
      onFocus={() => onShow(point.id)}
      onBlur={() => onShow(null)}
    >
      <span className="status-mark" aria-hidden="true">
        {VERDICT_TO_MARK[verdict]}
      </span>
    </button>
  );
}

interface Props {
  points: ReadinessPoint[];
  blockers: Blocker[];
  trafficOk: boolean;
  /** Abre otra página de la evaluación encima del trámite. */
  onPage: (page: PageId) => void;
}

/**
 * Si el proyecto está listo para ingresar su IMIV: lo que lo impide, el DS 30 y una barra con los 8 puntos que revisa la
 * SEREMI. Cada punto lleva a la página que lo trata, o a su parte dentro del trámite.
 *
 * Args:
 *   props: los puntos, lo que impide ingresar, el resultado del DS 30 y cómo abrir otra página.
 *
 * Returns:
 *   El resumen que abre la página del trámite.
 */
export function ReadinessSummary({ points, blockers, trafficOk, onPage }: Props) {
  const [shown, setShown] = useState<ReadinessPointId | null>(null);
  const reducedMotion = useReducedMotion();
  const counts = tallyPoints(points);
  const tone = TALLIES.find((t) => counts[t] > 0) ?? "cumple";
  const shownPoint = points.find((p) => p.id === shown);

  const open = (target: ReadinessTarget) => {
    if (!target.anchor) return onPage(target.page);
    // Sin IMIV el trámite no tiene esas partes: el foco va al título de la página.
    const el = document.getElementById(target.anchor) ?? document.getElementById(PAGE_TITLE_ID);
    el?.scrollIntoView({ block: "start", behavior: reducedMotion ? "auto" : "smooth" });
    el?.focus({ preventScroll: true });
  };
  const ofTally = (t: Tally) => points.filter((p) => tallyOf(p) === t);

  return (
    <section className={`ready-summary tone-${tone}`} aria-label="Listo para ingresar el IMIV">
      <Headline blockers={blockers} onPage={onPage} />
      <button type="button" className="ready-ds30" data-opens="transito" onClick={() => open(POINT_TO_TARGET.vial)}>
        <span className="ready-ds30-title">{POINT_TO_TITLE.vial}</span>
        <StatusTag verdict={trafficOk ? "cumple" : "falla"} />
        <span className="score-chevron" aria-hidden="true">
          ›
        </span>
      </button>
      <div className="ready-bar" role="group" aria-label="Los 8 puntos para ingresar el IMIV">
        {TALLIES.filter((t) => counts[t] > 0).map((t) => (
          <span key={t} className={`ready-segment tally-${t}`} style={{ flexGrow: counts[t] }}>
            {ofTally(t).map((p) => (
              <Cell key={p.id} point={p} onOpen={(id) => open(POINT_TO_TARGET[id])} onShow={setShown} />
            ))}
          </span>
        ))}
      </div>
      <p className="ready-counts">
        <TallyCounts points={points} />
      </p>
      <p className="ready-caption" aria-hidden="true">
        {shownPoint ? (
          <>
            <strong>{POINT_TO_TITLE[shownPoint.id]}</strong> · {pointLabel(shownPoint)}: {shownPoint.line}
          </>
        ) : (
          BAR_HINT
        )}
      </p>
    </section>
  );
}
