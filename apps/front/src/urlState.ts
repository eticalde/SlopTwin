import type { LayerVisibility } from "./map/render";
import type { Promotor } from "./project";
import { type PageId, stackFromUrl } from "./ui/pages";

/** Estado inicial que se puede pedir en la URL, para abrir el gemelo directo en una vista. */
export interface UrlState {
  area: string | null;
  zoom: number | null;
  lon: number | null;
  lat: number | null;
  /** Segundos desde la medianoche. */
  time: number | null;
  paused: boolean;
  layers: LayerVisibility | null;
  plot: [number, number][] | null;
  /** Punto del terreno por donde entran los autos y punto por donde salen. */
  entrada: { lon: number; lat: number } | null;
  salida: { lon: number; lat: number } | null;
  tipo: string | null;
  promotor: Promotor | null;
  simulate: boolean;
  /** Páginas de la evaluación abiertas sobre el resumen, por `page` o por la `tab` de antes. */
  pages: PageId[];
  /** `render=engine`: los autos del motor de agentes en vez de los del modelo. */
  agentCars: boolean;
}

const LAYER_KEYS: (keyof LayerVisibility)[] = [
  "speed",
  "vehicles",
  "buses",
  "routes",
  "metro",
  "signals",
  "stops",
  "sources",
  "buildings",
  "measured",
  "onlyMeasured",
];
const PROMOTORES: Promotor[] = ["privado", "publico"];
const ENGINE_RENDER = "engine";
const MIN_PLOT_CORNERS = 3;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;

function parseNumber(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Acepta «18», «18:30» o «18:30:15». */
function parseTime(value: string | null): number | null {
  if (!value) return null;
  const parts = value.split(":").map(Number);
  if (parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  const [h, m = 0, s = 0] = parts;
  if (h >= 24 || m >= 60 || s >= 60) return null;
  return h * SECONDS_PER_HOUR + m * SECONDS_PER_MINUTE + s;
}

/** Lista separada por comas con las capas encendidas; las demás quedan apagadas. */
function parseLayers(value: string | null): LayerVisibility | null {
  if (value === null) return null;
  const on = new Set(value.split(",").map((s) => s.trim()));
  return Object.fromEntries(LAYER_KEYS.map((key) => [key, on.has(key)])) as unknown as LayerVisibility;
}

/** Esquinas «lon,lat» separadas por punto y coma. */
function parsePlot(value: string | null): [number, number][] | null {
  if (!value) return null;
  const corners = value.split(";").map((pair) => pair.split(",").map(Number));
  if (corners.length < MIN_PLOT_CORNERS) return null;
  if (corners.some((c) => c.length !== 2 || !c.every(Number.isFinite))) return null;
  return corners as [number, number][];
}

/** Un punto «lon,lat». */
function parsePoint(value: string | null): { lon: number; lat: number } | null {
  if (!value) return null;
  const [lon, lat, ...rest] = value.split(",").map(Number);
  if (rest.length || !Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return { lon, lat };
}

/**
 * Lee el estado inicial desde los parámetros de la URL. Un parámetro ausente o inválido queda en
 * null y la app usa su valor por defecto.
 *
 * Args:
 *   search: la parte `?…` de la URL; por defecto, la de la página.
 *
 * Returns:
 *   El estado pedido, con null en lo que no se pidió.
 */
export function readUrlState(search: string = window.location.search): UrlState {
  const params = new URLSearchParams(search);
  const tipo = params.get("tipo");
  const promotor = params.get("promotor") as Promotor | null;
  return {
    area: params.get("area"),
    zoom: parseNumber(params.get("zoom")),
    lon: parseNumber(params.get("lon")),
    lat: parseNumber(params.get("lat")),
    time: parseTime(params.get("time")),
    paused: params.has("paused"),
    layers: parseLayers(params.get("layers")),
    plot: parsePlot(params.get("plot")),
    entrada: parsePoint(params.get("entrada")),
    salida: parsePoint(params.get("salida")),
    tipo: tipo || null,
    promotor: promotor && PROMOTORES.includes(promotor) ? promotor : null,
    simulate: params.has("simulate"),
    pages: stackFromUrl(params.get("page"), params.get("tab")),
    agentCars: params.get("render") === ENGINE_RENDER,
  };
}
