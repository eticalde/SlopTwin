import type { BusRoute } from "../data";
import { routeIndex } from "../routes";

interface Props {
  buses: BusRoute[];
  selected: string | null;
  onSelect: (route: string | null) => void;
}

export function RoutesLegend({ buses, selected, onSelect }: Props) {
  const { families } = routeIndex(buses);
  return (
    <section className="routes-legend panel" aria-label="Recorridos de buses en el mapa">
      <p className="routes-legend-hint">{selected ? "Toca de nuevo para ver todos." : "Toca un recorrido para destacarlo."}</p>
      <ul className="routes-chips">
        {families.flatMap((family) =>
          family.routes.map((r) => (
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
          )),
        )}
      </ul>
    </section>
  );
}
