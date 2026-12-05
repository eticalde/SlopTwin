import { DIFF_KMH, diffColor, ratioColor } from "../scale";

const STOPS = Array.from({ length: 11 }, (_, i) => i / 10);

export function Legend({ diff = false, diffLabel = "el proyecto" }: { diff?: boolean; diffLabel?: string }) {
  if (diff) {
    const gradient = STOPS.map((s) => `${diffColor(-DIFF_KMH + 2 * DIFF_KMH * s)} ${s * 100}%`).join(", ");
    return (
      <figure className="legend panel" aria-label="Escala de cambio de velocidad">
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
