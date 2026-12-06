import type { RuleStatus } from "../regulations";
import type { ItemStatus } from "./ImivChecklist";

/** Estado de lo que se evalúa (normas e indicadores), de peor a mejor. */
export const VERDICTS = ["falla", "revisar", "sin_evaluar", "cumple"] as const;

export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_TO_MARK: Record<Verdict, string> = { falla: "✕", revisar: "!", sin_evaluar: "○", cumple: "✓" };

export const VERDICT_TO_LABEL: Record<Verdict, string> = {
  falla: "No cumple",
  revisar: "Revisar",
  sin_evaluar: "Próximamente",
  cumple: "Cumple",
};

/** Estado de un punto del trámite. */
export type Task = "falta" | "parte" | "listo";

export const TASKS: Task[] = ["falta", "parte", "listo"];

const TASK_TO_VERDICT: Record<Task, Verdict> = { falta: "falla", parte: "revisar", listo: "cumple" };

export const TASK_TO_LABEL: Record<Task, string> = { falta: "Falta", parte: "En parte", listo: "Listo" };

/** «Exige trámite» es un aviso para revisar, no un incumplimiento. */
export const RULE_TO_VERDICT: Record<RuleStatus, Verdict> = {
  falla: "falla",
  tramite: "revisar",
  sin_dato: "sin_evaluar",
  cumple: "cumple",
};

/** Lo que trae Inercia de cada punto del contenido mínimo; lo que aporta el titular también falta. */
export const ITEM_TO_TASK: Record<ItemStatus, Task> = {
  listo: "listo",
  parcial: "parte",
  falla: "falta",
  pendiente: "falta",
  titular: "falta",
};

/**
 * El peor estado de una lista; «Sin evaluar» nunca cuenta como cumple.
 *
 * Args:
 *   list: estados de lo evaluado.
 *
 * Returns:
 *   El peor, o null si la lista está vacía.
 */
export function worstOf(list: Verdict[]): Verdict | null {
  return VERDICTS.find((v) => list.includes(v)) ?? null;
}

/**
 * Cuántos hay de cada estado, en el orden de peor a mejor y sin los que no aparecen.
 *
 * Args:
 *   list: estados de lo evaluado.
 *
 * Returns:
 *   Pares de estado y cantidad.
 */
export function countByVerdict(list: Verdict[]): { verdict: Verdict; n: number }[] {
  return VERDICTS.map((verdict) => ({ verdict, n: list.filter((v) => v === verdict).length })).filter((c) => c.n > 0);
}

/**
 * Palabra de un estado, como sello.
 *
 * Args:
 *   verdict: estado.
 *   label: palabra que reemplaza la del estado, como «Listo» en un punto del trámite.
 *
 * Returns:
 *   La etiqueta.
 */
export function StatusTag({ verdict, label }: { verdict: Verdict; label?: string }) {
  return <span className={`status-tag status-${verdict}`}>{label ?? VERDICT_TO_LABEL[verdict]}</span>;
}

/**
 * Sello de un dato que no es un veredicto, como la categoría del IMIV.
 *
 * Args:
 *   label: palabra del sello.
 *
 * Returns:
 *   La etiqueta.
 */
export function InfoTag({ label }: { label: string }) {
  return <span className="status-tag status-info">{label}</span>;
}

/**
 * Estado de un punto del trámite, con la misma marca que su equivalente evaluado.
 *
 * Args:
 *   task: estado del punto.
 *
 * Returns:
 *   La etiqueta.
 */
export function TaskTag({ task }: { task: Task }) {
  return <StatusTag verdict={TASK_TO_VERDICT[task]} label={TASK_TO_LABEL[task]} />;
}

/**
 * Conteo de estados en una línea: «✕ 1 · ✓ 3 · ○ 4».
 *
 * Args:
 *   list: estados de lo evaluado.
 *
 * Returns:
 *   La línea, con el nombre de cada estado para lectores de pantalla.
 */
export function VerdictCounts({ list }: { list: Verdict[] }) {
  return (
    <span className="verdict-counts">
      {countByVerdict(list).map(({ verdict, n }, i) => (
        <span key={verdict} className={`status-${verdict}`}>
          {i > 0 && <span aria-hidden="true"> · </span>}
          <span aria-hidden="true">{VERDICT_TO_MARK[verdict]}</span> {n}
          <span className="visually-hidden"> {VERDICT_TO_LABEL[verdict].toLowerCase()}</span>
        </span>
      ))}
    </span>
  );
}
