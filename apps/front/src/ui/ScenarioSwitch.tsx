import type { Escenario } from "./ProjectPanel";

export const ESCENARIOS: { id: Escenario; label: string }[] = [
  { id: "base", label: "Sin proyecto" },
  { id: "proyecto", label: "Con proyecto" },
  { id: "diferencia", label: "Diferencia" },
];

interface Props {
  escenario: Escenario;
  onEscenario: (escenario: Escenario) => void;
}

/**
 * Escenario que pinta el mapa, junto a la línea de tiempo.
 *
 * Args:
 *   escenario: el escenario elegido.
 *   onEscenario: elige otro.
 *
 * Returns:
 *   Un grupo de botones de radio.
 */
export function ScenarioSwitch({ escenario, onEscenario }: Props) {
  return (
    <div className="scenario-switch segmented" role="radiogroup" aria-label="Escenario en el mapa">
      {ESCENARIOS.map((e) => (
        <button key={e.id} type="button" role="radio" aria-checked={escenario === e.id} onClick={() => onEscenario(e.id)}>
          {e.label}
        </button>
      ))}
    </div>
  );
}
