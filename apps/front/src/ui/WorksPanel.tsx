import type { Works, WorkTool } from "../works";

interface Props {
  works: Works;
  tool: WorkTool | null;
  /** Puntos ya marcados de la calle que se está trazando. */
  draftPoints: number;
  hint: string | null;
  onTool: (tool: WorkTool | null) => void;
  onRemove: (id: string) => void;
  /** Dentro del paso «Proyecto» va como un campo más; suelto, como panel propio. */
  embedded?: boolean;
}

function steps(tool: WorkTool, draftPoints: number): string {
  if (tool === "signal") return "Haz clic en el cruce donde va el semáforo.";
  if (!draftPoints) return "Haz clic en la calle donde parte la calle nueva.";
  return "Haz clic en la calle donde termina. Un clic fuera de las calles agrega una curva.";
}

/** Semáforos y calles que el proyecto suma a la red, con las herramientas para marcarlos en el mapa. */
export function WorksPanel({ works, tool, draftPoints, hint, onTool, onRemove, embedded = false }: Props) {
  const items = [...works.signals, ...works.streets];
  const Frame = embedded ? "div" : "section";
  return (
    <Frame className={embedded ? "field works" : "scenarios works panel"} role={embedded ? "group" : undefined} aria-labelledby="works-title">
      {embedded ? <span id="works-title">Obras del proyecto</span> : <h2 id="works-title">Obras del proyecto</h2>}
      <div className="works-tools">
        <button type="button" aria-pressed={tool === "signal"} onClick={() => onTool(tool === "signal" ? null : "signal")}>
          {tool === "signal" ? "Cancelar" : "Agregar semáforo"}
        </button>
        <button type="button" aria-pressed={tool === "street"} onClick={() => onTool(tool === "street" ? null : "street")}>
          {tool === "street" ? "Cancelar" : "Agregar calle"}
        </button>
      </div>
      {tool ? (
        <p className="works-hint" role="status">
          {hint ?? steps(tool, draftPoints)}
        </p>
      ) : (
        items.length === 0 && <p className="works-note">Marca en el mapa un semáforo o una calle nueva y mira cómo cambia el tránsito.</p>
      )}
      {items.length > 0 && (
        <ul className="works-list">
          {items.map((item) => (
            <li key={item.id}>
              <span>{item.label}</span>
              <button type="button" onClick={() => onRemove(item.id)} aria-label={`Quitar: ${item.label}`}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && !tool && (
        <p className="works-note">Los autos del mapa ya circulan con estas obras. El veredicto del IMIV todavía no las considera.</p>
      )}
    </Frame>
  );
}
