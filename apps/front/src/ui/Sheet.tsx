import { type FocusEvent, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";

export const DETENTS = ["peek", "half", "full"] as const;

/** Altura de la hoja: asomada, a media altura o entera. */
export type Detent = (typeof DETENTS)[number];

export const STAGES = ["terreno", "proyecto", "simular", "evaluar"] as const;

/** Paso del flujo en que está el proyecto. */
export type Stage = (typeof STAGES)[number];

const STAGE_TO_LABEL: Record<Stage, string> = {
  terreno: "Terreno",
  proyecto: "Proyecto",
  simular: "Simular",
  evaluar: "Evaluar",
};

const DETENT_TO_LABEL: Record<Detent, string> = {
  peek: "asomada",
  half: "a media altura",
  full: "entera",
};

interface Props {
  /** Paso actual; null cuando la zona no admite proyectos y el flujo queda deshabilitado. */
  stage: Stage | null;
  detent: Detent;
  onDetent: (detent: Detent) => void;
  /** Acción principal que queda fija al pie, como «Simular». */
  footer?: ReactNode;
  children: ReactNode;
}

function Stepper({ stage }: { stage: Stage | null }) {
  const current = stage ? STAGES.indexOf(stage) : -1;
  return (
    <ol className="stepper" aria-label="Pasos del proyecto">
      {STAGES.map((s, i) => {
        const state = current < 0 ? "todo" : i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li key={s} className={`stepper-item ${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="step-n" aria-hidden="true">
              {state === "done" ? "✓" : i + 1}
            </span>
            <span className="stepper-label">{STAGE_TO_LABEL[s]}</span>
            {state === "done" && <span className="visually-hidden"> (listo)</span>}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Hoja única que lleva todo el flujo del proyecto sobre el mapa.
 *
 * Args:
 *   stage: paso actual del flujo, o null si la zona no admite proyectos.
 *   detent: altura de la hoja.
 *   onDetent: pide otra altura; el asa la cambia con clic o con las flechas arriba y abajo.
 *   footer: acción principal fija al pie.
 *   children: contenido del paso, que se desplaza dentro de la hoja.
 *
 * Returns:
 *   La hoja con su asa, la lista de pasos, el contenido y el pie.
 */
export function Sheet({ stage, detent, onDetent, footer, children }: Props) {
  const ref = useRef<HTMLElement>(null);
  const shownStage = useRef(stage);
  const i = DETENTS.indexOf(detent);
  const larger = DETENTS[Math.min(DETENTS.length - 1, i + 1)];
  const smaller = DETENTS[Math.max(0, i - 1)];

  // Al cambiar de paso el foco pasa a la hoja, para que el teclado siga donde está el contenido nuevo.
  useEffect(() => {
    if (shownStage.current === stage) return;
    shownStage.current = stage;
    if (ref.current && !ref.current.contains(document.activeElement)) ref.current.focus({ preventScroll: true });
  }, [stage]);

  const onHandleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const keyToDetent: Record<string, Detent> = { ArrowUp: larger, ArrowDown: smaller, Home: "full", End: "peek" };
    const next = keyToDetent[event.key];
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    onDetent(next);
  };
  // Asomada, la hoja corta su contenido: si el teclado entra ahí, se abre para que lo enfocado se vea.
  const onBodyFocus = (event: FocusEvent<HTMLDivElement>) => {
    if (detent === "peek" && event.target.matches(":focus-visible")) onDetent("half");
  };

  return (
    <section ref={ref} className="sheet" data-detent={detent} aria-label="Flujo del proyecto" tabIndex={-1}>
      <button
        type="button"
        className="sheet-handle"
        aria-label={`Hoja ${DETENT_TO_LABEL[detent]}. Cambiar su altura`}
        title="Cambiar la altura de la hoja (flechas arriba y abajo)"
        onClick={() => onDetent(detent === "full" ? "peek" : larger)}
        onKeyDown={onHandleKey}
      >
        <span aria-hidden="true" />
      </button>
      <Stepper stage={stage} />
      <div className="sheet-body" onFocus={onBodyFocus}>
        {children}
      </div>
      {footer && <div className="sheet-footer">{footer}</div>}
    </section>
  );
}
