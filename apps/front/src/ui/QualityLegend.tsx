import type { Quality } from "../data";

const decimal = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

/** Qué tan bien estima el modelo el tránsito donde no hay conteo, medido contra los conteos.
 *
 * Args:
 *   quality: la calidad del tránsito base.
 *
 * Returns:
 *   La figura de la leyenda.
 */
export function QualityLegend({ quality }: { quality: Quality }) {
  const years = quality.years.length > 1 ? `${quality.years[0]}–${quality.years[quality.years.length - 1]}` : quality.years[0];
  return (
    <figure className="quality" aria-label="Calidad del tránsito base">
      <figcaption>Tránsito base frente a conteos de {years}</figcaption>
      <dl>
        <div>
          <dt>Calles con conteo real</dt>
          <dd>{quality.measured_segments}</dd>
        </div>
        <div title="Autos estimados para calles sin conteo, sumados, frente a los contados en calles del mismo tipo">
          <dt>Estimado ÷ contado, en total</dt>
          <dd>{decimal.format(quality.total_ratio)}×</dd>
        </div>
        <div title={`Diferencia típica por calle y hora. ${quality.close_pct} % de las horas queda a menos de ${quality.close_threshold_pct} %`}>
          <dt>Error típico por calle</dt>
          <dd>{quality.typical_error_pct} %</dd>
        </div>
      </dl>
    </figure>
  );
}
