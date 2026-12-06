import { type ReactNode, useEffect, useRef, useState } from "react";

interface Props {
  legends: ReactNode[];
  /** Se ignora: el panel siempre empieza cerrado. */
  defaultOpen?: boolean;
}

/**
 * Desplegable único de las leyendas del mapa, cerrado al montarse.
 *
 * Args:
 *   legends: leyendas de las capas encendidas.
 *   defaultOpen: se ignora; el panel siempre empieza cerrado.
 *
 * Returns:
 *   El botón de la leyenda y su panel, o nada si no hay leyendas.
 */
export function LegendStack({ legends }: Props) {
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const first = panelRef.current?.querySelector<HTMLElement>("button, a, input, select, textarea, [tabindex]");
    first?.focus();
  }, [open]);

  if (!legends.length) return null;

  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  return (
    <section className="legend-stack" aria-label="Leyendas del mapa" onKeyDown={(event) => event.key === "Escape" && close()}>
      <button
        ref={toggleRef}
        type="button"
        className="legend-toggle"
        aria-expanded={open}
        aria-controls="legend-panel"
        aria-label={`${legends.length} leyendas activas`}
        onClick={() => setOpen((value) => !value)}
      >
        Leyenda <span className="legend-count">{legends.length}</span>
        <span className="area-chevron" aria-hidden="true" />
      </button>
      {open && (
        <div ref={panelRef} id="legend-panel" className="legend-panel" role="region" aria-label="Leyendas del mapa">
          {legends}
        </div>
      )}
    </section>
  );
}
