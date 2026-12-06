import type { LandUse, TwinData } from "./data";
import { latToV, lonToU } from "./geo";
import type { ProjectResult } from "./project";

/** Orden de la lista: primero lo que no cumple. */
export type RuleStatus = "falla" | "tramite" | "cumple" | "sin_dato";

export interface Rule {
  id: string;
  nombre: string;
  norma: string;
  estado: RuleStatus;
  /** Qué pasa, con las cifras. */
  detalle: string;
  /** Qué dato falta para poder evaluarla. */
  falta?: string;
}

const STOP_RADIUS_M = 640;
const METRO_RADIUS_M = 960;
const ALCOHOL_RADIUS_M = 100;
const SEIA_SITE_M2 = 70_000;
const SEIA_PARKING = 1_000;
const NOISE_SCAN_M = 300;
const ORDER: RuleStatus[] = ["falla", "tramite", "cumple", "sin_dato"];
const meters = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
const hectares = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

interface Point {
  u: number;
  v: number;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const du = b.u - a.u;
  const dv = b.v - a.v;
  const len2 = du * du + dv * dv;
  const t = len2 ? Math.max(0, Math.min(1, ((p.u - a.u) * du + (p.v - a.v) * dv) / len2)) : 0;
  return Math.hypot(p.u - (a.u + t * du), p.v - (a.v + t * dv));
}

function inside(p: Point, ring: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.v > p.v !== b.v > p.v && p.u < ((b.u - a.u) * (p.v - a.v)) / (b.v - a.v) + a.u) hit = !hit;
  }
  return hit;
}

/** Metros desde un punto al borde del terreno; 0 si está dentro. */
function distanceToSite(p: Point, ring: Point[], mpu: number): number {
  if (inside(p, ring)) return 0;
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) best = Math.min(best, distanceToSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return best * mpu;
}

function traffic(result: ProjectResult): Rule {
  const m = result.metricas;
  const norma = "DS 30/2017 MTT, art. 3.6.11";
  if (m.viajes_auto_punta < 20) {
    return { id: "transito", nombre: "Impacto vial", norma: "DS 30/2017 MTT, art. 1.2.6", estado: "cumple", detalle: `Atrae ${m.viajes_auto_punta} autos por hora en su punta; bajo 20 no requiere informe.` };
  }
  const periods = Object.values(m.periodos);
  const streets = new Set(periods.flatMap((p) => p.arcos_sobre_85.map((f) => f.nombre || "calle sin nombre")));
  const cost = Math.max(...periods.map((p) => p.costo_social_delta_pct));
  const limit = result.criterios.costo_social_max_pct;
  if (m.cumple) {
    return { id: "transito", nombre: "Impacto vial", norma, estado: "cumple", detalle: `Informe ${m.categoria_imiv.toLowerCase()}. Ninguna calle nueva pasa de 85 % y el costo social sube ${cost} % (máximo ${limit} %).` };
  }
  const problems = [
    streets.size > 0 && `${streets.size} ${streets.size === 1 ? "calle pasa" : "calles pasan"} el límite de 85 % de saturación (${[...streets].slice(0, 3).join(", ")}${streets.size > 3 ? "…" : ""})`,
    cost > limit && `el costo social sube ${cost} % (máximo ${limit} %)`,
  ].filter(Boolean);
  return { id: "transito", nombre: "Impacto vial", norma, estado: "falla", detalle: `Informe ${m.categoria_imiv.toLowerCase()}: ${problems.join("; ")}.` };
}

function transit(data: TwinData, ring: Point[]): Rule {
  const near = (p: Point, radius: number) => distanceToSite(p, ring, data.mpu) <= radius;
  const stops = data.stops.filter((s) => s.kind !== "metro" && near(s, STOP_RADIUS_M)).length;
  const metro = (data.metro?.stations ?? []).filter((s) => near(s, METRO_RADIUS_M));
  const metroText = metro.length ? `${metro.length} de Metro a ${METRO_RADIUS_M} m (${metro.slice(0, 2).map((s) => s.name).join(", ")})` : `ninguna estación de Metro a ${METRO_RADIUS_M} m`;
  return {
    id: "transporte",
    nombre: "Transporte público cercano",
    norma: "DS 30/2017 MTT, art. 3.3.7 c",
    estado: "cumple",
    detalle: `Catastro que pide el informe: ${stops} paraderos a ${STOP_RADIUS_M} m del terreno y ${metroText}.`,
  };
}

/** m² por persona de la OGUC, art. 4.2.4: [más denso, menos denso] según el recinto. Solo usos con tabla directa. */
const OCCUPANCY_M2: Record<string, [number, number]> = { mall: [10, 14], clinica: [6, 20] };
const SEIA_PEOPLE = 5_000;
const SEIA_SMALL = "Si el plan regulador de la comuna no tuvo evaluación ambiental estratégica, los umbrales bajan a 5.000 m² construidos, 800 personas o 200 estacionamientos (letra g.1.2).";

function seia(result: ProjectResult): Rule {
  const norma = "DS 40/2012 MMA, art. 3 letra h.1 (zona saturada)";
  const nombre = "Evaluación ambiental";
  const site = result.terreno_m2;
  const parking = result.caracteristicas.estacionamientos;
  const reasons = [
    site >= SEIA_SITE_M2 && `el terreno mide ${hectares.format(site / 10_000)} ha (umbral: 7 ha)`,
    parking >= SEIA_PARKING && `tiene ${meters.format(parking)} estacionamientos (umbral: 1.000)`,
  ].filter(Boolean);
  if (reasons.length) {
    return { id: "seia", nombre, norma, estado: "tramite", detalle: `Debe ingresar al sistema de evaluación ambiental: ${reasons.join(" y ")}.` };
  }
  const detalle = `No ingresa por terreno (${hectares.format(site / 10_000)} de 7 ha) ni por estacionamientos (${meters.format(parking)} de 1.000).`;
  if (result.tipo === "residencial") {
    return { id: "seia", nombre, norma, estado: "sin_dato", detalle, falta: `Falta el número de viviendas (umbral: 300). ${SEIA_SMALL}` };
  }
  // Rough range only: the official load is computed room by room (corridors, food courts and storage have other factors).
  const factor = OCCUPANCY_M2[result.tipo];
  const built = result.caracteristicas.superficie_m2;
  const estimate = factor
    ? ` Estimación gruesa: entre ${meters.format(built / factor[1])} y ${meters.format(built / factor[0])} (OGUC art. 4.2.4, sin desglose por recinto).`
    : "";
  return { id: "seia", nombre, norma, estado: "sin_dato", detalle, falta: `Falta la cantidad de personas que recibe (umbral: ${meters.format(SEIA_PEOPLE)}).${estimate} ${SEIA_SMALL}` };
}

function alcohol(data: TwinData, ring: Point[]): Rule {
  const norma = "Ley 19.925, art. 8";
  const close = data.sensitive
    .map((p) => ({ p, d: distanceToSite(p, ring, data.mpu) }))
    .filter((x) => x.d <= ALCOHOL_RADIUS_M)
    .sort((a, b) => a.d - b.d);
  if (!close.length) {
    return { id: "alcoholes", nombre: "Venta de alcohol", norma, estado: "cumple", detalle: `Ningún colegio ni centro de salud a ${ALCOHOL_RADIUS_M} m del terreno.`, falta: "No incluye cárceles, cuarteles ni terminales de buses." };
  }
  const first = close[0];
  return {
    id: "alcoholes",
    nombre: "Venta de alcohol",
    norma,
    estado: "falla",
    detalle: `${close.length} ${close.length === 1 ? "lugar" : "lugares"} a menos de ${ALCOHOL_RADIUS_M} m en línea recta. El más cercano: ${first.p.name || first.p.type}, a ${meters.format(first.d)} m. Los locales a esa distancia no pueden tener patente de alcoholes.`,
    falta: "La ley mide por el recorrido a pie entre accesos, que puede ser mayor.",
  };
}

function noise(data: TwinData, ring: Point[]): Rule {
  const near = data.sensitive
    .map((p) => ({ p, d: distanceToSite(p, ring, data.mpu) }))
    .filter((x) => x.d <= NOISE_SCAN_M)
    .sort((a, b) => a.d - b.d);
  const who = near.length
    ? `${near.length} colegios o centros de salud a ${NOISE_SCAN_M} m; el más cercano, ${near[0].p.name || near[0].p.type}, a ${meters.format(near[0].d)} m.`
    : `Ningún colegio ni centro de salud a ${NOISE_SCAN_M} m.`;
  return {
    id: "ruido",
    nombre: "Ruido de obra y operación",
    norma: "DS 38/2011 MMA, arts. 6 y 7",
    estado: "sin_dato",
    detalle: `Límite en el vecino más expuesto: de 55 a 70 dB de día y de 45 a 70 de noche, según su zona. ${who}`,
    falta: "Falta la zona del plan regulador de cada vecino y el nivel de ruido del proyecto.",
  };
}

const USE_OF_TYPE: Record<string, { use: LandUse; label: string }> = {
  mall: { use: "comercio", label: "comercio" },
  clinica: { use: "salud", label: "salud" },
  jardin: { use: "educacion", label: "educación" },
  colegio: { use: "educacion", label: "educación" },
  residencial: { use: "residencial", label: "vivienda" },
  parque: { use: "area_verde", label: "área verde" },
};

function insideLine(p: Point, line: { u: ArrayLike<number>; v: ArrayLike<number> }): boolean {
  let hit = false;
  for (let i = 0, j = line.u.length - 1; i < line.u.length; j = i++) {
    const crosses = line.v[i] > p.v !== line.v[j] > p.v;
    if (crosses && p.u < ((line.u[j] - line.u[i]) * (p.v - line.v[i])) / (line.v[j] - line.v[i]) + line.u[i]) hit = !hit;
  }
  return hit;
}

/** Id of the land-use zone under the centre of the site. */
function zoneAt(data: TwinData, ring: Point[]): string | undefined {
  if (!data.zoning || ring.length < 3) return undefined;
  const centre = { u: ring.reduce((s, p) => s + p.u, 0) / ring.length, v: ring.reduce((s, p) => s + p.v, 0) / ring.length };
  return data.zoning.polygons.find((p) => insideLine(centre, p.line))?.zone;
}

/** Land use of the zone under the centre of the site; null when the area has no zoning or the type has no use. */
function landUse(result: ProjectResult, data: TwinData, ring: Point[]): Rule | null {
  const wanted = USE_OF_TYPE[result.tipo];
  if (!data.zoning || !wanted) return null;
  const norma = "Plan regulador comunal (ordenanza local)";
  const nombre = "Uso de suelo";
  const id = zoneAt(data, ring);
  const zone = id ? data.zoning.zones[id] : undefined;
  if (!id || !zone) {
    return { id: "suelo", nombre, norma, estado: "sin_dato", detalle: "El terreno no cae en una zona con normas cargadas.", falta: "Falta la norma de esa zona en la ordenanza." };
  }
  const where = `zona ${id} (${zone.name})`;
  const limits = [
    zone.max_height_m && `altura máxima ${zone.max_height_m} m`,
    zone.constructibility && `constructibilidad ${String(zone.constructibility).replace(".", ",")}`,
  ].filter(Boolean);
  if (!zone.allows[wanted.use]) {
    return { id: "suelo", nombre, norma, estado: "falla", detalle: `El terreno está en la ${where}, que no admite ${wanted.label}.` };
  }
  const allowed = zone.constructibility ? zone.constructibility * result.terreno_m2 : null;
  const built = result.caracteristicas.superficie_m2;
  if (allowed !== null && built > allowed) {
    return {
      id: "suelo",
      nombre,
      norma,
      estado: "falla",
      detalle: `La ${where} admite ${wanted.label}, pero solo ${meters.format(allowed)} m² construidos en este terreno (constructibilidad ${String(zone.constructibility).replace(".", ",")}); el proyecto tiene ${meters.format(built)} m².`,
      falta: "No se descuentan las superficies que la ordenanza excluye del cálculo, como subterráneos.",
    };
  }
  return {
    id: "suelo",
    nombre,
    norma,
    estado: "cumple",
    detalle: `La ${where} admite ${wanted.label}${limits.length ? `; ${limits.join(", ")}` : ""}.`,
    falta: "La ordenanza tiene excepciones por actividad; no se revisan los estacionamientos mínimos.",
  };
}

const MISSING_LAYERS: Rule[] = [
  { id: "aire", nombre: "Emisiones al aire", norma: "DS 31/2016 MMA, art. 64", estado: "sin_dato", detalle: "Si ingresa a evaluación ambiental, debe compensar sobre 2,5 t/año de MP10, 2 de MP2,5 u 8 de NOx.", falta: "Falta estimar las emisiones de la obra y del tránsito que atrae." },
  { id: "suelo", nombre: "Uso de suelo y estacionamientos", norma: "Plan regulador comunal", estado: "sin_dato", detalle: "El uso permitido y el mínimo de estacionamientos los fija el plan regulador de la comuna.", falta: "Falta el plan regulador en formato de mapa." },
  { id: "patrimonio", nombre: "Patrimonio y áreas protegidas", norma: "Ley 17.288, art. 30; Ley 19.300, art. 10 p", estado: "sin_dato", detalle: "Construir en zona típica, monumento, área protegida o humedal urbano exige autorización previa.", falta: "Faltan las capas de monumentos y de áreas protegidas." },
];

/** Normas que aplican al proyecto, evaluadas solo con datos; las que no se pueden evaluar dicen qué falta. */
export function evaluateRegulations(result: ProjectResult, polygon: [number, number][], data: TwinData): Rule[] {
  const ring = polygon.map(([lon, lat]) => ({ u: lonToU(lon), v: latToV(lat) }));
  const park = result.tipo === "parque";
  const rules = [
    traffic(result),
    transit(data, ring),
    !park && seia(result),
    result.tipo === "mall" && alcohol(data, ring),
    noise(data, ring),
    landUse(result, data, ring),
    ...MISSING_LAYERS.filter((r) => !(park && r.id === "aire") && !(r.id === "suelo" && data.zoning)),
  ].filter((r): r is Rule => Boolean(r));
  return rules.sort((a, b) => ORDER.indexOf(a.estado) - ORDER.indexOf(b.estado));
}

/** Whether a regulation reaches the project: yes, or only if a condition still unknown holds. */
export type Applies = "si" | "depende";

export interface Applicable {
  id: string;
  nombre: string;
  norma: string;
  aplica: Applies;
  /** Why it applies, or what decides it. */
  motivo: string;
}

export interface ProjectDraft {
  tipo: string;
  superficie_m2?: number;
  estacionamientos?: number;
  terreno_m2: number;
  polygon: [number, number][];
}

const EQUIPMENT = new Set(["mall", "clinica", "jardin", "colegio"]);
/** OGUC art. 2.1.36: occupancy load -> scale and the lowest road category that may front the site. */
const SCALES = [
  { upTo: 250, label: "básico", road: "local" },
  { upTo: 1_000, label: "menor", road: "de servicio" },
  { upTo: 6_000, label: "mediano", road: "colectora" },
  { upTo: Infinity, label: "mayor", road: "troncal o expresa" },
];

/**
 * Regulations a project must meet, known before simulating. Each rule is decided by three things only:
 * the project type, its size (built area, parking, site area) and where it is (zone and neighbours).
 * Rules that cannot reach the project are left out.
 */
export function applicableRegulations(draft: ProjectDraft, data: TwinData): Applicable[] {
  const { tipo, terreno_m2: site } = draft;
  const parking = draft.estacionamientos ?? 0;
  const built = draft.superficie_m2 ?? 0;
  const ring = draft.polygon.map(([lon, lat]) => ({ u: lonToU(lon), v: latToV(lat) }));
  const zone = zoneAt(data, ring);
  const park = tipo === "parque";
  const bySize = site >= SEIA_SITE_M2 || parking >= SEIA_PARKING;
  const factor = OCCUPANCY_M2[tipo];
  const scale = factor && built > 0 ? SCALES.find((s) => built / factor[0] <= s.upTo) : undefined;
  const near = ring.length >= 3 ? data.sensitive.filter((p) => distanceToSite(p, ring, data.mpu) <= ALCOHOL_RADIUS_M).length : null;

  const rules: (Applicable | false)[] = [
    {
      id: "traffic",
      nombre: "Impacto vial",
      norma: "DS 30/2017 MTT",
      aplica: park ? "depende" : "si",
      motivo: park ? "Solo si atrae 20 autos por hora o más." : "Por los autos que atrae; el tipo de informe sale de la simulación.",
    },
    {
      id: "suelo",
      nombre: "Uso de suelo",
      norma: "Plan regulador comunal",
      aplica: "si",
      motivo: zone ? `El terreno está en la zona ${zone}.` : "Según la zona donde quede el terreno.",
    },
    EQUIPMENT.has(tipo) && {
      id: "escala",
      nombre: "Calle que lo enfrenta",
      norma: "OGUC, art. 2.1.36",
      aplica: "si",
      motivo: scale ? `Por su tamaño (escala ${scale.label}) debe enfrentar una calle ${scale.road} o mayor.` : "A más personas, mayor categoría de calle exigida.",
    },
    !park && {
      id: "seia",
      nombre: "Evaluación ambiental",
      norma: "DS 40/2012 MMA, art. 3",
      aplica: bySize ? "si" : "depende",
      motivo: bySize
        ? site >= SEIA_SITE_M2
          ? "El terreno pasa las 7 ha."
          : "Pasa los 1.000 estacionamientos."
        : tipo === "residencial"
          ? "Desde 300 viviendas, 7 ha o 1.000 estacionamientos."
          : "Desde 5.000 personas, 7 ha o 1.000 estacionamientos.",
    },
    !park && {
      id: "aire",
      nombre: "Emisiones al aire",
      norma: "DS 31/2016 MMA, art. 64",
      aplica: "depende",
      motivo: "Solo si ingresa a evaluación ambiental.",
    },
    {
      id: "ruido",
      nombre: "Ruido de obra y operación",
      norma: "DS 38/2011 MMA",
      aplica: "si",
      motivo: "La obra es fuente regulada; el límite lo fija la zona de cada vecino.",
    },
    tipo === "mall" && {
      id: "alcohol",
      nombre: "Venta de alcohol",
      norma: "Ley 19.925, art. 8",
      aplica: "depende",
      motivo:
        near === null
          ? "Si tendrá locales con patente: ninguno a menos de 100 m de colegios o salud."
          : near > 0
            ? `Si tendrá locales con patente: hay ${near} colegio${near > 1 ? "s" : ""} o centro${near > 1 ? "s" : ""} de salud a menos de 100 m.`
            : "Si tendrá locales con patente; no hay colegios ni salud a 100 m.",
    },
    {
      id: "patrimonio",
      nombre: "Patrimonio y áreas protegidas",
      norma: "Ley 17.288; Ley 19.300",
      aplica: "depende",
      motivo: "Solo si el terreno toca una zona protegida.",
    },
  ];
  return rules.filter((r): r is Applicable => Boolean(r));
}
