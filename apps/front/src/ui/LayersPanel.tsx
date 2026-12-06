import { useLayoutEffect, useRef } from "react";
import type { MetroLine } from "../data";
import type { LayerVisibility } from "../map/render";
import { Icon } from "./icons";

interface Props {
  layers: LayerVisibility;
  onChange: (layers: LayerVisibility) => void;
  hasMeasured?: boolean;
  metroLines?: MetroLine[];
  hasSignals?: boolean;
  hasImiv?: boolean;
}

interface Row {
  key: keyof LayerVisibility;
  label: string;
  icon: React.ReactNode;
  hint?: string;
  measuredOnly?: boolean;
  metroOnly?: boolean;
  signalsOnly?: boolean;
  imivOnly?: boolean;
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
    key: "metro",
    label: "Metro",
    icon: <Icon name="metro" />,
    hint: "Líneas de Metro con su número y color",
    metroOnly: true,
  },
  {
    key: "signals",
    label: "Semáforos",
    icon: <Icon name="signal" />,
    hint: "Cruces con semáforo, según OpenStreetMap",
    signalsOnly: true,
  },
  {
    key: "stops",
    label: "Paraderos",
    icon: <Icon name="stop" />,
    hint: "Paraderos y estaciones; los de bus se ven desde zoom 16",
  },
  {
    key: "sources",
    label: "Accesos",
    icon: <Icon name="parking" />,
    hint: "Estacionamientos, comercio, colegios e industrias por donde entran y salen autos; se ven desde zoom 15,5",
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
    key: "imiv",
    label: "IMIV",
    icon: <Icon name="imiv" />,
    hint: "Informes de mitigación del MTT: índigo aprobado, rojo rechazado, gris desistido y blanco sin resolución leída",
    imivOnly: true,
  },
];

export function LayersPanel({ layers, onChange, hasMeasured = false, metroLines = [], hasSignals = false, hasImiv = false }: Props) {
  const rows = ROWS.filter(
    (row) =>
      (hasMeasured || !row.measuredOnly) &&
      (metroLines.length > 0 || !row.metroOnly) &&
      (hasSignals || !row.signalsOnly) &&
      (hasImiv || !row.imivOnly),
  );
  const barRef = useRef<HTMLUListElement>(null);
  // La barra pasa a dos filas cuando el mapa se angosta; el detalle de la derecha se ubica bajo ella.
  useLayoutEffect(() => {
    const bar = barRef.current;
    const app = bar?.closest<HTMLElement>(".app");
    if (!bar || !app) return;
    const observer = new ResizeObserver(() => app.style.setProperty("--layer-bar-h", `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);
  return (
    <nav className="layer-bar" aria-label="Capas del mapa">
      <ul className="panel" ref={barRef}>
        {rows.map((row) => (
          <li key={row.key}>
            <button
              type="button"
              className="layer-toggle"
              aria-pressed={layers[row.key]}
              title={row.hint}
              aria-label={row.label}
              onClick={() => onChange({ ...layers, [row.key]: !layers[row.key] })}
            >
              {row.icon}
              <span className="layer-label">{row.label}</span>
            </button>
          </li>
        ))}
        {hasMeasured && layers.measured && (
          <li className="layer-filter">
            <button
              type="button"
              className="layer-toggle"
              aria-pressed={layers.onlyMeasured}
              title="Oculta las calles con tránsito estimado"
              aria-label="Solo calles medidas"
              onClick={() => onChange({ ...layers, onlyMeasured: !layers.onlyMeasured })}
            >
              <Icon name="filter" />
              <span className="layer-label">Solo medidas</span>
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
}
