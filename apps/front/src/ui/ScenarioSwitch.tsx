import type { Escenario } from "./ProjectPanel";

export const ESCENARIOS: { id: Escenario; label: string; short: string }[] = [
  { id: "base", label: "Sin proyecto", short: "Sin" },
  { id: "proyecto", label: "Con proyecto", short: "Con" },
  { id: "diferencia", label: "Diferencia", short: "Dif." },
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
        <button key={e.id} type="button" role="radio" aria-checked={escenario === e.id} aria-label={e.label} onClick={() => onEscenario(e.id)}>
          <span className="scenario-long">{e.label}</span>
          <span className="scenario-short" aria-hidden="true">
            {e.short}
          </span>
        </button>
      ))}
    </div>
  );
}
