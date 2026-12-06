import { useEffect, useState } from "react";
import { getJson } from "./data";
import { latToV, lonToU } from "./geo";

export type Resolucion = "aprobado" | "rechazado" | "desistido";

export interface ImivAvailability {
  pronostico: boolean;
  conteos: boolean;
  resolucion: boolean;
  modelo: boolean;
}

/**
 * Campos y tablas que vienen de la lectura asistida (`"asistido"`); lo que no aparece viene de la lectura determinista.
 * En el índice, `tiene.<dato>` marca una disponibilidad que solo existe por la lectura asistida.
 */
export type ImivOrigen = Partial<Record<string, "asistido">>;

/** Si alguno de los campos o tablas vino de la lectura asistida. */
export function isAssisted(origen: ImivOrigen, ...keys: string[]): boolean {
  return keys.some((k) => origen[k] === "asistido");
}

interface RawImivStudy {
  id: string;
  nombre: string;
  tipo: string;
  fecha: string;
  comuna: string | null;
  consultora: string | null;
  lon: number;
  lat: number;
  /** De dónde sale `lon`/`lat`: el punto que imprime el informe o, si no lo trae, el del catálogo. */
  fuente_punto: "informe" | "catalogo";
  carpeta: string | null;
  resolucion: Resolucion | null;
  veh_h_pt: number | null;
  superficie_m2: number | null;
  /** Tipo de `tipologias.json` que corresponde a su uso principal; solo si trae `veh_h_pt`. */
  tipologia: string | null;
  tiene: ImivAvailability;
  origen: ImivOrigen;
  grupo: string;
}

export interface ImivStudy extends RawImivStudy {
  u: number;
  v: number;
}

export interface ImivImpact {
  corte: string | null;
  periodo: string;
  costo_base: number | null;
  costo_proyecto: number | null;
  impacto_pct: number;
  cumple: boolean | null;
}

export interface ImivReason {
  n: number;
  texto: string;
  resolucion_numero: string | null;
}

export interface ImivModelRow {
  giro: string;
  observado: number;
  modelado: number;
  capacidad: number | null;
  geh: number;
}

export interface ImivModelPeriod {
  movimientos: number;
  pct_geh_bajo_5: number;
  observado_total: number;
  modelado_total: number;
  filas: ImivModelRow[];
}

export interface ImivJunction {
  cruce: string;
  lon: number | null;
  lat: number | null;
  veh_h_punta: number | null;
  fecha: string | null;
  hora: string | null;
}

/** Medida de mitigación que la resolución aprobatoria obliga a ejecutar, leída con el modelo de lenguaje. */
export interface ImivMeasure {
  n: string;
  escenario: string | null;
  tipo: MeasureType;
  descripcion: string;
  ubicacion: string | null;
  etapa: string | null;
  plazo: string | null;
  lon: number | null;
  lat: number | null;
  /** El texto se verificó con palabras parecidas, porque la capa de texto del PDF trae letras cambiadas. */
  aproximada: boolean;
  pagina: number | null;
}

export type MeasureType =
  | "semaforo"
  | "demarcacion"
  | "senalizacion"
  | "paradero"
  | "pista"
  | "cruce_peatonal"
  | "ensanche"
  | "seguridad_vial"
  | "otro";

export const MEASURE_TYPE_LABEL: Record<MeasureType, string> = {
  semaforo: "Semáforo",
  demarcacion: "Demarcación",
  senalizacion: "Señalización",
  paradero: "Paradero",
  pista: "Pista",
  cruce_peatonal: "Cruce peatonal",
  ensanche: "Ensanche",
  seguridad_vial: "Seguridad vial",
  otro: "Otra",
};

export interface ImivDetail {
  id: string;
  grupo: string;
  informe: string;
  nombre: string | null;
  tipo: string | null;
  fecha: string | null;
  consultora: string | null;
  titular: string | null;
  direccion: string | null;
  comuna: string | null;
  carpeta: string | null;
  superficie_m2: number | null;
  usos: Record<string, number> | null;
  veh_h_pm: number | null;
  veh_h_md: number | null;
  veh_h_pt: number | null;
  veh_h_sab: number | null;
  impacto_max_pct: number | null;
  impacto_max_periodo: string | null;
  impacto_max_corte: string | null;
  arcos_no_cumplen: number | null;
  resolucion: Resolucion | null;
  resolucion_numero: string | null;
  resolucion_fecha: string | null;
  estado: string | null;
  fuentes: string[];
  impacto: ImivImpact[];
  razones: ImivReason[];
  saturacion: { arco: string; interseccion: string | null }[];
  modelo: Record<string, ImivModelPeriod>;
  cruces: ImivJunction[];
  medidas: ImivMeasure[];
  origen: ImivOrigen;
  /** Estudios de otros grupos con un proyecto parecido (mezcla de usos, superficie y autos en punta), por similitud coseno. */
  /** `por_que`: frase de la lectura asistida que explica el parecido, o null. */
  similares: { id: string; nombre: string | null; score: number; por_que: string | null }[];
}

export type SearchRadius = "terreno" | "1500" | "3000";

export const SEARCH_RADII: { id: SearchRadius; label: string; meters: number }[] = [
  { id: "terreno", label: "Dentro del terreno", meters: 0 },
  { id: "1500", label: "1,5 km", meters: 1500 },
  { id: "3000", label: "3 km", meters: 3000 },
];

export const DEFAULT_SEARCH_RADIUS: SearchRadius = "1500";

export const DEFAULT_TIPOLOGIA = "mall";

/** Versiones de un mismo proyecto, de la más antigua a la más reciente. */
export interface ImivGroup {
  id: string;
  versions: ImivStudy[];
  latest: ImivStudy;
  distanceM: number;
}

export interface AprobadoBase {
  id: string;
  nombre: string;
  lon: number;
  lat: number;
  veh_h_punta: number;
  tipo: string;
}

export async function loadImivIndex(): Promise<ImivStudy[]> {
  try {
    const index = await getJson<{ estudios: RawImivStudy[] }>("imiv/index.json");
    return index.estudios.map((s) => ({ ...s, u: lonToU(s.lon), v: latToV(s.lat) }));
  } catch {
    return [];
  }
}

/** Vectores de `build_imiv.py`: mezcla de usos, log de la superficie y log de los autos en punta, estandarizados. */
export interface ImivVectors {
  categorias: string[];
  tipologia_categoria: Record<string, string>;
  /** Promedio y desviación de cada columna. */
  columnas: [number, number][];
  estudios: { id: string; grupo: string; nombre: string; v: number[] }[];
}

export interface SimilarStudy {
  id: string;
  nombre: string;
  score: number;
}

export const SIMILAR_MAX = 5;

let vectorsPending: Promise<ImivVectors | null> | null = null;

export function loadImivVectors(): Promise<ImivVectors | null> {
  vectorsPending ??= getJson<ImivVectors>("imiv/vectores.json").catch(() => null);
  return vectorsPending;
}

/**
 * Los IMIV con el perfil más parecido a un proyecto, por similitud coseno, uno por grupo de versiones.
 * El proyecto entra con todo su uso en la categoría de su tipología, igual que un estudio que solo dice su uso en el nombre.
 */
export function similarToProject(vectors: ImivVectors, tipo: string, superficieM2: number, vehPunta: number): SimilarStudy[] {
  const category = vectors.tipologia_categoria[tipo];
  const raw = [...vectors.categorias.map((c) => (c === category ? 1 : 0)), superficieM2 > 0 ? Math.log10(superficieM2) : null, vehPunta > 0 ? Math.log10(vehPunta) : null];
  const v = raw.map((x, i) => (x === null ? 0 : (x - vectors.columnas[i][0]) / vectors.columnas[i][1]));
  const norm = Math.hypot(...v);
  if (!norm) return [];
  const scored = vectors.estudios
    .map((s) => ({ s, score: s.v.reduce((sum, x, i) => sum + x * v[i], 0) / (Math.hypot(...s.v) * norm || 1) }))
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const result: SimilarStudy[] = [];
  for (const { s, score } of scored) {
    if (seen.has(s.grupo)) continue;
    seen.add(s.grupo);
    result.push({ id: s.id, nombre: s.nombre, score });
    if (result.length === SIMILAR_MAX) break;
  }
  return result;
}

/** El build escribe un archivo de detalle solo para los estudios con superficie o algún dato leído. */
export function hasDetail(study: ImivStudy): boolean {
  return study.superficie_m2 !== null || Object.values(study.tiene).some(Boolean);
}

const detailCache = new Map<string, Promise<ImivDetail>>();

export function loadImivDetail(id: string): Promise<ImivDetail> {
  let pending = detailCache.get(id);
  if (!pending) {
    pending = getJson<ImivDetail>(`imiv/${id}.json`);
    pending.catch(() => detailCache.delete(id));
    detailCache.set(id, pending);
  }
  return pending;
}

export interface DetailsState {
  idToDetail: Map<string, ImivDetail>;
  loading: boolean;
  failed: boolean;
}

/** Carga a pedido el detalle de los estudios que lo tienen. */
export function useImivDetails(studies: ImivStudy[]): DetailsState {
  const key = studies
    .filter(hasDetail)
    .map((s) => s.id)
    .join("|");
  const [state, setState] = useState<DetailsState>({ idToDetail: new Map(), loading: false, failed: false });
  useEffect(() => {
    const ids = key ? key.split("|") : [];
    if (!ids.length) {
      setState({ idToDetail: new Map(), loading: false, failed: false });
      return;
    }
    let live = true;
    setState((s) => ({ ...s, loading: true, failed: false }));
    Promise.all(ids.map(loadImivDetail))
      .then((list) => live && setState({ idToDetail: new Map(list.map((d) => [d.id, d])), loading: false, failed: false }))
      .catch(() => live && setState({ idToDetail: new Map(), loading: false, failed: true }));
    return () => {
      live = false;
    };
  }, [key]);
  return state;
}

const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LON_EQUATOR = 111_320;

export function distanceM(lon0: number, lat0: number, lon1: number, lat1: number): number {
  const kx = M_PER_DEG_LON_EQUATOR * Math.cos((((lat0 + lat1) / 2) * Math.PI) / 180);
  return Math.hypot((lon1 - lon0) * kx, (lat1 - lat0) * M_PER_DEG_LAT);
}

/** Centroide de área del polígono; el promedio de vértices si el área es nula. */
export function polygonCentroid(points: [number, number][]): [number, number] {
  let area = 0;
  let cx = 0;
  let cy = 0;
  points.forEach(([x0, y0], i) => {
    const [x1, y1] = points[(i + 1) % points.length];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  });
  if (!area) {
    const n = points.length || 1;
    return [points.reduce((s, p) => s + p[0], 0) / n, points.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * area), cy / (3 * area)];
}

function insidePolygon(lon: number, lat: number, points: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Grupos de versiones con alguna versión dentro del radio, del más cercano al más lejano. */
export function nearbyGroups(studies: ImivStudy[], polygon: [number, number][], radius: SearchRadius): ImivGroup[] {
  if (polygon.length < 3) return [];
  const [lon0, lat0] = polygonCentroid(polygon);
  const meters = SEARCH_RADII.find((r) => r.id === radius)?.meters ?? 0;
  const isNear = (s: ImivStudy) =>
    meters ? distanceM(lon0, lat0, s.lon, s.lat) <= meters : insidePolygon(s.lon, s.lat, polygon);
  const groupToVersions = new Map<string, ImivStudy[]>();
  for (const s of studies) {
    const list = groupToVersions.get(s.grupo);
    if (list) list.push(s);
    else groupToVersions.set(s.grupo, [s]);
  }
  const groups: ImivGroup[] = [];
  for (const [id, versions] of groupToVersions) {
    if (!versions.some(isNear)) continue;
    versions.sort((a, b) => a.fecha.localeCompare(b.fecha));
    const latest = versions[versions.length - 1];
    groups.push({ id, versions, latest, distanceM: distanceM(lon0, lat0, latest.lon, latest.lat) });
  }
  return groups.sort((a, b) => a.distanceM - b.distanceM);
}

/** Un grupo se puede sumar a la situación base si su última versión trae autos en punta tarde y no fue rechazada ni desistida. */
export function canSum(group: ImivGroup): boolean {
  const { latest } = group;
  return latest.veh_h_pt !== null && latest.resolucion !== "rechazado" && latest.resolucion !== "desistido";
}

export function insideBbox(study: ImivStudy, [w, s, e, n]: [number, number, number, number]): boolean {
  return study.lon >= w && study.lon <= e && study.lat >= s && study.lat <= n;
}

export function toAprobado(study: ImivStudy): AprobadoBase {
  return {
    id: study.id,
    nombre: study.nombre,
    lon: study.lon,
    lat: study.lat,
    veh_h_punta: study.veh_h_pt ?? 0,
    tipo: study.tipologia ?? DEFAULT_TIPOLOGIA,
  };
}

const VERSION_IN_NAME = /\bv\s?(\d+)\b|versi[oó]n\s+(\d+)/i;

/** «V2» si el nombre trae la versión; si no, el año del estudio. */
export function versionLabel(study: ImivStudy): string {
  const match = VERSION_IN_NAME.exec(study.nombre);
  return match ? `V${match[1] ?? match[2]}` : study.fecha.slice(0, 4);
}

export function versionSummary(study: ImivStudy): string {
  return `${versionLabel(study)} ${study.resolucion ?? "sin resolución leída"}`;
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} km`;
}

/** La Biblioteca del MTT se abre solo si el catálogo trae una URL https. */
export function safeFolderUrl(carpeta: string | null): string | null {
  return carpeta && carpeta.startsWith("https://") ? carpeta : null;
}
