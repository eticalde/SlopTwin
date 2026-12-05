import { ratioColor } from "../scale";

const STOPS = Array.from({ length: 11 }, (_, i) => i / 10);

export function Legend() {
  const gradient = STOPS.map((s) => `${ratioColor(s)} ${s * 100}%`).join(", ");
  return (
    <figure className="legend panel" aria-label="Escala de velocidad">
      <figcaption>Velocidad respecto del flujo libre</figcaption>
      <div className="legend-bar" style={{ background: `linear-gradient(90deg, ${gradient})` }} />
      <div className="legend-ticks">
        <span>Taco</span>
        <span>50 %</span>
        <span>Fluido</span>
      </div>
    </figure>
  );
}
