import type { Catalog, Features, ProjectResult, Promotor } from "../project";
import { integer } from "./ResultsPanel";

interface Props {
  catalog: Catalog | null;
  points: number;
  areaM2: number;
  drawing: boolean;
  closed: boolean;
  onStartDraw: () => void;
  onCloseDraw: () => void;
  onCancelDraw: () => void;
  promotor: Promotor;
  onPromotor: (promotor: Promotor) => void;
  tipo: string;
  onTipo: (tipo: string) => void;
  features: Features;
  onFeatures: (features: Features) => void;
  onSimulate: () => void;
  result: ProjectResult | null;
  loading: boolean;
  error: string | null;
  escenario: Escenario;
  onEscenario: (escenario: Escenario) => void;
}

export type Escenario = "base" | "proyecto" | "diferencia";

const PROMOTORES: { id: Promotor; label: string }[] = [
  { id: "privado", label: "Privado" },
  { id: "publico", label: "Público" },
];

const ESCENARIOS: { id: Escenario; label: string }[] = [
  { id: "base", label: "Sin proyecto" },
  { id: "proyecto", label: "Con proyecto" },
  { id: "diferencia", label: "Diferencia" },
];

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

export function Requirements({ result }: { result: ProjectResult }) {
  const notSimulated = result.kpis.filter((k) => !k.simulable);
  return (
    <>
      <details className="results-section" open>
        <summary>Qué te van a exigir</summary>
        <dl className="summary-list">
          {result.permisos.map((p) => (
            <div key={p.nombre}>
              <dt>
                {p.resultado ?? p.nombre}
                {p.estado === "por_verificar" && <span className="verdict pending">Por verificar</span>}
              </dt>
              <dd>
                {p.organismo}. {p.cuando}
              </dd>
              <dd className="norma">{p.norma}</dd>
            </div>
          ))}
        </dl>
      </details>
      {notSimulated.length > 0 && (
        <details className="results-section">
          <summary>Exigidos que el gemelo no simula ({notSimulated.length})</summary>
          <dl className="summary-list">
            {notSimulated.map((k) => (
              <div key={k.id}>
                <dt>{k.nombre}</dt>
                <dd>{k.umbral}</dd>
                <dd className="norma">{k.norma}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </>
  );
}

function shownPark(result: ProjectResult | null, tipo: string) {
  return result?.tipo === tipo ? result.caracteristicas.area_verde_m2 : 0;
}

export function ProjectPanel(props: Props) {
  const { catalog, closed, promotor, onPromotor, tipo, onTipo, features, onFeatures, onSimulate, result, loading, error, escenario, onEscenario } =
    props;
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
  const tipos = catalog.tipos.filter((t) => (t.promotor ?? ["privado"]).includes(promotor));
  const parque = tipo === "parque";
  const areaVerde = features.area_verde_m2 ?? (shownPark(result, tipo) || Math.round(props.areaM2) || undefined);
  const shown = result?.tipo === tipo ? result.caracteristicas : null;
  const estimate =
    type && !type.constructibilidad
      ? 0
      : type && props.areaM2
        ? Math.max(100, Math.round((props.areaM2 * type.constructibilidad) / 100) * 100)
        : undefined;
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
      <div className="field">
        <span id="promotor-label">Quién lo promueve</span>
        <div className="segmented" role="radiogroup" aria-labelledby="promotor-label">
          {PROMOTORES.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={promotor === p.id} onClick={() => onPromotor(p.id)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>Qué es</span>
        <select value={tipo} onChange={(e) => onTipo(e.target.value)}>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nombre}
            </option>
          ))}
        </select>
      </label>
      {parque ? (
        <div className="field-row">
          <NumberField
            label="Área verde"
            unit="m²"
            step={500}
            value={areaVerde}
            onChange={(v) => onFeatures({ ...features, area_verde_m2: v })}
          />
          <NumberField
            label="Baños o sede"
            unit="m²"
            step={50}
            value={superficie}
            onChange={(v) => onFeatures({ ...features, superficie_m2: v })}
          />
        </div>
      ) : (
        <div className="field-row">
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
        </div>
      )}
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
        <div className="segmented" role="radiogroup" aria-label="Qué mostrar en el mapa">
          {ESCENARIOS.map((e) => (
            <button
              key={e.id}
              type="button"
              role="radio"
              aria-checked={escenario === e.id}
              onClick={() => onEscenario(e.id)}
            >
              {e.label}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
