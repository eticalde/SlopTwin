import { ratioColor } from "../scale";

const STOPS = Array.from({ length: 11 }, (_, i) => i / 10);
const RATIO_LO = 0.25;
const RATIO_HI = 0.85;

/** Leyenda de la escala de velocidad respecto del flujo libre.
 *
 * Args:
 *   Ninguno.
 *
 * Returns:
 *   La figura de la leyenda.
 */
export function SpeedLegend() {
  const gradient = STOPS.map((s) => `${ratioColor(RATIO_LO + (RATIO_HI - RATIO_LO) * s)} ${s * 100}%`).join(", ");
  return (
    <figure className="legend panel speed-legend" aria-label="Escala de velocidad respecto del flujo libre">
      <figcaption>Velocidad respecto del flujo libre</figcaption>
      <div className="legend-bar" style={{ background: `linear-gradient(90deg, ${gradient})` }} />
      <div className="legend-ticks">
        <span>Lenta</span>
        <span>Media</span>
        <span>Fluida</span>
      </div>
    </figure>
  );
}
