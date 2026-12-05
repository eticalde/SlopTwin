import { getJson, type TwinData } from "./data";
import { lonToU, latToV } from "./geo";
import { makeStream } from "./sim/stream";

export interface Falla {
  id: string;
  nombre: string;
  cls: string;
  tipo: "nuevo" | "ya_saturado";
  base: number;
  con_proyecto: number;
}

export interface PeriodMetrics {
  costo_social_delta_pct: number;
  veh_h_adicionales: number;
  saturacion_max: number;
  arcos_sobre_85: Falla[];
  pct_local: number;
  vel_corredores: { base: number | null; con_proyecto: number | null };
  cumple: boolean;
}

export interface Intervencion {
  tipo: string;
  motivo?: string;
  [key: string]: unknown;
}

export interface Scenario {
  id: string;
  nombre: string;
  descripcion: string;
  archivo: string | null;
  accesos: { lon: number; lat: number }[];
  intervenciones: Intervencion[];
  metricas: {
    viajes_auto_punta: number;
    categoria_imiv: string;
    tramos_area: number;
    periodos: Record<string, PeriodMetrics>;
    cumple: boolean;
  };
}

export interface ScenarioIndex {
  proyecto: string;
  sitio: { lon: number; lat: number; nombre: string };
  periodos: Record<string, [number, number]>;
  criterios: { costo_social_max_pct: number; saturacion_max: number; tolerancia_sobre_tope: number };
  supuestos: string[];
  area_influencia: string[];
  escenarios: Scenario[];
}

export interface Overlay {
  bin_s: number;
  segments: { id: string; lanes: number; speed: number[]; flow: number[]; added: number[] }[];
}

export interface MapPoint {
  u: number;
  v: number;
}

export interface MapMarks {
  sitio: MapPoint | null;
  etiqueta: string;
  accesos: MapPoint[];
  terreno: MapPoint[];
  terrenoAbierto: boolean;
}

export const NO_MARKS: MapMarks = { sitio: null, etiqueta: "", accesos: [], terreno: [], terrenoAbierto: false };

export async function loadScenarioIndex(): Promise<ScenarioIndex | null> {
  try {
    return await getJson<ScenarioIndex>("scenarios.json");
  } catch {
    return null;
  }
}

const overlays = new Map<string, Promise<Overlay>>();

export async function applyScenario(data: TwinData, scenario: Scenario | null): Promise<void> {
  const overlay = scenario?.archivo
    ? await (overlays.get(scenario.archivo) ??
        overlays.set(scenario.archivo, getJson<Overlay>(scenario.archivo)).get(scenario.archivo)!)
    : null;
  applyOverlay(data, overlay);
}

export function applyOverlay(data: TwinData, overlay: Overlay | null): void {
  const byId = new Map(overlay?.segments.map((s) => [s.id, s]));
  for (const seg of data.segments) {
    const change = byId.get(seg.id);
    if (change && overlay) {
      seg.speed = change.speed;
      seg.flow = change.flow;
      seg.added = change.added;
      seg.stream = makeStream(change.speed, change.flow, overlay.bin_s);
    } else {
      seg.speed = seg.baseSpeed;
      seg.flow = seg.baseFlow;
      seg.added = null;
      seg.stream = seg.baseStream;
    }
  }
}

export function marksFor(index: ScenarioIndex | null, scenario: Scenario | null): MapMarks {
  if (!index) return NO_MARKS;
  const marks: MapMarks = {
    ...NO_MARKS,
    sitio: { u: lonToU(index.sitio.lon), v: latToV(index.sitio.lat) },
    etiqueta: "Mall",
    accesos: (scenario?.accesos ?? []).map((a) => ({ u: lonToU(a.lon), v: latToV(a.lat) })),
  };
  return marks;
}
