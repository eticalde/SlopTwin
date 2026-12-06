import type { BusRoute } from "./data";

/** Colores categóricos validados para daltonismo; uno por familia, sin repetir. */
const FAMILY_COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
const OTHER_COLOR = "#8a8f99";

export interface RouteInfo {
  route: string;
  family: string;
  color: string;
  variants: BusRoute[];
  /** Variante con más buses en el día; de ella salen las etiquetas del mapa. */
  main: BusRoute;
}

export interface RouteFamily {
  key: string;
  label: string;
  color: string;
  routes: RouteInfo[];
}

export interface RouteIndex {
  families: RouteFamily[];
  byRoute: Map<string, RouteInfo>;
}

const cache = new WeakMap<BusRoute[], RouteIndex>();

const familyKey = (route: string) => (/^\d/.test(route) ? route[0] : (route.match(/^[A-Za-z]+/)?.[0] ?? route[0]).toUpperCase());
const familyLabel = (key: string) => (/^\d$/.test(key) ? `${key}00` : key);
const total = (r: BusRoute) => r.bph.reduce((a, b) => a + b, 0);

export function routeIndex(buses: BusRoute[]): RouteIndex {
  const cached = cache.get(buses);
  if (cached) return cached;
  const grouped = new Map<string, BusRoute[]>();
  for (const bus of buses) grouped.set(bus.route, [...(grouped.get(bus.route) ?? []), bus]);
  const keys = [...new Set([...grouped.keys()].map(familyKey))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const size = (k: string) => [...grouped.keys()].filter((r) => familyKey(r) === k).length;
  // La familia con más recorridos toma el primer color; el empate se resuelve por nombre, así no cambia entre cargas.
  const bySize = [...keys].sort((a, b) => size(b) - size(a) || a.localeCompare(b, "es", { numeric: true }));
  const colorOf = new Map(bySize.map((k, i) => [k, FAMILY_COLORS[i] ?? OTHER_COLOR]));
  const byRoute = new Map<string, RouteInfo>();
  for (const [route, variants] of grouped) {
    const family = familyKey(route);
    const main = variants.reduce((best, v) => (total(v) > total(best) ? v : best), variants[0]);
    byRoute.set(route, { route, family, color: colorOf.get(family) ?? OTHER_COLOR, variants, main });
  }
  const families = keys.map((key) => {
    const routes = [...byRoute.values()]
      .filter((r) => r.family === key)
      .sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }));
    return { key, label: familyLabel(key), color: colorOf.get(key) ?? OTHER_COLOR, routes };
  });
  const index = { families, byRoute };
  cache.set(buses, index);
  return index;
}
