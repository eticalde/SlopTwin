import type { MetroLine } from "../data";

export function MetroLegend({ lines }: { lines: MetroLine[] }) {
  return (
    <ul className="metro-legend panel" aria-label="Líneas de Metro en el mapa">
      {lines.map((line) => (
        <li key={line.id} title={line.name}>
          <span className="metro-badge" style={{ background: line.color, color: line.text }}>
            {line.number}
          </span>
          {line.name}
        </li>
      ))}
    </ul>
  );
}
