interface BeforeAfterProps {
  before: number;
  after: number;
  unit: string;
  format: (value: number) => string;
}

/**
 * Dos barras horizontales que comparan el valor de hoy con el del proyecto, sobre la misma escala.
 *
 * Args:
 *   before: valor de hoy.
 *   after: valor con el proyecto.
 *   unit: unidad de medida, para el texto y la frase accesible.
 *   format: formateador del número, p. ej. `integer.format` o `short.format`.
 *
 * Returns:
 *   Las filas "Hoy" y "Con proyecto", con la barra de cada una y su valor al final.
 */
export function BeforeAfter({ before, after, unit, format }: BeforeAfterProps) {
  const scale = Math.max(before, after, 0);
  const width = (value: number) => (scale > 0 ? `${Math.max(0, Math.min(100, (value / scale) * 100))}%` : "0%");
  return (
    <div className="before-after" role="img" aria-label={`Hoy ${format(before)} ${unit}, con proyecto ${format(after)} ${unit}`}>
      <div className="before-after-row">
        <span className="before-after-label">Hoy</span>
        <span className="before-after-track">
          <span className="before-after-fill today" style={{ width: width(before) }} />
        </span>
        <span className="before-after-value">{format(before)} {unit}</span>
      </div>
      <div className="before-after-row">
        <span className="before-after-label">Con proyecto</span>
        <span className="before-after-track">
          <span className="before-after-fill with-project" style={{ width: width(after) }} />
        </span>
        <span className="before-after-value">{format(after)} {unit}</span>
      </div>
    </div>
  );
}
