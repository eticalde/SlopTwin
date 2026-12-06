import type { ReactNode } from "react";
import type { Catalog, Features, ProjectResult, Promotor } from "../project";
import type { Applicable } from "../regulations";
import { integer } from "./ResultsPanel";

interface FieldsProps {
  catalog: Catalog;
  areaM2: number;
  promotor: Promotor;
  onPromotor: (promotor: Promotor) => void;
  tipo: string;
  onTipo: (tipo: string) => void;
  features: Features;
  onFeatures: (features: Features) => void;
  result: ProjectResult | null;
}

interface Props extends Omit<FieldsProps, "catalog"> {
  catalog: Catalog | null;
  closed: boolean;
  onStartDraw: () => void;
  onExample: () => void;
  onFit: () => void;
  onSimulate: () => void;
  loading: boolean;
  error: string | null;
  applicable?: Applicable[];
  /** Herramientas para sumar semáforos y calles al proyecto; van con sus datos, una vez marcado el terreno. */
  works?: ReactNode;
}

export type Escenario = "base" | "proyecto" | "diferencia";

const PROMOTORES: { id: Promotor; label: string }[] = [
  { id: "privado", label: "Privado" },
  { id: "publico", label: "Público" },
];

export function NumberField({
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

function Terrain({
  closed,
  areaM2,
  onStartDraw,
  onExample,
  onFit,
}: Pick<Props, "closed" | "areaM2" | "onStartDraw" | "onExample"> & { onFit?: () => void }) {
  return (
    <div className="terrain">
      {closed ? (
        <div className="terrain-actions">
          <span>Terreno de {integer.format(areaM2)} m²</span>
          <button type="button" onClick={onStartDraw}>
            Dibujarlo de nuevo
          </button>
        </div>
      ) : (
        <button type="button" className="primary wide" onClick={onStartDraw}>
          Dibujar el terreno
        </button>
      )}
      <div className="terrain-alt">
        <button type="button" className="example-link" onClick={onExample}>
          Ver un ejemplo
        </button>
        {onFit && (
          <button type="button" className="example-link" onClick={onFit}>
            Buscar dónde cabe
          </button>
        )}
      </div>
    </div>
  );
}

interface DrawBarProps {
  points: number;
  onClose: () => void;
  onCancel: () => void;
}

/** Barra flotante mientras se marcan las esquinas del terreno en el mapa. */
export function DrawBar({ points, onClose, onCancel }: DrawBarProps) {
  return (
    <div className="draw-bar panel" role="status">
      <p>
        <strong>Marca cada esquina del terreno.</strong> Para cerrarlo, vuelve a la primera.
      </p>
      <span className="draw-count">{points === 1 ? "1 esquina" : `${points} esquinas`}</span>
      <button type="button" className="primary" disabled={points < 3} onClick={onClose}>
        Cerrar el terreno
      </button>
      <button type="button" onClick={onCancel}>
        Cancelar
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
                {p.estado === "corregido" && <span className="verdict ok">Corregido por el agente</span>}
                {p.estado === "sin_fuente" && <span className="verdict pending">Sin fuente</span>}
              </dt>
              <dd>
                {p.organismo}. {p.cuando}
              </dd>
              <dd className="norma">{p.norma}</dd>
              {p.cita && (
                <dd className="norma">
                  «{p.cita}» ({p.fuente})
                </dd>
              )}
              {p.nota && <dd className="norma">{p.nota}</dd>}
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

/** Qué es el proyecto y cuánto mide; lo comparten el panel inicial y la evaluación. */
export function ProjectFields(props: FieldsProps) {
  const { catalog, promotor, onPromotor, tipo, onTipo, features, onFeatures, result } = props;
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

  return (
    <>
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
    </>
  );
}

/** Normas que el proyecto deberá cumplir, visibles antes de simular: punto lleno si aplica, hueco si depende. */
function ApplicableList({ rules }: { rules: Applicable[] }) {
  return (
    <details className="applicable">
      <summary>
        Normas que deberá cumplir <b>{rules.filter((r) => r.aplica === "si").length}</b>
        <span> + {rules.filter((r) => r.aplica === "depende").length} según el caso</span>
      </summary>
      <ul>
        {rules.map((r) => (
          <li key={r.id} className={`applicable-${r.aplica}`} title={r.norma}>
            <span className="applicable-dot" aria-hidden="true" />
            <span>
              <b>{r.nombre}</b>
              <small>{r.motivo}</small>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ProjectPanel(props: Props) {
  const { catalog, closed, onSimulate, loading, error } = props;
  const byArea = Boolean(catalog?.tipos.find((t) => t.id === props.tipo)?.constructibilidad);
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
  return (
    <ol className="steps scenarios" aria-label="Proyecto nuevo">
      <li className={closed ? "step panel done" : "step panel current"}>
        <h2>
          <span className="step-n" aria-hidden="true">{closed ? "✓" : "1"}</span>
          Terreno
        </h2>
        <Terrain
          closed={closed}
          areaM2={props.areaM2}
          onStartDraw={props.onStartDraw}
          onExample={props.onExample}
          onFit={byArea ? props.onFit : undefined}
        />
      </li>
      <li className="step panel">
        <h2>
          <span className="step-n" aria-hidden="true">2</span>
          Proyecto
        </h2>
        <ProjectFields {...props} catalog={catalog} />
        {closed && props.works}
        {props.applicable && <ApplicableList rules={props.applicable} />}
      </li>
      <li className={closed ? "step panel current" : "step panel"}>
        <h2>
          <span className="step-n" aria-hidden="true">3</span>
          Resultado
        </h2>
        <button type="button" className="primary wide" disabled={!closed || loading} onClick={onSimulate}>
          {loading ? "Simulando…" : closed ? "Simular" : "Simular (falta el terreno)"}
        </button>
        {error && (
          <p className="scenario-error" role="alert">
            {error}
          </p>
        )}
      </li>
    </ol>
  );
}
