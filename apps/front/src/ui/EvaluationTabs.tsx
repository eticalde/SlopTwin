import type { KeyboardEvent } from "react";
import type { MapStep } from "./sheetMap";

export const EVALUATION_TABS = ["imiv", "movilidad", "accesos", "ajustar"] as const;

export type EvaluationTab = (typeof EVALUATION_TABS)[number];

const TAB_LABEL: Record<EvaluationTab, string> = {
  imiv: "IMIV",
  movilidad: "Movilidad",
  accesos: "Accesos",
  ajustar: "Ajustar",
};

/** Estado del mapa con que se lee cada pestaña desde su comienzo. */
export const TAB_TO_MAP_STEP: Record<EvaluationTab, MapStep> = {
  imiv: "veredicto",
  movilidad: "movilidad",
  accesos: "proyecto",
  ajustar: "proyecto",
};

export const tabId = (tab: EvaluationTab) => `evaluation-tab-${tab}`;
export const panelId = (tab: EvaluationTab) => `evaluation-panel-${tab}`;

interface Props {
  tab: EvaluationTab;
  onTab: (tab: EvaluationTab) => void;
}

/** Pestañas de la evaluación; las flechas, Inicio y Fin mueven entre ellas, como pide el patrón de pestañas de ARIA. */
export function EvaluationTabs({ tab, onTab }: Props) {
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const i = EVALUATION_TABS.indexOf(tab);
    const last = EVALUATION_TABS.length - 1;
    const keyToIndex: Record<string, number> = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last };
    const next = keyToIndex[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onTab(EVALUATION_TABS[next]);
    document.getElementById(tabId(EVALUATION_TABS[next]))?.focus();
  };
  return (
    <div className="evaluation-tabs" role="tablist" aria-label="Partes de la evaluación" onKeyDown={move}>
      {EVALUATION_TABS.map((t) => (
        <button
          key={t}
          id={tabId(t)}
          type="button"
          role="tab"
          aria-selected={tab === t}
          aria-controls={panelId(t)}
          tabIndex={tab === t ? 0 : -1}
          onClick={() => onTab(t)}
        >
          {TAB_LABEL[t]}
        </button>
      ))}
    </div>
  );
}
