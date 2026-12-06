import type { ReactNode } from "react";

/** Estado de una tarjeta: cumple o no un límite, pasa una referencia del modelo, o es un dato sin umbral. */
export type Status = "ok" | "fail" | "review" | "info";

const STATUS_LABEL: Record<Status, string> = { ok: "Cumple", fail: "No cumple", review: "Revisar", info: "" };
const STATUS_MARK: Record<Status, string> = { ok: "✓", fail: "✕", review: "!", info: "i" };

/** Barra del valor contra su límite; el límite queda marcado con una raya. */
export function Gauge({ value, max, limit }: { value: number; max: number; limit?: number }) {
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  const over = limit !== undefined && value > limit;
  return (
    <div className="gauge" aria-hidden="true">
      <span className={over ? "gauge-fill over" : "gauge-fill"} style={{ width: pct(value) }} />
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

export function KpiCard({ title, status, value, unit, gauge, children, detail }: CardProps) {
  return (
    <article className={`kpi kpi-${status}`}>
      <header>
        <h3>{title}</h3>
        {status !== "info" && (
          <span className="kpi-status">
            <span className="kpi-mark" aria-hidden="true">
              {STATUS_MARK[status]}
            </span>
            {STATUS_LABEL[status]}
          </span>
        )}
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
