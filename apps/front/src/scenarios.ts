import type { GateMark } from "./access";
import { citySpeeds, type TwinData } from "./data";
import { makeStream } from "./sim/stream";
import type { WorkMarks } from "./works";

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

export interface Metrics {
  viajes_auto_punta: number;
  categoria_imiv: string;
  tramos_area: number;
  periodos: Record<string, PeriodMetrics>;
  cumple: boolean;
}

export interface Criteria {
  costo_social_max_pct: number;
  saturacion_max: number;
  tolerancia_sobre_tope: number;
}

export interface Overlay {
  bin_s: number;
  /**
   * `cap_pct`: cuánto cambia la capacidad del tramo por obras, en porcentaje. `demand`, `capacity` y `queue_veh`: autos por
   * hora que entran, capacidad y cola a la mitad de cada bin, con que el mapa dibuja los autos; los modelos anteriores no las traen.
   */
  segments: {
    id: string;
    lanes: number;
    cap_pct?: number;
    speed: number[];
    flow: number[];
    added: number[];
    demand?: number[];
    capacity?: number;
    queue_veh?: number[];
  }[];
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
  verde: boolean;
  ganan: MapPoint[];
  radio: number;
  cabe: FitMarks | null;
  obras: WorkMarks | null;
  /** Entrada y salida de autos marcadas en el terreno. */
  puertas: GateMark[];
}

export interface FitMarks {
  cells: (MapPoint & { fits: boolean })[];
  /** Medio ancho y medio alto de una celda, en unidades del mapa. */
  hu: number;
  hv: number;
  hover: MapPoint | null;
}

export const NO_MARKS: MapMarks = {
  sitio: null,
  etiqueta: "",
  accesos: [],
  terreno: [],
  terrenoAbierto: false,
  verde: false,
  ganan: [],
  radio: 0,
  cabe: null,
  obras: null,
  puertas: [],
};

export function applyOverlay(data: TwinData, overlay: Overlay | null): void {
  const byId = new Map(overlay?.segments.map((s) => [s.id, s]));
  for (const seg of data.segments) {
    const change = byId.get(seg.id);
    if (change && overlay) {
      // Los autos de hoy más los del proyecto; la velocidad sale de ese flujo igual que la de hoy.
      const flow = seg.baseFlow.map((f, b) => f + (change.added[b] ?? 0));
      const lanes = change.lanes * (1 + (change.cap_pct ?? 0) / 100);
      const speed = data.meta.synthetic_traffic ? change.speed : citySpeeds(seg.vf, seg.cls, lanes, flow);
      seg.speed = speed;
      seg.flow = flow;
      seg.added = change.added;
      seg.stream = makeStream(speed, flow, overlay.bin_s);
    } else {
      seg.speed = seg.baseSpeed;
      seg.flow = seg.baseFlow;
      seg.added = null;
      seg.stream = seg.baseStream;
    }
  }
}
