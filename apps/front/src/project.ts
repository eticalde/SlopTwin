import type { GrupoCalle, Movilidad } from "./movilidad";
import type { AprobadoBase } from "./imiv";
import type { Criteria, Metrics, Overlay } from "./scenarios";

export const SHORT_LABEL: Record<string, string> = {
  mall: "Mall",
  clinica: "Clínica",
  jardin: "Jardín",
  colegio: "Colegio",
  residencial: "Edificio",
  parque: "Parque",
};

export type Promotor = "privado" | "publico";

export interface Permiso {
  nombre: string;
  organismo: string;
  norma: string;
  cuando: string;
  estado: "verificado" | "por_verificar" | "corregido" | "sin_fuente";
  resultado?: string;
  cita?: string;
  fuente?: string;
  nota?: string;
}

export interface Kpi {
  id: string;
  nombre: string;
  umbral: string;
  norma: string;
  simulable: boolean;
}

export interface ProjectType {
  id: string;
  nombre: string;
  constructibilidad: number;
  estacionamientos_por_100m2: number;
  promotor: Promotor[];
  /** Viajes de cada hora respecto de la punta, por hora del día. */
  perfil?: Record<string, number>;
  /** Parte de los viajes que llega al proyecto: una sola o por hora. */
  cuota_entrada?: number | Record<string, number>;
}

export interface Catalog {
  tipos: ProjectType[];
}

export interface Features {
  /** Obras que propuso el optimizador para esta combinación de acceso y estacionamientos. */
  obras?: unknown[];
  superficie_m2?: number;
  estacionamientos?: number;
  acceso?: string;
  area_verde_m2?: number;
}

/** Obras marcadas en el mapa, como las recibe el modelo. */
export interface DrawnWorks {
  semaforos: { id: string; lon: number; lat: number }[];
  calles: { id: string; puntos: [number, number][] }[];
}

/** Entrada y salida de autos marcadas en el terreno, como las recibe el modelo. */
export interface MarkedAccess {
  entrada?: { lon: number; lat: number };
  salida?: { lon: number; lat: number };
}

export interface ProjectRequest {
  tipo: string;
  promotor: Promotor;
  poligono: [number, number][];
  caracteristicas: Features;
  obras_dibujadas?: DrawnWorks;
  accesos_marcados?: MarkedAccess;
  situacion_base?: AprobadoBase[];
}

export interface ComparisonMetrics {
  costo_social_delta_pct: number;
  tramos_sobre_85: number;
}

export interface SituacionBase {
  proyectos: { id: string; nombre: string; veh_h_punta: number; acceso: string }[];
  periodos: Record<string, { solo_proyecto: ComparisonMetrics; sobre_base: ComparisonMetrics; acumulado: ComparisonMetrics }>;
}

/** Las dos cifras del DS 30 del proyecto sobre la situación base: hoy más los proyectos aprobados sumados. */
export interface BaseSituationFigures {
  costPct: number;
  atLimit: number;
  /** Si el proyecto cumple los dos criterios también sobre la situación base. */
  complies: boolean;
}

/**
 * Las dos cifras del DS 30 sobre la situación base, cada una en el período en que el proyecto más la empeora.
 *
 * Args:
 *   base: la comparación con la situación base que entrega el modelo.
 *   criterios: los límites del DS 30.
 *
 * Returns:
 *   Las cifras, o null si no hay proyectos aprobados sumados.
 */
export function baseSituationFigures(base: SituacionBase | undefined, criterios: Criteria): BaseSituationFigures | null {
  const periods = Object.values(base?.periodos ?? {}).map((p) => p.sobre_base);
  if (!periods.length) return null;
  const costPct = Math.max(...periods.map((p) => p.costo_social_delta_pct));
  const atLimit = Math.max(...periods.map((p) => p.tramos_sobre_85));
  return { costPct, atLimit, complies: costPct <= criterios.costo_social_max_pct && atLimit === 0 };
}

/** Qué hizo cada obra marcada en el mapa dentro del cálculo. */
export interface DrawnWorksEffect {
  /** `principal` es null si el modelo no tiene una calle en ese punto. */
  semaforos: {
    id: string;
    principal: string | null;
    cruzan: string[];
    ciclo_s: number | null;
    verde_principal_s: number | null;
    verde_cruce_s: number | null;
  }[];
  /** `unida` es false si el modelo no pudo unir la calle a la red por dos cruces distintos. */
  calles: { id: string; unida: boolean; veh_h_punta: number }[];
}

/** Calle por la que pasan los autos de un acceso marcado y cuánto se carga. */
export interface AccessGate {
  /** Punto de la calle frente al acceso. */
  punto: { lon: number; lat: number };
  calle: string;
  /** Tramo, con su sentido, por el que pasan los autos. */
  tramo: string;
  /** Autos del proyecto que pasan por ahí en su hora más cargada. */
  veh_h_punta: number;
  /** Parte de la capacidad del tramo que se usa en los períodos del proyecto, en porcentaje. */
  saturacion_pct: { hoy: number; con_proyecto: number };
}

/** Qué hizo el modelo con la entrada y la salida marcadas; un lado sin marcar usa la calle del otro. */
export interface MarkedAccessEffect {
  entrada: AccessGate | null;
  salida: AccessGate | null;
  /** Lados que se marcaron lejos de toda calle. */
  sin_calle: ("entrada" | "salida")[];
}

export interface ProjectResult {
  tipo: string;
  nombre: string;
  promotor: Promotor;
  sitio: { lon: number; lat: number };
  terreno_m2: number;
  caracteristicas: Required<Features> & { estacionamientos_referencia: number };
  calles_cercanas: string[];
  periodos: Record<string, [number, number]>;
  criterios: Criteria;
  metricas: Metrics;
  /** `estacionamientos_rango` trae el mínimo y el máximo entre los que los estacionamientos cambian los viajes en auto. */
  base_viajes?: { tasa_veh_h_100m2: number; factor_auto: number; estacionamientos_rango?: [number, number] | null };
  accesos: { lon: number; lat: number }[];
  /** Tramos de la zona estudiada. */
  area_influencia?: string[];
  permisos: Permiso[];
  kpis: Kpi[];
  supuestos: string[];
  bienestar: Bienestar | null;
  movilidad: Movilidad;
  overlay: Overlay;
  obras_dibujadas?: DrawnWorksEffect;
  accesos_marcados?: MarkedAccessEffect;
  situacion_base?: SituacionBase;
  segundos: number;
}

export interface BienestarKpi {
  id: string;
  nombre: string;
  antes: number | null;
  despues: number;
  unidad: string;
  meta: string;
  fuente: string;
}

export interface Bienestar {
  radio_m: number;
  kpis: BienestarKpi[];
  ganan_acceso: [number, number][];
}

export interface SweepPoint {
  acceso: string;
  superficie_m2: number;
  viajes_auto_punta: number;
  costo_social_max: number;
  tramos_sobre_tope: number;
  tramos_nuevos: number;
  pct_local_max: number;
  reparto_pct: Record<GrupoCalle, number>;
  cumple: boolean;
}

export interface Sweep {
  accesos: string[];
  superficies: number[];
  superficie_actual: number;
  acceso_actual: string;
  criterios: Criteria;
  puntos: SweepPoint[];
  segundos: number;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/${path}`, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `El modelo respondió ${res.status}`);
  return body as T;
}

export async function loadCatalog(): Promise<Catalog | null> {
  try {
    return await api<Catalog>("tipologias");
  } catch {
    return null;
  }
}

function canonicalRequest(value: unknown): unknown {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value * 1e6) / 1e6;
  if (Array.isArray(value)) return value.map(canonicalRequest);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = canonicalRequest((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function requestKey(request: ProjectRequest): string {
  return JSON.stringify(canonicalRequest(request));
}

// In-flight optimizations shared between the background warm and the button press.
const inFlightOptimizations = new Map<string, Promise<Optimization>>();
const prewarmedKeys = new Set<string>();

function prewarmOptimizer(request: ProjectRequest): void {
  if (import.meta.env.MODE === "recorded") return;
  const key = requestKey(request);
  if (prewarmedKeys.has(key)) return;
  prewarmedKeys.add(key);
  optimizeProject(request).catch(() => {});
}

export function simulateProject(request: ProjectRequest, signal?: AbortSignal): Promise<ProjectResult> {
  return api<ProjectResult>("proyecto", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  }).then((result) => {
    if (!result.metricas?.cumple) {
      prewarmOptimizer({ tipo: request.tipo, promotor: request.promotor, poligono: request.poligono, caracteristicas: request.caracteristicas });
    }
    return result;
  });
}

export function sweepProject(request: ProjectRequest, signal?: AbortSignal): Promise<Sweep> {
  return api<Sweep>("barrido", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
}

export function polygonArea(points: [number, number][]): number {
  if (points.length < 3) return 0;
  const [lon0, lat0] = points[0];
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = points.map(([lon, lat]) => [(lon - lon0) * kx, (lat - lat0) * 110_540]);
  let area = 0;
  xy.forEach(([x0, y0], i) => {
    const [x1, y1] = xy[(i + 1) % xy.length];
    area += x0 * y1 - x1 * y0;
  });
  return Math.abs(area) / 2;
}

export interface Candidate {
  acceso: string;
  estacionamientos: number;
  semaforo_nuevo: boolean;
  cumple: boolean;
  cumple_sin_obras: boolean;
  costo_uf: number;
  requiere_uoct: boolean;
  costo_social_max: number;
  tramos_sobre_tope: number;
  medidas: { motivo: string; calles: string[]; uf: number }[];
  sin_medida: string[];
  obras: unknown[];
}

export interface Optimization {
  tipo: string;
  superficie_m2: number;
  estacionamientos_deseados: number;
  estacionamientos_minimo: number | null;
  criterios: Criteria;
  costos_uf: Record<string, number>;
  actual: Candidate;
  frontera: Candidate[];
  recomendada: Candidate;
  candidatos: number;
  segundos: number;
}

export interface Explanation {
  texto: string;
  pasos: { herramienta: string; norma: string; consulta: string; encontrado: string[] }[];
  citas_descartadas: number;
}

export function optimizeProject(request: ProjectRequest): Promise<Optimization> {
  const key = requestKey(request);
  const existing = inFlightOptimizations.get(key);
  if (existing) return existing;
  const promise = api<Optimization>("optimizar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  });
  inFlightOptimizations.set(key, promise);
  promise.then(
    () => inFlightOptimizations.delete(key),
    () => inFlightOptimizations.delete(key),
  );
  return promise;
}

export function explainOptimization(optimization: Optimization): Promise<Explanation> {
  return api<Explanation>("explicar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(optimization),
  });
}

export interface DraftProse {
  resumen: string;
  mitigacion: string;
  supuestos: string;
}

/** Por qué el proyecto se parece a cada IMIV, escrito por el modelo de lenguaje. */
export function explainSimilar(
  data: { proyecto: { nombre: string; superficie_m2: number; veh_h_pt: number }; ids: string[] },
  signal?: AbortSignal,
): Promise<{ por_que: Record<string, string> }> {
  return api("parecidos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
}

/** La prosa del borrador del IMIV, escrita por el agente redactor. */
export function draftProse(data: unknown, signal?: AbortSignal): Promise<DraftProse> {
  return api<DraftProse>("redactar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    signal,
  });
}
