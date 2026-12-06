import type { AccessItem, AccessSide } from "../access";
import type { Works, WorkTool } from "../works";

/** Entrada y salida de autos marcadas en el terreno, con las herramientas para marcarlas. */
export interface AccessPanel {
  items: AccessItem[];
  tool: AccessSide | null;
  hint: string | null;
  onTool: (side: AccessSide | null) => void;
  onRemove: (side: AccessSide) => void;
  /** Si el modelo que respondió no leyó los accesos, por ser una versión anterior a ellos. */
  ignored: boolean;
}

interface Props {
  works: Works;
  tool: WorkTool | null;
  /** Puntos ya marcados de la calle que se está trazando. */
  draftPoints: number;
  hint: string | null;
  onTool: (tool: WorkTool | null) => void;
  onRemove: (id: string) => void;
  access: AccessPanel;
  /** Dentro del paso «Proyecto» va como un campo más; suelto, como panel propio. */
  embedded?: boolean;
  /** Por obra, lo que hizo en el último cálculo; vacío si el proyecto no se ha simulado. */
  effects?: Record<string, string>;
  /** Si el proyecto ya se simuló: desde ahí el informe se recalcula con cada obra. */
  evaluated?: boolean;
  /** Si el modelo que respondió no leyó las obras, por ser una versión anterior a ellas. */
  ignored?: boolean;
}

function steps(tool: WorkTool, draftPoints: number): string {
  if (tool === "signal") return "Haz clic en el cruce donde va el semáforo.";
  if (!draftPoints) return "Haz clic en la calle donde parte la calle nueva.";
  return "Haz clic en la calle donde termina. Un clic fuera de las calles agrega una curva.";
}

function accessSteps(side: AccessSide): string {
  return `Haz clic en el borde del terreno por donde ${side === "entrada" ? "entran" : "salen"} los autos.`;
}

/** Por dónde entran y salen los autos del proyecto y qué semáforos y calles suma a la red, con las herramientas para marcarlos en el mapa. */
export function WorksPanel({ works, tool, draftPoints, hint, onTool, onRemove, access, embedded = false, effects = {}, evaluated = false, ignored = false }: Props) {
  const items = [...works.signals, ...works.streets];
  const Frame = embedded ? "div" : "section";
  const title = "Accesos y obras del proyecto";
  const busy = Boolean(tool || access.tool);
  return (
    <Frame className={embedded ? "field works" : "scenarios works panel"} role={embedded ? "group" : undefined} aria-labelledby="works-title">
      {embedded ? <span id="works-title">{title}</span> : <h2 id="works-title">{title}</h2>}
      <div className="works-tools">
        {(["entrada", "salida"] as const).map((side) => (
          <button key={side} type="button" aria-pressed={access.tool === side} onClick={() => access.onTool(access.tool === side ? null : side)}>
            {access.tool === side ? "Cancelar" : `${access.items.some((item) => item.side === side) ? "Mover" : "Marcar"} ${side}`}
          </button>
        ))}
        <button type="button" aria-pressed={tool === "signal"} onClick={() => onTool(tool === "signal" ? null : "signal")}>
          {tool === "signal" ? "Cancelar" : "Agregar semáforo"}
        </button>
        <button type="button" aria-pressed={tool === "street"} onClick={() => onTool(tool === "street" ? null : "street")}>
          {tool === "street" ? "Cancelar" : "Agregar calle"}
        </button>
      </div>
      {access.tool ? (
        <p className="works-hint" role="status">
          {access.hint ?? accessSteps(access.tool)}
        </p>
      ) : tool ? (
        <p className="works-hint" role="status">
          {hint ?? steps(tool, draftPoints)}
        </p>
      ) : (
        items.length + access.items.length === 0 && (
          <p className="works-note works-intro">Marca en el mapa por dónde entran y salen los autos, un semáforo o una calle nueva, y mira cómo cambia el tránsito.</p>
        )
      )}
      {items.length + access.items.length > 0 && (
        <ul className="works-list">
          {access.items.map((item) => (
            <li key={item.side} data-access={item.side}>
              <span>
                {item.label}
                {item.effect && <small className="works-effect">{item.effect}</small>}
              </span>
              <button type="button" onClick={() => access.onRemove(item.side)} aria-label={`Quitar: ${item.label}`}>
                Quitar
              </button>
            </li>
          ))}
          {items.map((item) => (
            <li key={item.id}>
              <span>
                {item.label}
                {effects[item.id] && <small className="works-effect">{effects[item.id]}</small>}
              </span>
              <button type="button" onClick={() => onRemove(item.id)} aria-label={`Quitar: ${item.label}`}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {access.items.length > 0 && !busy && (!evaluated || access.ignored) && (
        <p className="works-note">
          {evaluated
            ? "El modelo que está corriendo no reconoce la entrada y la salida marcadas: los autos del mapa ya pasan por ahí, pero el informe y los colores de las calles no cambian. Reinícialo para que también las usen."
            : "Al simular, los autos del proyecto entran y salen por donde marcaste."}
        </p>
      )}
      {items.length > 0 && !busy && (
        <p className="works-note">
          {!evaluated
            ? "Los autos del mapa ya circulan con estas obras. Al simular, el informe también las considera."
            : ignored
              ? "El modelo que está corriendo no reconoce las obras. Reinícialo para que el informe y los colores las consideren."
              : "El informe y los colores de las calles se recalculan con estas obras."}
        </p>
      )}
    </Frame>
  );
}
