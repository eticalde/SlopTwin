/** Leyenda de los autos que van al proyecto o salen de él.
 *
 * Args:
 *   Ninguno.
 *
 * Returns:
 *   La figura de la leyenda.
 */
export function ProjectCarsLegend() {
  return (
    <figure className="legend trip-legend" aria-label="Autos del proyecto">
      <span className="trip-legend-car" aria-hidden="true" />
      <figcaption>Autos que van al proyecto o salen de él</figcaption>
    </figure>
  );
}
