import type { FitCell, FitMap } from "../project";
import { integer } from "./ResultsPanel";

interface Props {
  tipoNombre: string;
  fit: FitMap | null;
  loading: boolean;
  error: string | null;
  size: number;
  onSize: (size: number) => void;
  hover: FitCell | null;
  onClose: () => void;
}

export function FitPanel({ tipoNombre, fit, loading, error, size, onSize, hover, onClose }: Props) {
  const niveles = fit?.niveles ?? [];
  const index = Math.max(0, niveles.indexOf(size));
  const fits = fit ? fit.celdas.filter((c) => c.max_m2 >= size).length : 0;
  const total = fit?.celdas.length ?? 0;
  const pct = total ? Math.round((fits / total) * 100) : 0;
  return (
    <section className="scenarios panel fit-panel" aria-labelledby="fit-title" aria-busy={loading}>
      <div className="fit-head">
        <h2 id="fit-title">¿Dónde cabe?</h2>
        <button type="button" className="fit-close" onClick={onClose} aria-label="Volver al proyecto">
          ×
        </button>
      </div>
      <p className="scenario-hint">
        Cada cuadro mide {fit?.celda.m ?? 250} m. En verde, donde un {tipoNombre.toLowerCase()} de este tamaño pasa los criterios
        del DS 30 entrando por la calle más cercana.
      </p>
      {error && (
        <p className="scenario-error" role="alert">
          {error}
        </p>
      )}
      {loading && !fit && (
        <div className="fit-loading">
          <span className="kpi-skeleton" />
          <p>Simulando cada cuadro de la comuna. Toma unos 20 segundos.</p>
        </div>
      )}
      {fit && (
        <>
          <label className="field fit-size">
            <span>Superficie construida</span>
            <div className="fit-size-row">
              <input
                type="range"
                min={0}
                max={niveles.length - 1}
                step={1}
                value={index}
                onChange={(e) => onSize(niveles[Number(e.target.value)])}
                aria-valuetext={`${integer.format(size)} m²`}
              />
              <output>{integer.format(size)} m²</output>
            </div>
          </label>
          <p className="fit-summary">
            <strong>{pct} %</strong> de la comuna aguanta este tamaño.
          </p>
          <ul className="fit-legend">
            <li>
              <span className="fit-swatch fits" aria-hidden="true" />
              Cumple <strong>{fits}</strong>
            </li>
            <li>
              <span className="fit-swatch" aria-hidden="true" />
              No cumple <strong>{total - fits}</strong>
            </li>
          </ul>
          {hover ? (
            <p className={hover.max_m2 >= size ? "fit-cell fits" : "fit-cell"}>
              {hover.max_m2 > 0 ? (
                <>
                  Este cuadro aguanta hasta <strong>{integer.format(hover.max_m2)} m²</strong> con acceso por {hover.acceso}.
                </>
              ) : (
                <>Aquí no cumple ni el tamaño más chico.</>
              )}
              {hover.tope && hover.max_m2 < size && <> Con más superficie se satura {hover.tope}.</>}
            </p>
          ) : (
            <p className="scenario-hint fit-hint">Pasa el mouse por un cuadro para ver cuánto aguanta y haz clic para evaluarlo.</p>
          )}
        </>
      )}
    </section>
  );
}
