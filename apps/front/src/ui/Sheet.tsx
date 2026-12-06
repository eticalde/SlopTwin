import { type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject, createContext, useEffect, useRef } from "react";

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

/** Acción del menú «⋯» del encabezado de la hoja. */
export interface SheetMenuItem {
  label: string;
  onClick: () => void;
  /** true cuando la acción deja un estado activo, como «Ampliar la hoja». */
  pressed?: boolean;
  /** Clase extra para el botón, como «sheet-widen». */
  className?: string;
}

interface Props {
  /** Paso actual; null cuando la zona no admite proyectos y el flujo queda deshabilitado. */
  stage: Stage | null;
  detent: Detent;
  onDetent: (detent: Detent) => void;
  /** Acción principal que queda fija al pie, como «Simular». */
  footer?: ReactNode;
  /** Elemento que desplaza el contenido, para seguir qué sección se lee. */
  bodyRef?: RefObject<HTMLDivElement | null>;
  /** Pasos a los que se puede ir con un clic; cada uno lleva la hoja y el mapa a su sección. */
  stepTargets?: Stage[];
  onStep?: (stage: Stage) => void;
  /** Acciones del menú «⋯» del encabezado; sin ellas no hay menú. */
  menu?: SheetMenuItem[];
  children: ReactNode;
}

/** Lo que la hoja le pide al contenido: abrir la hoja a media altura desde la asomada. */
export const SheetContext = createContext<{ openDetails: () => void }>({ openDetails: () => {} });

/**
 * Menú «⋯» del encabezado: acciones que no son parte de la lectura.
 *
 * Args:
 *   items: las acciones del menú.
 *
 * Returns:
 *   El menú.
 */
function Menu({ items }: { items: SheetMenuItem[] }) {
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
        {items.map((item) => (
          <button key={item.label} type="button" className={item.className} aria-pressed={item.pressed} onClick={run(item.onClick)}>
            {item.label}
          </button>
        ))}
      </div>
    </details>
  );
}

function Dots({ stage, targets, onStep }: { stage: Stage | null; targets: Stage[]; onStep?: (stage: Stage) => void }) {
  const current = stage ? STAGES.indexOf(stage) : -1;
  return (
    <ol className="sheet-dots" aria-label="Pasos del proyecto">
      {STAGES.map((s, i) => {
        const state = current < 0 ? "todo" : i < current ? "done" : i === current ? "current" : "todo";
        const clickable = onStep && targets.includes(s);
        return (
          <li key={s} className={`sheet-dot-item ${state}${clickable ? "" : " static"}`}>
            {clickable ? (
              <button
                type="button"
                className="sheet-dot"
                aria-current={state === "current" ? "step" : undefined}
                aria-label={`Ir a ${STAGE_TO_LABEL[s]}`}
                title={`Ir a ${STAGE_TO_LABEL[s]}`}
                onClick={() => onStep(s)}
              >
                <span aria-hidden="true" />
              </button>
            ) : (
              <span className="sheet-dot" aria-current={state === "current" ? "step" : undefined}>
                <span aria-hidden="true" />
                <span className="visually-hidden">{STAGE_TO_LABEL[s]}</span>
              </span>
            )}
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
 *   bodyRef: recibe el elemento que desplaza el contenido.
 *   stepTargets: pasos a los que se puede ir con un clic.
 *   onStep: lleva la hoja y el mapa a un paso.
 *   menu: acciones del menú «⋯» del encabezado.
 *   children: contenido del paso, que se desplaza dentro de la hoja.
 *
 * Returns:
 *   La hoja con su asa, la línea de progreso, el contenido y el pie.
 */
export function Sheet({ stage, detent, onDetent, footer, bodyRef, stepTargets = [], onStep, menu, children }: Props) {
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

  const openDetails = () => onDetent("half");

  return (
    <SheetContext.Provider value={{ openDetails }}>
      <section ref={ref} className="sheet" data-detent={detent} aria-label="Flujo del proyecto" tabIndex={-1}>
        <div className="sheet-header">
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
          <div className="sheet-progress">
            {stage && (
              <span className="sheet-progress-line">
                Paso {STAGES.indexOf(stage) + 1} de {STAGES.length} · {STAGE_TO_LABEL[stage]}
              </span>
            )}
            <Dots stage={stage} targets={stepTargets} onStep={onStep} />
          </div>
          {menu && menu.length > 0 && <Menu items={menu} />}
        </div>
        <div ref={bodyRef} className="sheet-body" onFocus={onBodyFocus}>
          {children}
        </div>
        {footer && <div className="sheet-footer">{footer}</div>}
      </section>
    </SheetContext.Provider>
  );
}
