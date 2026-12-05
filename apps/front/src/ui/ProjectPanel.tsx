import type { Catalog, Features, ProjectResult } from "../project";
import { integer, MetricsTable } from "./ScenarioPanel";

interface Props {
  catalog: Catalog | null;
  points: number;
  areaM2: number;
  drawing: boolean;
  closed: boolean;
  onStartDraw: () => void;
  onCloseDraw: () => void;
  onCancelDraw: () => void;
  tipo: string;
  onTipo: (tipo: string) => void;
  features: Features;
  onFeatures: (features: Features) => void;
  onSimulate: () => void;
  result: ProjectResult | null;
  loading: boolean;
  error: string | null;
  diff: boolean;
  onDiff: (diff: boolean) => void;
}

function NumberField({
  label,
  unit,
  value,
  step,
  onChange,
}: {
  label: string;
  unit: string;
  value: number | undefined;
  step: number;
  onChange: (value: number | undefined) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="field-input">
        <input
          type="number"
          min={0}
          step={step}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
        />
        <small>{unit}</small>
      </span>
    </label>
  );
}

function Terrain({ points, areaM2, drawing, closed, onStartDraw, onCloseDraw, onCancelDraw }: Props) {
  if (drawing) {
    return (
      <div className="terrain">
        <p className="scenario-hint">
          Haz clic en el mapa en cada esquina del terreno. Para cerrarlo, vuelve a la primera esquina.
        </p>
        <div className="terrain-actions">
          <span>{points === 1 ? "1 esquina" : `${points} esquinas`}</span>
          <button type="button" className="primary" disabled={points < 3} onClick={onCloseDraw}>
            Cerrar el terreno
          </button>
          <button type="button" onClick={onCancelDraw}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }
  if (closed) {
    return (
      <div className="terrain terrain-actions">
        <span>Terreno de {integer.format(areaM2)} m²</span>
        <button type="button" onClick={onStartDraw}>
          Dibujarlo de nuevo
        </button>
      </div>
    );
  }
  return (
    <div className="terrain">
      <button type="button" className="primary wide" onClick={onStartDraw}>
        Dibujar el terreno
      </button>
    </div>
  );
}

function Requirements({ result }: { result: ProjectResult }) {
  const notSimulated = result.kpis.filter((k) => !k.simulable);
  return (
    <>
      <h3>Qué te van a exigir</h3>
      <ul className="requirements">
        {result.permisos.map((p) => (
          <li key={p.nombre}>
            <div className="requirement-head">
              <strong>{p.resultado ?? p.nombre}</strong>
              {p.estado === "por_verificar" && <span className="verdict pending">Por verificar</span>}
            </div>
            <span>
              {p.organismo}. {p.cuando}
            </span>
            <small>{p.norma}</small>
          </li>
        ))}
      </ul>
      {notSimulated.length > 0 && (
        <>
          <h3>Exigidos, no simulados</h3>
          <ul className="requirements">
            {notSimulated.map((k) => (
              <li key={k.id}>
                <strong>{k.nombre}</strong>
                <span>{k.umbral}</span>
                <small>{k.norma}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export function ProjectPanel(props: Props) {
  const { catalog, closed, tipo, onTipo, features, onFeatures, onSimulate, result, loading, error, diff, onDiff } = props;
  if (!catalog) {
    return (
      <section className="scenarios panel" aria-labelledby="project-title">
        <h2 id="project-title">Proyecto nuevo</h2>
        <p className="scenario-hint">
          El modelo no está corriendo. Levántalo con <code>python3 apps/model/servidor.py</code> y recarga la página.
        </p>
      </section>
    );
  }
  const type = catalog.tipos.find((t) => t.id === tipo);
  const shown = result?.tipo === tipo ? result.caracteristicas : null;
  const estimate = type && props.areaM2 ? Math.max(100, Math.round((props.areaM2 * type.constructibilidad) / 100) * 100) : undefined;
  const superficie = features.superficie_m2 ?? shown?.superficie_m2 ?? estimate;
  const estacionamientos =
    features.estacionamientos ??
    shown?.estacionamientos ??
    (superficie && type ? Math.round((superficie * type.estacionamientos_por_100m2) / 100) : undefined);
  const calles = result?.calles_cercanas ?? [];

  return (
    <section className="scenarios panel" aria-labelledby="project-title">
      <h2 id="project-title">Proyecto nuevo</h2>
      <Terrain {...props} />
      <label className="field">
        <span>Qué es</span>
        <select value={tipo} onChange={(e) => onTipo(e.target.value)}>
          {catalog.tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      </label>
      <NumberField
        label="Superficie construida"
        unit="m²"
        step={500}
        value={superficie}
        onChange={(v) => onFeatures({ ...features, superficie_m2: v })}
      />
      <NumberField
        label="Estacionamientos"
        unit="autos"
        step={50}
        value={estacionamientos}
        onChange={(v) => onFeatures({ ...features, estacionamientos: v })}
      />
      <label className="field">
        <span>Acceso de autos por</span>
        <select
          value={features.acceso ?? result?.caracteristicas.acceso ?? ""}
          disabled={!calles.length}
          onChange={(e) => onFeatures({ ...features, acceso: e.target.value })}
        >
          {!calles.length && <option value="">La calle más cercana</option>}
          {calles.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
      {!result && (
        <button type="button" className="primary wide" disabled={!closed || loading} onClick={onSimulate}>
          {loading ? "Simulando…" : "Simular"}
        </button>
      )}
      {error && (
        <p className="scenario-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="scenario-metrics" aria-busy={loading}>
          <label className="diff-toggle">
            <input type="checkbox" checked={diff} onChange={(e) => onDiff(e.target.checked)} />
            Ver la diferencia con la situación sin proyecto
          </label>
          <p className="scenario-headline">
            {integer.format(result.metricas.viajes_auto_punta)} autos por hora en la punta:{" "}
            {result.metricas.viajes_auto_punta >= 20 ? `IMIV ${result.metricas.categoria_imiv}` : "no requiere IMIV"}
            {loading && <span className="updating"> (actualizando…)</span>}
          </p>
          <MetricsTable periodos={result.periodos} criterios={result.criterios} metricas={result.metricas} />
          <Requirements result={result} />
          <details className="scenario-assumptions">
            <summary>Supuestos</summary>
            <ul>
              {result.supuestos.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
