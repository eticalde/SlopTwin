import { type ReactNode, useState } from "react";
import type { Catalog, Features, ProjectResult, Promotor } from "../project";
import type { Applicable } from "../regulations";
import { integer } from "./ResultsPanel";
import { Select } from "./Select";
import { mapStep, MapStepButton } from "./sheetMap";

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
  /** Si se están marcando las esquinas del terreno en el mapa. */
  drawing: boolean;
  onStartDraw: () => void;
  onExample: () => void;
  onFit: () => void;
  applicable?: Applicable[];
  /** Herramientas para sumar semáforos y calles al proyecto; van con sus datos, una vez marcado el terreno. */
  works?: ReactNode;
  /** Situación base del IMIV: una fila más del proyecto, una vez marcado el terreno. */
  base?: ReactNode;
  /** Se llama al abrir los datos del proyecto antes de tener terreno, para que la hoja se abra entera. */
  onOpenFields?: () => void;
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
  drawing,
  areaM2,
  onStartDraw,
  onExample,
  onFit,
}: Pick<Props, "closed" | "drawing" | "areaM2" | "onStartDraw" | "onExample"> & { onFit?: () => void }) {
  if (closed) {
    return (
      <div className="terrain-actions">
        <span>Terreno de {integer.format(areaM2)} m²</span>
        <button type="button" className="secondary" onClick={onStartDraw}>
          Otro terreno
        </button>
      </div>
    );
  }
  return (
    <div className="terrain">
      {drawing ? (
        <p className="scenario-hint" role="status">
          Marca cada esquina en el mapa. La barra de arriba cierra o cancela el terreno.
        </p>
      ) : (
        <button type="button" className="primary wide" onClick={onStartDraw}>
          Dibujar el terreno
        </button>
      )}
      <div className="terrain-alt">
        <button type="button" className="secondary" onClick={onExample}>
          Ver un ejemplo
        </button>
        {onFit && (
          <button type="button" className="secondary" onClick={onFit}>
            ¿Dónde cabe?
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
      <div className="field">
        <span id="tipo-label">Qué es</span>
        <Select value={tipo} options={tipos.map((t) => ({ value: t.id, label: t.nombre }))} onChange={onTipo} labelledBy="tipo-label" />
      </div>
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
        Normas <b>{rules.filter((r) => r.aplica === "si").length} aplican</b>
        <span>, {rules.filter((r) => r.aplica === "depende").length} según el caso</span>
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

/**
 * Pasos 1 y 2 del proyecto dentro de la hoja: el terreno y qué se construye en él.
 *
 * Args:
 *   props: datos del proyecto, el terreno y las acciones de cada paso.
 *
 * Returns:
 *   Las secciones de los pasos, o un aviso si el modelo no está corriendo.
 */
export function ProjectPanel(props: Props) {
  const { catalog, closed } = props;
  const byArea = Boolean(catalog?.tipos.find((t) => t.id === props.tipo)?.constructibilidad);
  // Sin terreno, el paso del proyecto queda en una fila; quien quiera puede elegirlo antes.
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const showFields = closed || fieldsOpen;
  if (!catalog) {
    return (
      <section className="step" aria-labelledby="project-title">
        <h2 id="project-title">Proyecto nuevo</h2>
        <p className="scenario-hint">
          El modelo no está corriendo. Levántalo con <code>python3 apps/model/servidor.py</code> y recarga la página.
        </p>
      </section>
    );
  }
  return (
    <>
      <section className={closed ? "step done" : "step current"} aria-labelledby="step-terrain" {...mapStep("terreno")}>
        <div className="step-head">
          <h2 id="step-terrain">Terreno</h2>
          {closed && <MapStepButton step="terreno" label="Terreno" />}
        </div>
        <Terrain
          closed={closed}
          drawing={props.drawing}
          areaM2={props.areaM2}
          onStartDraw={props.onStartDraw}
          onExample={props.onExample}
          onFit={byArea ? props.onFit : undefined}
        />
      </section>
      <section
        id="step-project-section"
        className={closed ? "step current" : showFields ? "step" : "step step-later"}
        aria-labelledby="step-project"
        {...mapStep("proyecto")}
      >
        <div className="step-head">
          <h2 id="step-project">
            {!showFields && (
              <span className="step-n" aria-hidden="true">
                2
              </span>
            )}
            Proyecto
          </h2>
          {closed ? (
            <MapStepButton step="proyecto" label="Proyecto" />
          ) : (
            <button
              type="button"
              className="step-toggle"
              aria-expanded={fieldsOpen}
              aria-controls="step-project-section"
              onClick={() => {
                if (!fieldsOpen) props.onOpenFields?.();
                setFieldsOpen(!fieldsOpen);
              }}
            >
              {fieldsOpen ? "Ocultar" : "Elegir ahora"}
            </button>
          )}
        </div>
        {showFields ? (
          <>
            <ProjectFields {...props} catalog={catalog} />
            {closed && props.works}
            {props.applicable && <ApplicableList rules={props.applicable} />}
          </>
        ) : (
          <p className="step-later-hint">Se completa después de dibujar el terreno.</p>
        )}
      </section>
      {closed && props.base}
    </>
  );
}

interface SimulateProps {
  closed: boolean;
  drawing: boolean;
  loading: boolean;
  error: string | null;
  onSimulate: () => void;
}

/**
 * Pie fijo de la hoja con «Simular» y, si no se puede, el porqué.
 *
 * Args:
 *   closed: si el terreno ya está cerrado.
 *   drawing: si se están marcando sus esquinas.
 *   loading: si la simulación está en curso.
 *   error: el error de la última simulación.
 *   onSimulate: lanza la simulación.
 *
 * Returns:
 *   El botón y su motivo.
 */
export function SimulateBar({ closed, drawing, loading, error, onSimulate }: SimulateProps) {
  const reason = loading
    ? "Simulando el tránsito con el proyecto…"
    : drawing
      ? "Cierra el terreno para poder simular."
      : closed
        ? "Simula el tránsito de un día con el proyecto."
        : "Falta el terreno: dibújalo o mira un ejemplo.";
  return (
    <div className="simulate-bar">
      <button type="button" className="primary" disabled={!closed || loading} aria-describedby="simulate-reason" onClick={onSimulate}>
        {loading ? "Simulando…" : "Simular"}
      </button>
      <p id="simulate-reason" className="simulate-reason">
        {reason}
      </p>
      {error && (
        <p className="scenario-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Paso del terreno fuera de la zona con modelo: queda a la vista, deshabilitado y con su motivo.
 *
 * Args:
 *   homeName: nombre de la zona donde sí se simulan proyectos.
 *   onGoHome: lleva el mapa a esa zona.
 *
 * Returns:
 *   El paso deshabilitado con su motivo y el botón para cambiar de zona.
 */
export function ProjectsUnavailable({ homeName, onGoHome }: { homeName: string; onGoHome: () => void }) {
  return (
    <section className="step" aria-labelledby="step-terrain">
      <h2 id="step-terrain">Terreno</h2>
      <button type="button" className="primary wide" disabled aria-describedby="projects-reason">
        Dibujar el terreno
      </button>
      <p id="projects-reason" className="simulate-reason">
        Los proyectos se simulan solo en {homeName}, porque el modelo usa esa red. Aquí puedes explorar el tránsito.
      </p>
      <button type="button" className="secondary" onClick={onGoHome}>
        Ir a {homeName}
      </button>
    </section>
  );
}
