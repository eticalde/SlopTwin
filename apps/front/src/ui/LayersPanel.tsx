import { useEffect, useRef, useState } from "react";
import { COLORS, ratioColor } from "../scale";
import type { MetroLine } from "../data";
import type { LayerVisibility } from "../map/render";
import type { IconName } from "../iconShapes";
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

// La ficha muestra el nombre corto; el menú y la flecha usan el completo.
const GROUPS: { id: GroupId; label: string; short: string; icon: IconName }[] = [
  { id: "transito", label: "Tránsito", short: "Tránsito", icon: "speed" },
  { id: "publico", label: "Transporte público", short: "Transporte", icon: "bus" },
  { id: "contexto", label: "Ciudad", short: "Ciudad", icon: "building" },
  { id: "datos", label: "Datos de respaldo", short: "Datos", icon: "imiv" },
];

// Capas que enciende la ficha de un grupo apagado; las demás del grupo quedan en su menú.
const GROUP_TO_PRESET: Record<GroupId, (keyof LayerVisibility)[]> = {
  transito: ["speed", "vehicles", "buses"],
  publico: ["routes", "metro", "stops"],
  contexto: ["signals", "buildings"],
  datos: ["measured", "imiv"],
};

type MenuId = GroupId | "all";

// Ancho de los menús y aire con los bordes de la pantalla.
const GROUP_MENU_W = 320;
const ALL_MENU_W = 600;
const MENU_GAP = 8;
const PHONE_MAX_W = 900;

const SPEED_STOPS = [0.25, 0.4, 0.55, 0.7, 0.85];
const SPEED_GRADIENT = `linear-gradient(90deg, ${SPEED_STOPS.map((s) => ratioColor(s)).join(", ")})`;

const IMIV_KEY = [
  { label: "Aprobado", color: COLORS.marca },
  { label: "Rechazado", color: COLORS.lento },
  { label: "Desistido", color: COLORS.gris },
  { label: "Sin resolución", color: COLORS.papel },
];

/** Leyenda dentro de la fila de la capa, para no tener una caja aparte que sincronizar. */
function RowLegend({ layer }: { layer: keyof LayerVisibility }) {
  if (layer === "speed") {
    return (
      <span className="row-legend">
        <span className="row-legend-ramp" style={{ background: SPEED_GRADIENT }} aria-hidden="true" />
        <span className="row-legend-ticks">
          <span>Lento</span>
          <span>Flujo libre</span>
        </span>
      </span>
    );
  }
  if (layer === "imiv") {
    return (
      <span className="row-legend row-legend-keys">
        {IMIV_KEY.map((k) => (
          <span key={k.label}>
            <i style={{ background: k.color }} aria-hidden="true" />
            {k.label}
          </span>
        ))}
      </span>
    );
  }
  return null;
}

/** Posición fija del menú bajo su botón, sin salirse de la pantalla. */
function menuPlacement(anchor: HTMLElement, menu: MenuId): React.CSSProperties {
  const rect = anchor.getBoundingClientRect();
  const top = rect.bottom + MENU_GAP;
  if (window.innerWidth <= PHONE_MAX_W) return { top, left: MENU_GAP, width: window.innerWidth - 2 * MENU_GAP };
  const width = menu === "all" ? ALL_MENU_W : GROUP_MENU_W;
  const left = Math.max(MENU_GAP, Math.min(rect.left, window.innerWidth - width - MENU_GAP));
  return { top, left, width };
}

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
    key: "agents",
    group: "transito",
    label: "Autos como agentes",
    icon: <Icon name="car" />,
    hint: "Cada auto decide solo, mirando al de adelante y al semáforo; sin esto, los autos siguen el flujo y las colas que calcula el modelo",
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

/** Fichas de los grupos de capas: la ficha prende o apaga su grupo y su flecha abre la lista; «Capas» las muestra todas. */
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
  const [open, setOpen] = useState<MenuId | null>(null);
  const [placement, setPlacement] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key !== "Escape") return;
        trigger.current?.focus();
        setOpen(null);
      } else if (!ref.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggleMenu = (menu: MenuId, button: HTMLButtonElement) => {
    if (open === menu) {
      setOpen(null);
      return;
    }
    trigger.current = button;
    setPlacement(menuPlacement(button, menu));
    setOpen(menu);
  };
  const groupRows = (group: GroupId) => rows.filter((row) => row.group === group);
  const toggleGroup = (group: GroupId) => {
    const items = groupRows(group);
    const on = items.some((row) => layers[row.key]);
    const next = { ...layers };
    for (const row of items) next[row.key] = on ? false : GROUP_TO_PRESET[group].includes(row.key);
    onChange(next);
  };
  const active = rows.filter((row) => layers[row.key]).length;
  const shownGroups = GROUPS.filter((group) => groupRows(group.id).length > 0);
  const menuGroups = open === "all" ? shownGroups : shownGroups.filter((group) => group.id === open);

  return (
    <div ref={ref} className="layer-chips" role="group" aria-label="Capas del mapa">
      <div className="layer-chips-scroll">
        {shownGroups.map((group) => {
          const on = groupRows(group.id).some((row) => layers[row.key]);
          return (
            <div key={group.id} className={on ? "layer-chip on" : "layer-chip"}>
              <button
                type="button"
                className="layer-chip-toggle"
                aria-pressed={on}
                title={`${on ? "Apagar" : "Prender"} ${group.label}`}
                onClick={() => toggleGroup(group.id)}
              >
                <Icon name={group.icon} />
                {group.short}
              </button>
              <button
                type="button"
                className="layer-chip-caret"
                aria-expanded={open === group.id}
                aria-controls="layers-menu"
                aria-label={`Elegir en ${group.label}`}
                title={`Elegir en ${group.label}`}
                onClick={(e) => toggleMenu(group.id, e.currentTarget)}
              >
                <span className="area-chevron" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="layers-open"
        aria-expanded={open === "all"}
        aria-controls="layers-menu"
        onClick={(e) => toggleMenu("all", e.currentTarget)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3 3 8l9 5 9-5-9-5Z" />
          <path d="m3 13 9 5 9-5" />
        </svg>
        Capas
        <span className="layers-more">
          {active} de {rows.length}
        </span>
      </button>
      {open && (
        <div id="layers-menu" className={open === "all" ? "layers-menu all panel" : "layers-menu panel"} style={placement}>
          {menuGroups.map((group) => (
            <fieldset key={group.id}>
              <legend>{group.label}</legend>
              {groupRows(group.id).map((row) => (
                <div key={row.key}>
                  <label className="layer-row">
                    <input type="checkbox" checked={layers[row.key]} onChange={() => onChange({ ...layers, [row.key]: !layers[row.key] })} />
                    {row.icon}
                    <span className="layer-text">
                      <span className="layer-label">{row.label}</span>
                      {row.hint && <small>{row.hint}</small>}
                      <RowLegend layer={row.key} />
                    </span>
                  </label>
                  {row.key === "measured" && layers.measured && (
                    <label className="layer-row layer-sub">
                      <input type="checkbox" checked={layers.onlyMeasured} onChange={() => onChange({ ...layers, onlyMeasured: !layers.onlyMeasured })} />
                      <span className="layer-text">
                        <span className="layer-label">Ocultar calles sin conteo</span>
                        <small>Deja solo las calles cuyo tránsito viene de un conteo real; el resto es estimado</small>
                      </span>
                    </label>
                  )}
                </div>
              ))}
            </fieldset>
          ))}
          {open === "all" && (
            <button type="button" className="layers-reset" onClick={onReset}>
              Volver a las capas iniciales
            </button>
          )}
        </div>
      )}
    </div>
  );
}
