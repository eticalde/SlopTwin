import { type ReactNode, useState } from "react";

interface Props {
  legends: ReactNode[];
  /** Abierta al montarse: en escritorio sí, en el teléfono cerrada para no tapar el mapa. */
  defaultOpen: boolean;
}

/**
 * Pila de leyendas de igual ancho que se pliega en un botón y se abre hacia arriba.
 *
 * Args:
 *   legends: leyendas de las capas encendidas.
 *   defaultOpen: si empieza abierta.
 *
 * Returns:
 *   La pila con su botón, o nada si no hay leyendas.
 */
export function LegendStack({ legends, defaultOpen }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  if (!legends.length) return null;
  return (
    <section className="legend-stack" aria-label="Leyendas del mapa">
      <button type="button" className="legend-toggle" aria-expanded={open} aria-controls="legend-list" onClick={() => setOpen(!open)}>
        Leyenda <span className="legend-count">{legends.length}</span>
        <span className="area-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div id="legend-list" className="legend-list">
          {legends}
        </div>
      )}
    </section>
  );
}
