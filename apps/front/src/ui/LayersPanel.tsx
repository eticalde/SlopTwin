import { useState } from "react";
import type { LayerVisibility } from "../map/render";
import { COLORS, ratioColor } from "../scale";

interface Props {
  layers: LayerVisibility;
  onChange: (layers: LayerVisibility) => void;
  zoomHint: boolean;
  transitSource?: string;
  trafficSource?: string;
  hasMeasured?: boolean;
}

// Capas que solo existen donde hay conteos.
const MEASURED_ONLY = new Set<keyof LayerVisibility>(["measured", "onlyMeasured"]);

const ROWS: { key: keyof LayerVisibility; label: string; swatch: React.ReactNode; note?: string }[] = [
  {
    key: "speed",
    label: "Velocidad por calle",
    swatch: (
      <span
        className="swatch swatch-line"
        style={{
          background: `linear-gradient(90deg, ${ratioColor(0.2)}, ${ratioColor(0.55)}, ${ratioColor(0.9)})`,
        }}
      />
    ),
  },
  {
    key: "vehicles",
    label: "Autos",
    swatch: <span className="swatch swatch-car" style={{ background: COLORS.tinta }} />,
    note: "Desde z15",
  },
  {
    key: "buses",
    label: "Buses",
    swatch: <span className="swatch swatch-bus" />,
    note: "Desde z15",
  },
  {
    key: "stops",
    label: "Paraderos y estaciones",
    swatch: <span className="swatch swatch-stop" />,
  },
  {
    key: "buildings",
    label: "Edificios",
    swatch: <span className="swatch swatch-building" />,
  },
  {
    key: "measured",
    label: "Cruces con conteo",
    swatch: <span className="swatch swatch-measured" />,
  },
  {
    key: "onlyMeasured",
    label: "Solo datos medidos",
    swatch: <span className="swatch swatch-line swatch-measured-line" />,
    note: "Oculta las calles estimadas",
  },
];

export function LayersPanel({
  layers,
  onChange,
  zoomHint,
  transitSource = "GTFS DTPM de noviembre 2026",
  trafficSource,
  hasMeasured = false,
}: Props) {
  const [initiallyOpen] = useState(() => window.matchMedia("(min-width: 601px)").matches);
  const rows = ROWS.filter((row) => hasMeasured || !MEASURED_ONLY.has(row.key));
  return (
    <details className="layers panel" open={initiallyOpen}>
      <summary>Capas</summary>
      <ul>
        {rows.map((row) => (
          <li key={row.key}>
            <label>
              <input
                type="checkbox"
                checked={layers[row.key]}
                onChange={(event) => onChange({ ...layers, [row.key]: event.target.checked })}
              />
              {row.swatch}
              <span className="layer-label">{row.label}</span>
              {row.note && (zoomHint || MEASURED_ONLY.has(row.key)) && <span className="layer-note">{row.note}</span>}
            </label>
          </li>
        ))}
      </ul>
      <p className="data-note">
        Autos: {trafficSource ?? "tránsito sintético, sin calibrar"}. Calles y edificios: OpenStreetMap. Buses,
        frecuencias y paraderos: {transitSource}.
      </p>
    </details>
  );
}
