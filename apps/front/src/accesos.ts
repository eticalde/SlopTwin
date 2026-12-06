import type { ProjectRequest } from "./project";

export type GrupoCalle = "autopista" | "troncal" | "colectora" | "local";

export interface Concesion {
  autopista: string;
  autos_punta: number;
  pasadas_dia: number;
  pasadas_nuevas_dia: number;
  fraccion_nuevas: number;
  clp_por_pasada: number;
  ingreso_uf_anio: number;
  anio_apertura: number;
  fin_concesion: number;
  ingreso_uf_hasta_fin: number;
  rampa_uf: [number, number];
  fuentes: string[];
  supuestos: string[];
}

export interface AccesoComparado {
  calle: string;
  es_autopista: boolean;
  cumple: boolean;
  costo_social_max: number;
  tramos_sobre_tope: number;
  tramos_nuevos: number;
  pct_local_max: number;
  cola_m: Record<GrupoCalle, number>;
  cola_peor: { nombre: string; metros: number; grupo: GrupoCalle } | null;
  veredicto: { clase: "referencia" | "igual" | "alivia" | "traslada" | "empeora"; texto: string };
  concesion: Concesion | null;
}

export interface ComparacionAccesos {
  superficie_m2: number;
  viajes_auto_punta: number;
  referencia: string;
  accesos: AccesoComparado[];
  segundos: number;
}

async function postJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/${path}`, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `El modelo respondió ${res.status}`);
  return body as T;
}

/**
 * Pide al modelo la comparación de accesos del proyecto.
 *
 * Args:
 *   request: el proyecto, como lo entiende el modelo.
 *   signal: para cancelar la llamada.
 *
 * Returns:
 *   La comparación de accesos.
 */
export function compararAccesos(request: ProjectRequest, signal?: AbortSignal): Promise<ComparacionAccesos> {
  return postJson<ComparacionAccesos>("comparar-accesos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
}
