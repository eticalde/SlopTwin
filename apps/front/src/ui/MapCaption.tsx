import type { CapaMovilidad } from "../movilidad";
import { useClockStep } from "../sim/clock";
import type { Escenario } from "./ProjectPanel";
import { PERIOD_LABEL } from "./ResultsPanel";
import { ESCENARIOS } from "./ScenarioSwitch";

const SECONDS_PER_HOUR = 3600;
// El rótulo cambia de hora en hora: no distrae mientras corre el reloj.
const CAPTION_STEP_S = SECONDS_PER_HOUR;
// Los períodos de día laboral van primero: son los que usa el veredicto.
const WEEKDAY_SUFFIX = "-L";
// Antes de simular el mapa muestra el tránsito de hoy.
const NO_PROJECT_LABEL = "Hoy";

const CAPA_TO_LABEL: Record<CapaMovilidad, string> = {
  desvio: "Autos en calles de barrio",
  colas: "Cola más larga",
  demora: "Demora",
  duracion: "Duración de la punta",
};

/** Capa que pinta las calles del mapa. */
export type MapLayerShown = { kind: "speed" } | { kind: "diff" } | { kind: "capa"; capa: CapaMovilidad } | { kind: "fit" };

interface Props {
  /** Escenario que pinta el mapa; null antes de simular, cuando el mapa muestra el tránsito de hoy. */
  escenario: Escenario | null;
  layer: MapLayerShown;
  /** Períodos del análisis, en horas [inicio, fin); vacío antes de simular. */
  periodos: Record<string, [number, number]>;
  /** Si el mapa sigue a la hoja; null cuando no hay pasos que seguir o el movimiento está reducido. */
  following: boolean | null;
  onFollow: (follow: boolean) => void;
  /** Capas que encendió la página abierta, en palabras; null si no encendió ninguna. */
  overlay?: string | null;
}

function periodAt(periodos: Record<string, [number, number]>, hour: number) {
  const names = Object.keys(periodos).sort((a, b) => Number(b.endsWith(WEEKDAY_SUFFIX)) - Number(a.endsWith(WEEKDAY_SUFFIX)));
  const name = names.find((n) => hour >= periodos[n][0] && hour < periodos[n][1]);
  return name ? (PERIOD_LABEL[name] ?? name) : null;
}

function layerText(layer: MapLayerShown) {
  if (layer.kind === "capa") return CAPA_TO_LABEL[layer.capa];
  if (layer.kind === "diff") return "Cambio de velocidad";
  if (layer.kind === "fit") return "Dónde cabe";
  return "Velocidad";
}

/**
 * Rótulo «Mostrando» del mapa: escenario, período y capa que se ven, y el interruptor para que el mapa siga la hoja.
 *
 * Args:
 *   escenario: escenario pintado, o null antes de simular.
 *   layer: capa que pinta las calles.
 *   periodos: períodos del análisis para nombrar la hora.
 *   following: si el mapa sigue a la hoja; null oculta el interruptor.
 *   onFollow: enciende o apaga el seguimiento.
 *   overlay: capas que encendió la página abierta.
 *
 * Returns:
 *   El rótulo sobre el mapa.
 */
export function MapCaption({ escenario, layer, periodos, following, onFollow, overlay = null }: Props) {
  const t = useClockStep(CAPTION_STEP_S);
  const hour = Math.floor(t / SECONDS_PER_HOUR);
  const period = periodAt(periodos, hour) ?? `${String(hour).padStart(2, "0")}:00`;
  const scenario = escenario ? ESCENARIOS.find((e) => e.id === escenario)?.label : NO_PROJECT_LABEL;
  const meta = `${scenario} · ${period}${overlay ? ` · ${overlay}` : ""}`;
  return (
    <div className="map-caption">
      <div className="map-caption-text">
        <span className="map-caption-label">Mostrando</span>
        <span className="map-caption-layer">{layerText(layer)}</span>
        <span className="map-caption-meta">{meta}</span>
      </div>
      {following !== null && (
        <button
          type="button"
          className="map-follow"
          aria-pressed={following}
          title={following ? "El mapa cambia con la sección de la hoja que lees" : "El mapa quedó donde lo dejaste"}
          onClick={() => onFollow(!following)}
        >
          <span className="map-follow-dot" aria-hidden="true" />
          Seguir<span className="map-follow-more"> el panel</span>
        </button>
      )}
    </div>
  );
}
