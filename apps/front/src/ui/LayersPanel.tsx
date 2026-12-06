import type { LayerVisibility } from "../map/render";
import { Icon } from "./icons";

interface Props {
  layers: LayerVisibility;
  onChange: (layers: LayerVisibility) => void;
  hasMeasured?: boolean;
}

interface Row {
  key: keyof LayerVisibility;
  label: string;
  icon: React.ReactNode;
  hint?: string;
  measuredOnly?: boolean;
}

const ROWS: Row[] = [
  {
    key: "speed",
    label: "Velocidad",
    icon: <Icon name="speed" />,
    hint: "Color de cada calle según su velocidad respecto del flujo libre",
  },
  {
    key: "vehicles",
    label: "Autos",
    icon: <Icon name="car" />,
    hint: "Se ven al acercarse (zoom 15 o más)",
  },
  {
    key: "buses",
    label: "Buses",
    icon: <Icon name="bus" />,
    hint: "Buses en movimiento; se ven al acercarse (zoom 15 o más)",
  },
  {
    key: "routes",
    label: "Recorridos",
    icon: <Icon name="route" />,
    hint: "Trazado de los recorridos de buses",
  },
  {
    key: "stops",
    label: "Paraderos",
    icon: <Icon name="stop" />,
    hint: "Paraderos y estaciones; los de bus se ven desde zoom 16",
  },
  {
    key: "buildings",
    label: "Edificios",
    icon: <Icon name="building" />,
  },
  {
    key: "measured",
    label: "Conteos",
    icon: <Icon name="count" />,
    hint: "Cruces con conteo de un estudio de impacto vial aprobado",
    measuredOnly: true,
  },
  {
    key: "onlyMeasured",
    label: "Solo medidos",
    icon: <Icon name="filter" />,
    hint: "Oculta las calles con tránsito estimado",
    measuredOnly: true,
  },
];

export function LayersPanel({ layers, onChange, hasMeasured = false }: Props) {
  const rows = ROWS.filter((row) => hasMeasured || !row.measuredOnly);
  return (
    <nav className="layer-bar" aria-label="Capas del mapa">
      <ul className="panel">
        {rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              className="layer-toggle"
              aria-pressed={layers[row.key]}
              title={row.hint}
              onClick={() => onChange({ ...layers, [row.key]: !layers[row.key] })}
            >
              {row.icon}
              {row.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
