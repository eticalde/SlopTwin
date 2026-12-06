import type { Bienestar, BienestarKpi } from "../project";

const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

function value(n: number, unidad: string) {
  return unidad === "%" ? `${number.format(n)} %` : `${number.format(n)} ${unidad}`;
}

function Row({ kpi }: { kpi: BienestarKpi }) {
  const mejora = kpi.antes !== null && kpi.despues > kpi.antes;
  return (
    <div>
      <dt>{kpi.nombre}</dt>
      <dd className="bienestar-value">
        {kpi.antes !== null && kpi.antes !== 0 && (
          <>
            <span className="antes">{value(kpi.antes, kpi.unidad)}</span>
            <span aria-hidden="true"> → </span>
            <span className="visually-hidden"> pasa a </span>
          </>
        )}
        <strong className={mejora ? "sube" : undefined}>{value(kpi.despues, kpi.unidad)}</strong>
        <span className="meta">Meta: {kpi.meta}</span>
      </dd>
      <dd className="norma">{kpi.fuente}</dd>
    </div>
  );
}

export function BienestarSection({ bienestar }: { bienestar: Bienestar }) {
  return (
    <details className="results-section bienestar" open>
      <summary>Bienestar</summary>
      <dl className="summary-list">
        {bienestar.kpis.map((k) => (
          <Row key={k.id} kpi={k} />
        ))}
      </dl>
      {bienestar.ganan_acceso.length > 0 && (
        <p className="scenario-hint">
          <span className="chip verde" aria-hidden="true" /> En el mapa, los edificios que ganan un área verde a{" "}
          {bienestar.radio_m} m o menos. La franja verde es el alcance de {bienestar.radio_m} m.
        </p>
      )}
    </details>
  );
}
