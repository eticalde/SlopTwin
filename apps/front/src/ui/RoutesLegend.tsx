import type { BusRoute } from "../data";
import { routeIndex } from "../routes";

const MAX_CHIPS = 12;
const perDay = (variants: BusRoute[]) => variants.reduce((sum, v) => sum + v.bph.reduce((a, b) => a + b, 0), 0);

interface Props {
  buses: BusRoute[];
  /** Routes that cross the visible part of the map. */
  inView: string[];
  selected: string | null;
  onSelect: (route: string | null) => void;
}

/** Leyenda de los recorridos de buses que cruzan lo que se ve del mapa.
 *
 * Args:
 *   buses: recorridos de buses del mapa.
 *   inView: recorridos que cruzan lo que se ve del mapa.
 *   selected: recorrido destacado, o null.
 *   onSelect: elige o deselecciona un recorrido.
 *
 * Returns:
 *   La sección de la leyenda.
 */
export function RoutesLegend({ buses, inView, selected, onSelect }: Props) {
  const { byRoute } = routeIndex(buses);
  const visible = inView.flatMap((route) => byRoute.get(route) ?? []).sort((a, b) => perDay(b.variants) - perDay(a.variants));
  const shown = visible.slice(0, MAX_CHIPS);
  const picked = selected ? byRoute.get(selected) : undefined;
  if (picked && !shown.includes(picked)) shown.push(picked);
  const rest = visible.length - shown.filter((r) => visible.includes(r)).length;
  return (
    <section className="routes-legend" aria-label="Recorridos de buses en el mapa">
      <h2>
        Recorridos en esta zona <span>{visible.length}</span>
      </h2>
      {visible.length === 0 && <p className="routes-legend-hint">Ningún recorrido pasa por lo que se ve del mapa.</p>}
      <ul className="routes-chips">
        {shown.map((r) => (
          <li key={r.route}>
            <button
              type="button"
              className="route-chip"
              style={{ borderLeftColor: r.color }}
              aria-pressed={selected === r.route}
              title={[...new Set(r.variants.map((v) => v.headsign))].join(" ↔ ")}
              onClick={() => onSelect(selected === r.route ? null : r.route)}
            >
              {r.route}
            </button>
          </li>
        ))}
      </ul>
      {visible.length > 0 && (
        <p className="routes-legend-hint">
          {rest > 0 ? `Los ${shown.length} con más buses al día. Acerca el mapa para ver los otros ${rest}. ` : ""}
          {selected ? "Toca de nuevo para ver todos." : "Toca uno para destacarlo."}
        </p>
      )}
    </section>
  );
}
