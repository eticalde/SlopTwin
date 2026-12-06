import { type ReactNode, useState } from "react";
import type { Catalog, Features, ProjectResult, Promotor } from "../project";
import type { Rule } from "../regulations";
import { integer } from "./ResultsPanel";
import { Select } from "./Select";
import { NormasList, ruleVerdicts } from "./NormasList";
import { mapStep, MapStepButton } from "./sheetMap";
import { VerdictCounts } from "./status";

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
  /** En la hoja va compacto: promotor y tipo en una fila, dimensiones plegadas. */
  compact?: boolean;
}

interface Props extends Omit<FieldsProps, "catalog"> {
  catalog: Catalog | null;
  closed: boolean;
  /** Si se están marcando las esquinas del terreno en el mapa. */
  drawing: boolean;
  /** Esquinas ya marcadas, para la línea de dibujo. */
  points?: number;
  onStartDraw: () => void;
  /** Ejemplos listos para simular, a la vista en el inicio. */
  examples: ExampleOption[];
  onExample: (id: string) => void;
  /** Vuelve al inicio: borra el terreno y lo que se había elegido. */
  onHome: () => void;
  /** Normas del proyecto, con la misma lista que la evaluación. */
  rules?: Rule[];
  /** Herramientas para sumar semáforos y calles al proyecto; van con sus datos, una vez marcado el terreno. */
  works?: ReactNode;
  /** Situación base del IMIV: una fila más del proyecto, una vez marcado el terreno. */
  base?: ReactNode;
  /** Se llama al abrir los datos del proyecto antes de tener terreno, para que la hoja se abra entera. */
  onOpenFields?: () => void;
}

/** Ejemplo que se ofrece en el inicio. */
export interface ExampleOption {
  id: string;
  nombre: string;
  detalle: string;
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
  points,
  areaM2,
  onStartDraw,
}: Pick<Props, "closed" | "drawing" | "areaM2" | "onStartDraw"> & { points?: number }) {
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
  if (drawing) {
    return (
      <p className="terrain-marking">
        Marcando terreno{points ? ` · ${points === 1 ? "1 esquina" : `${points} esquinas`}` : ""}
      </p>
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

function shownPark(result: ProjectResult | null, tipo: string) {
  return result?.tipo === tipo ? result.caracteristicas.area_verde_m2 : 0;
}

/** Qué es el proyecto y cuánto mide; lo comparten el panel inicial y la evaluación. */
export function ProjectFields(props: FieldsProps) {
  const { catalog, promotor, onPromotor, tipo, onTipo, features, onFeatures, result, compact = false } = props;
  const type = catalog.tipos.find((t) => t.id === tipo);
  const tipos = catalog.tipos.filter((t) => (t.promotor ?? ["privado"]).includes(promotor));
  const parque = tipo === "parque";
  // Sin área verde escrita, o con cero, el modelo usa el terreno entero: el campo muestra ese valor.
  const areaVerde = features.area_verde_m2 || shownPark(result, tipo) || Math.round(props.areaM2) || undefined;
  const shown = result?.tipo === tipo ? result.caracteristicas : null;
  const parkingRange = (!parque && shown && result?.base_viajes?.estacionamientos_rango) || null;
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

  const identity = (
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
    </>
  );

  const numbers = (
    <>
      <div className="field-row">
        {parque ? (
          <>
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
          </>
        ) : (
          <>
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
          </>
        )}
      </div>
      {parque && (
        <p className="scenario-hint field-hint">
          El área verde cambia los indicadores de beneficio público. Los viajes en auto salen de «Baños o sede».
        </p>
      )}
      {parkingRange && shown && (
        <p className="scenario-hint field-hint">
          Estacionamientos de referencia: {integer.format(shown.estacionamientos_referencia)}. Entre {integer.format(parkingRange[0])} y{" "}
          {integer.format(parkingRange[1])} cambian los viajes en auto; con menos o con más, ya no.
        </p>
      )}
    </>
  );

  if (compact) {
    const summary = parque
      ? `Ajustar dimensiones · ${integer.format(areaVerde ?? 0)} m² de área verde · ${integer.format(superficie ?? 0)} m² de baños o sede`
      : `Ajustar dimensiones · ${integer.format(superficie ?? 0)} m² · ${integer.format(estacionamientos ?? 0)} autos`;
    return (
      <>
        <div className="field-inline">{identity}</div>
        <details className="disclosure field-details">
          <summary>{summary}</summary>
          {numbers}
        </details>
      </>
    );
  }

  return (
    <>
      {identity}
      {numbers}
    </>
  );
}

/** Normas del proyecto antes de simular, plegadas en una fila con su conteo. */
function RulesPreview({ rules }: { rules: Rule[] }) {
  return (
    <details className="disclosure rules-preview">
      <summary>
        Normas <VerdictCounts list={ruleVerdicts(rules)} />
      </summary>
      <NormasList rules={rules} showCounts={false} />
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
  // El inicio ofrece crear un proyecto o abrir un ejemplo; al crear se ven los datos y el terreno.
  const [creating, setCreating] = useState(false);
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
  if (!closed && !props.drawing && !creating) {
    return (
      <section className="step start" aria-labelledby="start-title">
        <h2 id="start-title">Evalúa un proyecto</h2>
        <p className="start-lead">Elige qué se construye y dónde. Inercia simula el tránsito y revisa las normas.</p>
        <button
          type="button"
          className="primary wide"
          onClick={() => {
            props.onOpenFields?.();
            setCreating(true);
          }}
        >
          Crear proyecto nuevo
        </button>
        <h3 className="start-examples-title">O parte de un ejemplo</h3>
        <ul className="start-examples">
          {props.examples.map((e) => (
            <li key={e.id}>
              <button type="button" className="start-example" onClick={() => props.onExample(e.id)}>
                <span className="start-example-main">
                  <span className="start-example-name">{e.nombre}</span>
                  <span className="start-example-detail">{e.detalle}</span>
                </span>
                <span aria-hidden="true">›</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const goHome = () => {
    setCreating(false);
    props.onHome();
  };
  return (
    <>
      <div className="flow-nav">
        <button type="button" className="page-back" onClick={goHome}>
          <span aria-hidden="true">‹</span> Inicio
        </button>
      </div>
      <section className={closed ? "step done" : "step current"} aria-labelledby="step-terrain" {...mapStep("terreno")}>
        <div className="step-head">
          <h2 id="step-terrain">Terreno</h2>
          {closed && <MapStepButton step="terreno" label="Terreno" />}
        </div>
        <Terrain
          closed={closed}
          drawing={props.drawing}
          points={props.points}
          areaM2={props.areaM2}
          onStartDraw={props.onStartDraw}
        />
      </section>
      <section
        id="step-project-section"
        className={closed ? "step current" : "step"}
        aria-labelledby="step-project"
        {...mapStep("proyecto")}
      >
        <div className="step-head">
          <h2 id="step-project">Proyecto</h2>
          {closed && <MapStepButton step="proyecto" label="Proyecto" />}
        </div>
        <ProjectFields {...props} catalog={catalog} compact={true} />
        {closed && props.works}
        {props.rules && <RulesPreview rules={props.rules} />}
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
