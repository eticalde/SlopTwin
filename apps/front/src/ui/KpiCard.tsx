import type { ReactNode } from "react";
import { StatusTag, type Verdict } from "./status";

/** Estado de un indicador: cumple o no un límite, pasa una referencia del modelo, o es un dato sin umbral. */
export type Status = "ok" | "fail" | "review" | "info";

const STATUS_TO_VERDICT: Record<Exclude<Status, "info">, Verdict> = { ok: "cumple", fail: "falla", review: "revisar" };

/** Barra del valor contra su límite; el límite queda marcado con una raya y el color sigue el estado del criterio. */
export function Gauge({ value, max, limit, fails }: { value: number; max: number; limit?: number; fails?: boolean }) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  // The criterion's own verdict wins over the raw comparison: a block already over the limit without the project does not fail it.
  const over = fails ?? (limit !== undefined && value > limit);
  return (
    <div className="gauge" aria-hidden="true">
      <span className={over ? "gauge-fill over" : "gauge-fill ok"} style={{ width: pct(value) }} />
      {limit !== undefined && <span className="gauge-limit" style={{ left: pct(limit) }} />}
    </div>
  );
}

interface CardProps {
  title: string;
  status: Status;
  value: ReactNode;
  unit?: string;
  gauge?: ReactNode;
  children?: ReactNode;
  /** Lo que va bajo la nota, como el valor de cada período. */
  detail?: ReactNode;
}

/**
 * Indicador con su cifra: título, estado como sello, valor con unidad, barra y nota.
 *
 * Args:
 *   title: nombre del indicador.
 *   status: estado; «info» no lleva sello.
 *   value: la cifra.
 *   unit: su unidad.
 *   gauge: barra del valor contra su límite.
 *   children: nota bajo la cifra.
 *   detail: lo que va bajo la nota.
 *
 * Returns:
 *   El indicador.
 */
export function KpiCard({ title, status, value, unit, gauge, children, detail }: CardProps) {
  return (
    <article className={`kpi kpi-${status}`}>
      <header>
        <h3>{title}</h3>
        {status !== "info" && <StatusTag verdict={STATUS_TO_VERDICT[status]} />}
      </header>
      <p className="kpi-value">
        {value}
        {unit && <small>{unit}</small>}
      </p>
      {gauge}
      {children && <p className="kpi-note">{children}</p>}
      {detail}
    </article>
  );
}
