import { drawnCounts, type LayerVisibility, modelCarFrame, modelCarTotals, overlapProbe, queueDrawnOn } from "./map/render";
import { clock } from "./sim/clock";

/** Lo que la app publica para agentes y pruebas: ids y valores esenciales, nunca objetos internos. */
export interface AppSnapshot {
  /** Datos cargados, sin cambio de zona pendiente. */
  loaded: boolean;
  area: string;
  layers: LayerVisibility;
  selection: { kind: string; id: string } | null;
  drawing: boolean;
  plot: [number, number][];
  /** Entrada y salida de autos marcadas en el terreno; null si no se marcó ninguna. */
  access: { entrada?: { lon: number; lat: number }; salida?: { lon: number; lat: number } } | null;
  catalog: "loading" | "ready" | "down";
  evaluation: EvaluationSnapshot | null;
}

export interface EvaluationSnapshot {
  loading: boolean;
  error: string | null;
  escenario: string;
  /** Pestaña abierta de la evaluación. */
  tab: string;
  tipo: string | null;
  carTripsPeak: number | null;
  imivCategory: string | null;
  meetsCriteria: boolean | null;
}

/** Vista del mapa en el último cuadro dibujado. */
export interface ViewSnapshot {
  zoom: number;
  lon: number;
  lat: number;
  /** Esquina del mapa en la página, en px CSS. */
  left: number;
  top: number;
  /** Posición en pantalla de un punto, relativa a la esquina del mapa. */
  project: (lon: number, lat: number) => { x: number; y: number };
  frames: number;
}

/** Lo que devuelve `window.__inercia.state()`. */
export type AgentState = Partial<AppSnapshot> & {
  view: { zoom: number; lon: number; lat: number } | null;
  clock: { time: string; playing: boolean };
  drawn: typeof drawnCounts;
  /** De dónde salen los autos del último cuadro: de las series del modelo o del motor de agentes. */
  cars: "model" | "engine";
  /** Milisegundos que tardó el último cuadro en ubicar y pintar los autos del modelo. */
  modelCarsMs: number;
  errors: number;
};

/** Posición de un punto en la página; `covered` indica que un clic ahí no llega al mapa, porque un panel lo tapa o el punto queda fuera de la pantalla. */
export interface PagePoint {
  x: number;
  y: number;
  covered: boolean;
}

interface AgentError {
  message: string;
  at: string;
}

const MAX_ERRORS = 50;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;
// El sondeo de superposiciones necesita un cuadro dibujado; con el reloj en pausa puede que no llegue.
const OVERLAP_TIMEOUT_MS = 2000;

let app: AppSnapshot | null = null;
let view: ViewSnapshot | null = null;
const errors: AgentError[] = [];

function round(value: number, digits: number) {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function clockText(t: number) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${pad(t / SECONDS_PER_HOUR)}:${pad((t % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)}:${pad(t % SECONDS_PER_MINUTE)}`;
}

/**
 * Publica el estado de la app para `window.__inercia`.
 *
 * Args:
 *   snapshot: el estado actual de la app.
 */
export function publishApp(snapshot: AppSnapshot) {
  app = snapshot;
}

/**
 * Publica la vista del mapa del último cuadro dibujado.
 *
 * Args:
 *   snapshot: la vista y la proyección del cuadro.
 */
export function publishView(snapshot: ViewSnapshot) {
  view = snapshot;
}

/** La vista del último cuadro dibujado; el borrador del IMIV la usa para recortar la foto del mapa. */
export function lastView(): ViewSnapshot | null {
  return view;
}

/**
 * Instala `window.__inercia` solo en desarrollo: estado legible, conteo de marcas dibujadas, errores
 * y un par de acciones, para que agentes y pruebas lean el mapa sin mirar píxeles.
 */
export function installAgentHooks() {
  if (!import.meta.env.DEV) return;
  const record = (message: string) => {
    errors.push({ message, at: new Date().toISOString() });
    if (errors.length > MAX_ERRORS) errors.shift();
  };
  window.addEventListener("error", (event) => record(event.message));
  window.addEventListener("unhandledrejection", (event) => record(String(event.reason)));
  window.__inercia = {
    isReady: () => Boolean(app?.loaded && view && view.frames > 0),
    state: (): AgentState => ({
      ...app,
      view: view && { zoom: round(view.zoom, 2), lon: round(view.lon, 6), lat: round(view.lat, 6) },
      clock: { time: clockText(clock.get().t), playing: clock.get().playing },
      drawn: { ...drawnCounts },
      cars: modelCarFrame.on ? "model" : "engine",
      modelCarsMs: round(modelCarFrame.ms, 3),
      errors: errors.length,
    }),
    errors: () => [...errors],
    toPage: (lon: number, lat: number) => {
      if (!view) return null;
      const { x, y } = view.project(lon, lat);
      const page = { x: view.left + x, y: view.top + y };
      const target = document.elementFromPoint(page.x, page.y);
      return { ...page, covered: !target?.closest(".map-surface") };
    },
    setTime: (hhmm: string) => {
      const [h, m = 0, s = 0] = hhmm.split(":").map(Number);
      clock.setTime(h * SECONDS_PER_HOUR + m * SECONDS_PER_MINUTE + s);
    },
    queueOn: queueDrawnOn,
    modelCarStats: (reset = false) => {
      const stats = { frames: modelCarTotals.frames, meanMs: modelCarTotals.frames ? round(modelCarTotals.sumMs / modelCarTotals.frames, 3) : 0, maxMs: round(modelCarTotals.maxMs, 3) };
      if (reset) Object.assign(modelCarTotals, { frames: 0, sumMs: 0, maxMs: 0 });
      return stats;
    },
    overlaps: () =>
      new Promise<number>((resolve) => {
        overlapProbe.requested = true;
        overlapProbe.count = -1;
        const started = performance.now();
        const poll = () => {
          if (!overlapProbe.requested) resolve(overlapProbe.count);
          else if (performance.now() - started > OVERLAP_TIMEOUT_MS) { overlapProbe.requested = false; resolve(-1); }
          else requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }),
    pause: () => clock.pause(),
  };
}

declare global {
  interface Window {
    __inercia?: {
      isReady: () => boolean;
      state: () => AgentState;
      errors: () => AgentError[];
      toPage: (lon: number, lat: number) => PagePoint | null;
      setTime: (hhmm: string) => void;
      pause: () => void;
      queueOn: (segmentId: string) => { cars: number; t: number } | null;
      modelCarStats: (reset?: boolean) => { frames: number; meanMs: number; maxMs: number };
      overlaps: () => Promise<number>;
    };
  }
}
