import type { TwinData } from "./data";
import { COLORS } from "./scale";

export interface CalleLocal {
  nombre: string;
  tramo: string;
  autos_dia_hoy: number;
  autos_dia_agregados: number;
}

export type GrupoCalle = "autopista" | "troncal" | "colectora" | "local";

export interface DesvioLocal {
  calles: CalleLocal[];
  calles_total: number;
  autos_km_dia_locales: number;
  reparto_pct: Record<GrupoCalle, number>;
}

export interface Cola {
  id: string;
  nombre: string;
  cuadra_m: number;
  cola_max_m: number;
  autos_max: number;
  cola_max_base_m: number;
  bin_max: number;
  desde_bin: number;
  hasta_bin: number;
  pasa_al_cruce: boolean;
  serie_m: number[];
}

export interface HorasPerdidas {
  dia: number;
  periodos: Record<string, number>;
}

export interface RecorridoDemora {
  id: string;
  ruta: string;
  destino: string;
  bus_h_dia: number;
  bus_h_periodos: Record<string, number>;
  min_por_bus: number[];
}

export interface Demora {
  autos_veh_h: HorasPerdidas;
  buses_bus_h: HorasPerdidas;
  recorridos: RecorridoDemora[];
  valor_tiempo_clp_h: number;
  fuente_valor_tiempo: string;
}

export interface TramoDuracion {
  id: string;
  nombre: string;
  horas_base: number;
  horas_con: number;
  x_base: number[];
  x_con: number[];
}

export interface Duracion {
  tope: number;
  tramos: TramoDuracion[];
  /** Horas sobre el tope sin y con proyecto, para cada tramo que suma horas. */
  tramo_a_horas: Record<string, [number, number]>;
}

export interface Movilidad {
  desvio_local: DesvioLocal;
  colas: { tramos: Cola[]; metros_por_auto: number; fuente_metros_por_auto: string };
  demora: Demora;
  duracion: Duracion;
}

/** Capas del mapa que dibujan un indicador de movilidad en vez de la velocidad. */
export type CapaMovilidad = "desvio" | "colas" | "buses" | "duracion";

export interface Clase {
  hasta: number;
  color: string;
  label: string;
}

/** Clases de dibujo, no umbrales normativos: separan lo poco, lo intermedio y lo mucho. */
export const CLASES_DESVIO: Clase[] = [
  { hasta: 500, color: "#E8B48C", label: "Menos de 500" },
  { hasta: 1500, color: COLORS.medio, label: "500 a 1.500" },
  { hasta: Infinity, color: COLORS.lento, label: "Más de 1.500" },
];

export const CLASES_COLA: Clase[] = [
  { hasta: 0.5, color: "#E8B48C", label: "Hasta media cuadra" },
  { hasta: 1, color: COLORS.medio, label: "Más de media cuadra" },
  { hasta: Infinity, color: COLORS.lento, label: "Pasa al cruce anterior" },
];

export const CLASES_BUS: Clase[] = [
  { hasta: 0.5, color: "#E8B48C", label: "Menos de 0,5" },
  { hasta: 2, color: COLORS.medio, label: "0,5 a 2" },
  { hasta: Infinity, color: COLORS.lento, label: "Más de 2" },
];

export const CLASES_DURACION: Clase[] = [
  { hasta: 1, color: "#E8B48C", label: "Hasta 1 hora más" },
  { hasta: 2, color: COLORS.medio, label: "1 a 2 horas más" },
  { hasta: Infinity, color: COLORS.lento, label: "Más de 2 horas más" },
];

export function colorDeClase(clases: Clase[], valor: number): string {
  return (clases.find((c) => valor <= c.hasta) ?? clases[clases.length - 1]).color;
}

export function autosDia(serieVehH: ArrayLike<number>, binS: number): number {
  let suma = 0;
  for (let i = 0; i < serieVehH.length; i++) suma += serieVehH[i];
  return (suma * binS) / 3600;
}

/** Deja en cada tramo su cola por bin y sus horas extra casi lleno, y en cada recorrido su demora por bus, para dibujarlas. */
export function applyMobility(data: TwinData, movilidad: Movilidad | null): void {
  const tramoAColas = new Map(movilidad?.colas.tramos.map((t) => [t.id, t.serie_m]));
  const tramoAHoras = movilidad?.duracion.tramo_a_horas ?? {};
  const recorridoADemora = new Map(movilidad?.demora.recorridos.map((r) => [r.id, r.min_por_bus]));
  for (const seg of data.segments) {
    seg.queueM = tramoAColas.get(seg.id) ?? null;
    const horas = tramoAHoras[seg.id];
    seg.extraHours = horas ? horas[1] - horas[0] : null;
  }
  for (const route of data.buses) route.delayMin = recorridoADemora.get(route.id) ?? null;
}
