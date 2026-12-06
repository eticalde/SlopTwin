import { DIFF_KMH, diffColor } from "../scale";

const STOPS = Array.from({ length: 11 }, (_, i) => i / 10);

/** Leyenda de la escala de cambio de velocidad respecto del tránsito base.
 *
 * Args:
 *   diffLabel: el proyecto que suma los autos; el rótulo dice con quién se compara.
 *
 * Returns:
 *   La figura de la leyenda.
 */
export function Legend({ diffLabel = "el proyecto" }: { diffLabel?: string }) {
  const gradient = STOPS.map((s) => `${diffColor(-DIFF_KMH + 2 * DIFF_KMH * s)} ${s * 100}%`).join(", ");
  return (
    <figure className="legend" aria-label="Escala de cambio de velocidad">
      <figcaption>Cambio de velocidad con {diffLabel}</figcaption>
      <div className="legend-bar" style={{ background: `linear-gradient(90deg, ${gradient})` }} />
      <div className="legend-ticks">
        <span>−{DIFF_KMH} km/h</span>
        <span>Igual</span>
        <span>+{DIFF_KMH} km/h</span>
      </div>
    </figure>
  );
}
