import { useEffect, useRef, useState } from "react";
import type { MetroLine } from "../data";
import type { LayerVisibility } from "../map/render";
import { Icon } from "./icons";

interface Props {
  layers: LayerVisibility;
  onChange: (layers: LayerVisibility) => void;
  onReset: () => void;
  hasMeasured?: boolean;
  metroLines?: MetroLine[];
  hasSignals?: boolean;
  hasImiv?: boolean;
  hasSensitive?: boolean;
  hasZones?: boolean;
}

type GroupId = "transito" | "publico" | "contexto" | "datos";

const GROUPS: { id: GroupId; label: string }[] = [
  { id: "transito", label: "Tránsito" },
  { id: "publico", label: "Transporte público" },
  { id: "contexto", label: "Ciudad" },
  { id: "datos", label: "Datos de respaldo" },
];

interface Row {
  key: keyof LayerVisibility;
  group: GroupId;
  label: string;
  icon: React.ReactNode;
  hint?: string;
  measuredOnly?: boolean;
  metroOnly?: boolean;
  signalsOnly?: boolean;
  imivOnly?: boolean;
  sensitiveOnly?: boolean;
  zonesOnly?: boolean;
}

const ROWS: Row[] = [
  {
    key: "speed",
    group: "transito",
    label: "Velocidad",
    icon: <Icon name="speed" />,
    hint: "Color de cada calle según su velocidad respecto del flujo libre",
  },
  {
    key: "vehicles",
    group: "transito",
    label: "Autos",
    icon: <Icon name="car" />,
    hint: "Autos en movimiento; aparecen al acercar el mapa",
  },
  {
    key: "buses",
    group: "transito",
    label: "Buses",
    icon: <Icon name="bus" />,
    hint: "Buses en movimiento; aparecen al acercar el mapa",
  },
  {
    key: "routes",
    group: "publico",
    label: "Recorridos",
    icon: <Icon name="route" />,
    hint: "Trazado de los recorridos que pasan por la zona visible",
  },
  {
    key: "metro",
    group: "publico",
    label: "Metro",
    icon: <Icon name="metro" />,
    hint: "Líneas de Metro con su número y color",
    metroOnly: true,
  },
  {
    key: "signals",
    group: "contexto",
    label: "Semáforos",
    icon: <Icon name="signal" />,
    hint: "Cruces con semáforo, según OpenStreetMap",
    signalsOnly: true,
  },
  {
    key: "stops",
    group: "publico",
    label: "Paraderos",
    icon: <Icon name="stop" />,
    hint: "Paraderos y estaciones; los de bus se ven desde zoom 16",
  },
  {
    key: "sources",
    group: "contexto",
    label: "Accesos",
    icon: <Icon name="parking" />,
    hint: "Estacionamientos, comercio, colegios e industrias por donde entran y salen autos; se ven desde zoom 15,5",
  },
  {
    key: "buildings",
    group: "contexto",
    label: "Edificios",
    icon: <Icon name="building" />,
  },
  {
    key: "measured",
    group: "datos",
    label: "Conteos",
    icon: <Icon name="count" />,
    hint: "Cruces con conteo de un estudio de impacto vial aprobado",
    measuredOnly: true,
  },
  {
    key: "imiv",
    group: "datos",
    label: "IMIV",
    icon: <Icon name="imiv" />,
    hint: "Informes de mitigación del MTT: índigo aprobado, rojo rechazado, gris desistido y blanco sin resolución leída",
    imivOnly: true,
  },
  {
    key: "sensitive",
    group: "contexto",
    label: "Sensibles",
    icon: <Icon name="school" />,
    hint: "Colegios, jardines infantiles y centros de salud, según OpenStreetMap",
    sensitiveOnly: true,
  },
  {
    key: "zones",
    group: "contexto",
    label: "Zonas",
    icon: <Icon name="zones" />,
    hint: "Zonas del plan regulador comunal: qué se puede construir en cada una",
    zonesOnly: true,
  },
];

export function LayersPanel({
  layers,
  onChange,
  onReset,
  hasMeasured = false,
  metroLines = [],
  hasSignals = false,
  hasImiv = false,
  hasSensitive = false,
  hasZones = false,
}: Props) {
  const rows = ROWS.filter(
    (row) =>
      (hasMeasured || !row.measuredOnly) &&
      (metroLines.length > 0 || !row.metroOnly) &&
      (hasSignals || !row.signalsOnly) &&
      (hasImiv || !row.imivOnly) &&
      (hasSensitive || !row.sensitiveOnly) &&
      (hasZones || !row.zonesOnly),
  );
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const active = rows.filter((row) => layers[row.key]).length;
  return (
    <nav ref={ref} className="layer-bar" aria-label="Capas del mapa">
      <button
        type="button"
        className="layers-open panel"
        aria-expanded={open}
        aria-controls="layers-menu"
        onClick={() => setOpen(!open)}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3 3 8l9 5 9-5-9-5Z" />
          <path d="m3 13 9 5 9-5" />
        </svg>
        Capas
        <span className="layers-active" aria-hidden="true">
          {rows
            .filter((row) => layers[row.key])
            .map((row) => (
              <span key={row.key} title={row.label}>
                {row.icon}
              </span>
            ))}
        </span>
        <span className="layers-more">
          {active} de {rows.length}
        </span>
      </button>
      {open && (
        <div id="layers-menu" className="layers-menu panel">
          {GROUPS.map((group) => {
            const items = rows.filter((row) => row.group === group.id);
            if (!items.length) return null;
            return (
              <fieldset key={group.id}>
                <legend>{group.label}</legend>
                {items.map((row) => (
                  <div key={row.key}>
                    <label className="layer-row">
                      <input
                        type="checkbox"
                        checked={layers[row.key]}
                        onChange={() =>
                          onChange({ ...layers, [row.key]: !layers[row.key] })
                        }
                      />
                      {row.icon}
                      <span className="layer-text">
                        <span className="layer-label">{row.label}</span>
                        {row.hint && <small>{row.hint}</small>}
                      </span>
                    </label>
                    {row.key === "measured" && layers.measured && (
                      <label className="layer-row layer-sub">
                        <input
                          type="checkbox"
                          checked={layers.onlyMeasured}
                          onChange={() =>
                            onChange({
                              ...layers,
                              onlyMeasured: !layers.onlyMeasured,
                            })
                          }
                        />
                        <span className="layer-text">
                          <span className="layer-label">
                            Ocultar calles sin conteo
                          </span>
                          <small>
                            Deja solo las calles cuyo tránsito viene de un
                            conteo real; el resto es estimado
                          </small>
                        </span>
                      </label>
                    )}
                  </div>
                ))}
              </fieldset>
            );
          })}
          <button type="button" className="layers-reset" onClick={onReset}>
            Volver a las capas iniciales
          </button>
        </div>
      )}
    </nav>
  );
}
