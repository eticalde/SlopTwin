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
  /** Autos en cola sobre el tramo en el peor momento, sin los que esperan atrás; los modelos anteriores no lo traen. */
  autos_en_tramo?: number;
}

/** Colas que el mapa destaca: las que más crece el proyecto. */
export const MAX_COLAS_MAPA = 10;

/**
 * Colas ordenadas de la que más crece con el proyecto a la que menos, como las ordena el modelo.
 *
 * Args:
 *   colas: las colas que entrega el modelo.
 *
 * Returns:
 *   Una lista nueva ordenada.
 */
export function colasPorAumento(colas: Cola[]): Cola[] {
  return [...colas].sort((a, b) => b.cola_max_m - b.cola_max_base_m - (a.cola_max_m - a.cola_max_base_m) || a.id.localeCompare(b.id));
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

export interface TramoDemora {
  id: string;
  nombre: string;
  /** Horas que pierden en el día los autos que ya pasan por el tramo. */
  veh_h: number;
  /** Horas que pierden en el día los buses que pasan por el tramo. */
  bus_h: number;
}

export interface Demora {
  autos_veh_h: HorasPerdidas;
  buses_bus_h: HorasPerdidas;
  recorridos: RecorridoDemora[];
  tramos: TramoDemora[];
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
export type CapaMovilidad = "desvio" | "colas" | "demora" | "duracion";

export interface Clase {
  hasta: number;
  color: string;
  label: string;
}

/** Gris de las calles sin dato, el mismo del mapa de diferencias. */
export const NEUTRO = COLORS.neutro;
/** Primer escalón de las escalas de movilidad: más claro que el amarillo y el rojo de la escala de velocidad. */
export const LEVE = "#F2D48A";

/** Clases de dibujo, no umbrales normativos: separan lo poco, lo intermedio y lo mucho. */
export const CLASES_DESVIO: Clase[] = [
  { hasta: 500, color: LEVE, label: "Menos de 500" },
  { hasta: 1500, color: COLORS.medio, label: "500 a 1.500" },
  { hasta: Infinity, color: COLORS.lento, label: "Más de 1.500" },
];

export const CLASES_COLA: Clase[] = [
  { hasta: 0.5, color: LEVE, label: "Hasta media cuadra" },
  { hasta: 1, color: COLORS.medio, label: "Más de media cuadra" },
  { hasta: Infinity, color: COLORS.lento, label: "Pasa al cruce anterior" },
];

export const CLASES_DURACION: Clase[] = [
  { hasta: 1, color: LEVE, label: "Hasta 1 hora más" },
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

export interface Ocupacion {
  personasPorAuto: number;
  pasajerosPorBus: number;
}

// Supuestos que quien mira puede cambiar: ninguna fuente oficial da la ocupación urbana.
export const OCUPACION_INICIAL: Ocupacion = { personasPorAuto: 1, pasajerosPorBus: 40 };

/** Parte del tiempo perdido que cubren las calles que el mapa marca como focos. */
export const PARTE_FOCOS = 0.8;

export interface Foco {
  id: string;
  nombre: string;
  /** Horas de personas perdidas en el día. */
  horas: number;
}

/**
 * Calles donde se concentra el tiempo perdido: las que más pierden, hasta sumar PARTE_FOCOS del total.
 *
 * Args:
 *   demora: la demora calculada por el modelo, con las horas de autos y buses por tramo.
 *   ocupacion: personas por auto y pasajeros por bus, para pasar a horas de personas.
 *
 * Returns:
 *   Los focos, del que más horas pierde al que menos.
 */
export function focosDeDemora(demora: Demora, ocupacion: Ocupacion): Foco[] {
  const todos = demora.tramos
    .map((t) => ({ id: t.id, nombre: t.nombre, horas: t.veh_h * ocupacion.personasPorAuto + t.bus_h * ocupacion.pasajerosPorBus }))
    .filter((f) => f.horas > 0)
    .sort((a, b) => b.horas - a.horas);
  const total = todos.reduce((sum, f) => sum + f.horas, 0);
  const focos: Foco[] = [];
  let acumulado = 0;
  for (const f of todos) {
    if (acumulado >= PARTE_FOCOS * total) break;
    focos.push(f);
    acumulado += f.horas;
  }
  return focos;
}

/** Deja en cada tramo su cola por bin, sus horas extra casi lleno y, si es un foco, el tiempo que se pierde en él, para dibujarlos. */
export function applyMobility(data: TwinData, movilidad: Movilidad | null, ocupacion: Ocupacion): void {
  const destacadas = colasPorAumento(movilidad?.colas.tramos ?? []).slice(0, MAX_COLAS_MAPA);
  const tramoAColas = new Map(destacadas.map((t) => [t.id, t.serie_m]));
  const tramoAHoras = movilidad?.duracion.tramo_a_horas ?? {};
  const focos = movilidad ? focosDeDemora(movilidad.demora, ocupacion) : [];
  const tramoAFoco = new Map(focos.map((f, rank) => [f.id, { horas: f.horas, rank }]));
  for (const seg of data.segments) {
    seg.queueM = tramoAColas.get(seg.id) ?? null;
    const horas = tramoAHoras[seg.id];
    seg.extraHours = horas ? horas[1] - horas[0] : null;
    seg.lostTime = tramoAFoco.get(seg.id) ?? null;
  }
}
