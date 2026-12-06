import type { MetroLine } from "../data";

/** Leyenda de las líneas de Metro que se ven en el mapa.
 *
 * Args:
 *   lines: líneas de Metro del mapa.
 *
 * Returns:
 *   La figura de la leyenda.
 */
export function MetroLegend({ lines }: { lines: MetroLine[] }) {
  return (
    <figure className="metro-legend" aria-label="Líneas de Metro en el mapa">
      <figcaption>Líneas de Metro</figcaption>
      <ul>
        {lines.map((line) => (
          <li key={line.id} title={line.name}>
            <span className="metro-badge" style={{ background: line.color, color: line.text }}>
              {line.number}
            </span>
            {line.name}
          </li>
        ))}
      </ul>
    </figure>
  );
}
