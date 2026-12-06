import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ACCESS_SIDES,
  accessFronts,
  accessItems,
  accessSummary,
  gateMarks,
  gateSpots,
  markedAccess,
  type AccessMarks,
  type AccessSide,
} from "./access";
import { publishApp } from "./agentHooks";
import { loadAreas, loadTwin, type AreaInfo, type TwinData } from "./data";
import { latToV, lonToU, uToLon, vToLat, zoomFromScale } from "./geo";
import {
  DEFAULT_SEARCH_RADIUS,
  distanceM,
  loadImivIndex,
  nearbyGroups,
  polygonCentroid,
  SEARCH_RADII,
  toAprobado,
  useImivDetails,
  type ImivStudy,
  type SearchRadius,
} from "./imiv";
import {
  fitMap,
  type FitCell,
  type FitMap,
  loadCatalog,
  polygonArea,
  SHORT_LABEL,
  simulateProject,
  sweepProject,
  type Catalog,
  type Features,
  type Candidate,
  type ProjectResult,
  type Promotor,
  type Sweep,
} from "./project";
import { applyOverlay, NO_MARKS, type MapMarks } from "./scenarios";
import { applyMobility, type CapaMovilidad, OCUPACION_INICIAL } from "./movilidad";
import { type MapFocus, MapCanvas, type MapInset, type Selection } from "./map/MapCanvas";
import type { ImivMarks } from "./map/imiv";
import type { LayerVisibility } from "./map/render";
import { clock } from "./sim/clock";
import { setSimProject } from "./sim/micro";
import { tripsOf } from "./sim/trips";
import { useAccess } from "./useAccess";
import { useWorks } from "./useWorks";
import { drawnWorks, workEffects, type WorkTool } from "./works";
import { AreaPicker } from "./ui/AreaPicker";
import { Inspector } from "./ui/Inspector";
import { LayersPanel } from "./ui/LayersPanel";
import { DrawBar, type Escenario, ProjectFields, ProjectPanel, ProjectsUnavailable, SimulateBar } from "./ui/ProjectPanel";
import { EvaluationFooter, EvaluationPane } from "./ui/EvaluationPane";
import { type PageId, stackMapStep } from "./ui/pages";
import { projectPeakPeriod, worstCostPeriod } from "./ui/verdict";
import { FitPanel } from "./ui/FitPanel";
import { Optimizer } from "./ui/Optimizer";
import { ImivDossier } from "./ui/ImivDossier";
import { ImivSection, type ImivVariant, nearbyCounts, nearbySummary } from "./ui/ImivSection";
import { integer } from "./ui/ResultsPanel";
import { Legend } from "./ui/Legend";
import { SpeedLegend } from "./ui/SpeedLegend";
import { ProjectCarsLegend } from "./ui/ProjectCarsLegend";
import { WorksPanel } from "./ui/WorksPanel";
import { MobilityLegend } from "./ui/movilidad/MobilityLegend";
import { MetroLegend } from "./ui/MetroLegend";
import { RoutesLegend } from "./ui/RoutesLegend";
import { QualityLegend } from "./ui/QualityLegend";
import { evaluateRegulations } from "./regulations";
import { Timeline } from "./ui/Timeline";
import { readUrlState } from "./urlState";
import { type Detent, Sheet, type Stage, STAGES } from "./ui/Sheet";
import { ScenarioSwitch } from "./ui/ScenarioSwitch";
import { MapCaption, type MapLayerShown } from "./ui/MapCaption";
import { type MapStep, SheetMapContext, type SheetMapLink } from "./ui/sheetMap";
import { useReadingStep } from "./ui/useReadingStep";
import { useReducedMotion } from "./ui/useReducedMotion";
import { LegendStack } from "./ui/LegendStack";
import { useMediaQuery } from "./ui/useMediaQuery";
import { routeIndex } from "./routes";

// Start with what answers "how is traffic now": everything else is one click away in the layers menu.
const DEFAULT_LAYERS: LayerVisibility = {
  speed: true,
  vehicles: true,
  buses: true,
  routes: false,
  metro: false,
  signals: false,
  stops: false,
  sources: false,
  buildings: true,
  measured: false,
  imiv: true,
  onlyMeasured: false,
  sensitive: false,
  zones: false,
};

const HOME_AREA = "conchali";
// Zoom con el que se abre un terreno, el mismo de la evaluación.
const PLOT_ZOOM = 16.4;
// Zoom al que una tarjeta de movilidad lleva el mapa hasta la calle que nombra.
const STREET_ZOOM = 16;
// Zoom más lejano y más cercano al encuadrar un recorrido de buses.
const ROUTE_MIN_ZOOM = 13;
const ROUTE_MAX_ZOOM = PLOT_ZOOM;
// Fracción del mapa visible que ocupa un recorrido encuadrado.
const ROUTE_FILL = 0.8;
// Capa que tiene que estar encendida para que se vea cada tipo de selección.
const SELECTION_TO_LAYER: Partial<Record<NonNullable<Selection>["kind"], keyof LayerVisibility>> = {
  route: "routes",
  stop: "stops",
  measured: "measured",
  imiv: "imiv",
};
const URL_STATE = readUrlState();

/** Entrada y salida de autos pedidas en la URL, que valen junto con su terreno. */
function urlAccess(): AccessMarks {
  const marks: AccessMarks = {};
  for (const side of ACCESS_SIDES) {
    const point = URL_STATE[side];
    if (URL_STATE.plot && point) marks[side] = { u: lonToU(point.lon), v: latToV(point.lat) };
  }
  return marks;
}

const URL_ACCESS = urlAccess();
// Movimiento del puntero sobre el mapa que ya cuenta como arrastre y suelta el mapa de la hoja.
const DRAG_DETACH_PX = 6;
// Metros por grado de latitud y, en el ecuador, de longitud.
const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LON = 111_320;
const SECONDS_PER_HOUR = 3600;

const decimal2 = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });

// Hasta este ancho la hoja va abajo, como en un teléfono; desde ahí, a la izquierda del mapa.
const PHONE_QUERY = "(max-width: 900px)";
// Altura que el flujo da a la hoja en cada paso; quien la usa puede cambiarla con el asa.
const STAGE_TO_DETENT: Record<Stage, Detent> = { terreno: "peek", proyecto: "half", simular: "full", evaluar: "full" };
const DETENT_TO_TOKEN: Record<Detent, string> = { peek: "--sheet-peek", half: "--sheet-half", full: "--sheet-full" };
// Estado del mapa al que lleva cada paso del encabezado de la hoja; «Simular» es una acción y no tiene sección.
const STAGE_TO_MAP_STEP: Record<Stage, MapStep> = { terreno: "terreno", proyecto: "proyecto", simular: "veredicto", evaluar: "veredicto" };
const LINKED_STAGES: Stage[] = ["terreno", "proyecto", "evaluar"];

// Capas que enciende el estado del mapa de una página, y cómo las nombra el rótulo «Mostrando».
const STEP_TO_LAYERS: Partial<Record<MapStep, (keyof LayerVisibility)[]>> = {
  normas: ["zones", "sensitive"],
  base: ["imiv"],
  calculo: ["measured"],
};
const STEP_TO_LAYER_LABEL: Partial<Record<MapStep, string>> = {
  normas: "zonas del plan regulador, colegios y salud",
  base: "informes IMIV cercanos",
  calculo: "estaciones de conteo",
};
// Escenario que pinta el mapa en cada estado de página.
const STEP_TO_ESCENARIO: Partial<Record<MapStep, Escenario>> = {
  veredicto: "diferencia",
  transito: "diferencia",
  movilidad: "proyecto",
  proyecto: "proyecto",
  tramite: "proyecto",
  normas: "base",
  base: "base",
  calculo: "base",
};

/** Valor numérico de un token de tokens.css, en píxeles o en porcentaje. */
function tokenNumber(name: string): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
}

// En el teléfono, lo que tapan arriba la barra de la zona y el rótulo del mapa; abajo, la hoja ya incluye la franja de la hora.
const PHONE_TOP_PX = 140;

/** Lo que tapa la hoja: una franja a la izquierda en escritorio o abajo en el teléfono, con lo que va sobre ella. */
function sheetInset(phone: boolean, wide: boolean, detent: Detent): MapInset {
  if (phone) return { left: 0, top: PHONE_TOP_PX, bottom: (window.innerHeight * tokenNumber(DETENT_TO_TOKEN[detent])) / 100 };
  return { left: tokenNumber("--gap") + tokenNumber(wide ? "--sheet-w-wide" : "--sheet-w"), bottom: 0 };
}

// Mall que no cumple por un tramo de Av. La Palmilla; con 40.000 m² ya cumple.
// Con una herramienta de obras activa el mapa solo necesita saber que el clic es suyo.
const NO_HOVER = () => {};

const EXAMPLE = {
  poligono: [
    [-70.667447, -33.395063],
    [-70.665544, -33.395063],
    [-70.665544, -33.396285],
    [-70.667447, -33.396285],
  ] as [number, number][],
  tipo: "mall",
  promotor: "privado" as Promotor,
  caracteristicas: { superficie_m2: 60_000 },
};

/** Terreno cuadrado alrededor de un punto, con el área que pide la superficie construida. */
function squareAround(lon: number, lat: number, areaM2: number): [number, number][] {
  const half = Math.sqrt(areaM2) / 2;
  const dlat = half / 110_540;
  const dlon = half / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [
    [lon - dlon, lat + dlat],
    [lon + dlon, lat + dlat],
    [lon + dlon, lat - dlat],
    [lon - dlon, lat - dlat],
  ];
}

/** Rectángulo [oeste, sur, este, norte] que contiene un círculo de `meters` alrededor de un punto. */
function boxAround(lon: number, lat: number, meters: number): [number, number, number, number] {
  const dlat = meters / M_PER_DEG_LAT;
  const dlon = meters / (M_PER_DEG_LON * Math.cos((lat * Math.PI) / 180));
  return [lon - dlon, lat - dlat, lon + dlon, lat + dlat];
}

// El sello con el nombre del proyecto se dibuja sobre su punto, a esta distancia al norte en el zoom del terreno.
const STAMP_RISE_M = 45;
// Distancia entre el sello y el acceso desde la que el ícono de los autos ya no lo tapa.
const STAMP_CLEAR_M = 70;

/**
 * Punto del terreno bajo el que va el sello del proyecto: el sitio o, si su sello tapa el acceso, donde el mapa
 * dibuja el ícono de los autos, el vértice cuyo sello queda más lejos de él.
 */
function stampAnchor(sitio: { lon: number; lat: number }, plot: [number, number][], access: { lon: number; lat: number } | undefined) {
  if (!access) return sitio;
  const stampGap = (p: { lon: number; lat: number }) => distanceM(p.lon, p.lat + STAMP_RISE_M / M_PER_DEG_LAT, access.lon, access.lat);
  if (stampGap(sitio) >= STAMP_CLEAR_M) return sitio;
  return [sitio, ...plot.map(([lon, lat]) => ({ lon, lat }))].reduce((best, p) => (stampGap(p) > stampGap(best) ? p : best));
}

/** Lleva el reloj al centro del período que decide el veredicto, salvo que ya esté en él. */
function jumpToWorstPeriod(result: ProjectResult) {
  const { label, h0, h1 } = worstCostPeriod(result);
  const t = clock.get().t;
  if (t >= h0 * SECONDS_PER_HOUR && t < h1 * SECONDS_PER_HOUR) return;
  clock.jump((h0 + 0.5) * SECONDS_PER_HOUR, `${label}, el período que decide el veredicto`);
}

/** Lleva el reloj a la hora punta del proyecto, la del trámite, salvo que ya esté en ella. */
function jumpToProjectPeak(result: ProjectResult) {
  const { label, h0, h1 } = projectPeakPeriod(result);
  const t = clock.get().t;
  if (t >= h0 * SECONDS_PER_HOUR && t < h1 * SECONDS_PER_HOUR) return;
  clock.jump((h0 + 0.5) * SECONDS_PER_HOUR, `${label}, la hora punta del proyecto`);
}

/** Rectángulo [oeste, sur, este, norte] de la zona estudiada: las cuadras del área de influencia. */
function studyZoneBox(data: TwinData, result: ProjectResult): [number, number, number, number] | null {
  const ids = new Set(result.area_influencia ?? []);
  const lons: number[] = [];
  const lats: number[] = [];
  for (const seg of data.segments) {
    if (!ids.has(seg.id)) continue;
    for (let i = 0; i < seg.center.u.length; i++) {
      lons.push(uToLon(seg.center.u[i]));
      lats.push(vToLat(seg.center.v[i]));
    }
  }
  if (!lons.length) return null;
  return [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
}

function nearestLevel(levels: number[], target: number) {
  return levels.reduce((best, l) => (Math.abs(l - target) < Math.abs(best - target) ? l : best), levels[0]);
}

function cellAt(fit: FitMap, lon: number, lat: number) {
  return fit.celdas.find((c) => Math.abs(c.lon - lon) <= fit.celda.lon / 2 && Math.abs(c.lat - lat) <= fit.celda.lat / 2) ?? null;
}

function centroid(points: [number, number][]) {
  const n = points.length || 1;
  const sum = points.reduce((acc, [lon, lat]) => [acc[0] + lon, acc[1] + lat], [0, 0]);
  return { lon: sum[0] / n, lat: sum[1] / n };
}

/** Vista pedida en la URL; un terreno sin centro explícito se abre centrado en él. */
function urlStartView() {
  const { zoom, lon, lat, plot } = URL_STATE;
  const plotCenter = plot && lon === null && lat === null ? centroid(plot) : null;
  if (zoom === null && lon === null && lat === null && !plotCenter) return null;
  return {
    lon: lon ?? plotCenter?.lon ?? null,
    lat: lat ?? plotCenter?.lat ?? null,
    zoom: zoom ?? (plotCenter ? PLOT_ZOOM : null),
  };
}

/** Encuadre que muestra entero un recorrido en la parte visible del mapa. */
function routeFocus(data: TwinData, route: string, visibleW: number): MapFocus | null {
  const variants = routeIndex(data.buses).byRoute.get(route)?.variants;
  if (!variants?.length) return null;
  const [u0, v0, u1, v1] = variants
    .map((variant) => variant.line.bbox)
    .reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
  const k = Math.min((visibleW * ROUTE_FILL) / (u1 - u0 || 1e-9), (window.innerHeight * ROUTE_FILL) / (v1 - v0 || 1e-9));
  const zoom = Math.min(ROUTE_MAX_ZOOM, Math.max(ROUTE_MIN_ZOOM, zoomFromScale(k)));
  return { lon: uToLon((u0 + u1) / 2), lat: vToLat((v0 + v1) / 2), zoom, key: `route:${route}:${Date.now()}` };
}

function projectLabel(result: ProjectResult) {
  const owner = result.promotor === "publico" ? " (público)" : "";
  if (result.tipo === "parque") {
    const ha = result.caracteristicas.area_verde_m2 / 10_000;
    return `${result.nombre}, ${decimal2.format(ha)} ha${owner}`;
  }
  return `${result.nombre}, ${integer.format(result.caracteristicas.superficie_m2)} m²${owner}`;
}

const AREA_MARGIN = 0.8;
const MIN_AREA_ZOOM = 13;

/** Cámara que deja toda la zona en pantalla, para que se vea su contorno. */
function wholeArea([w, s, e, n]: [number, number, number, number], id: string) {
  const fit = Math.min(window.innerWidth / (lonToU(e) - lonToU(w)), window.innerHeight / (latToV(s) - latToV(n))) * AREA_MARGIN;
  const box: [number, number, number, number] = [w, s, e, n];
  return { lon: (w + e) / 2, lat: (s + n) / 2, zoom: Math.max(zoomFromScale(fit), MIN_AREA_ZOOM), key: `area:${id}:${Date.now()}`, box };
}

export function App() {
  const [data, setData] = useState<TwinData | null>(null);
  const [areas, setAreas] = useState<AreaInfo[]>([]);
  const [areaId, setAreaId] = useState(HOME_AREA);
  const [error, setError] = useState<string | null>(null);
  const [layers, setLayers] = useState(URL_STATE.layers ?? DEFAULT_LAYERS);
  const [selection, setSelection] = useState<Selection>(null);
  const urlSimulates = Boolean(URL_STATE.plot && URL_STATE.simulate);
  const [escenario, setEscenario] = useState<Escenario>(urlSimulates ? "diferencia" : "proyecto");
  const [capa, setCapa] = useState<CapaMovilidad | null>(null);
  const [ocupacion, setOcupacion] = useState(OCUPACION_INICIAL);
  const [stack, setStack] = useState<PageId[]>(URL_STATE.pages);
  const [version, setVersion] = useState(0);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [polygon, setPolygon] = useState<[number, number][]>(URL_STATE.plot ?? []);
  const [drawing, setDrawing] = useState(false);
  const [closed, setClosed] = useState(Boolean(URL_STATE.plot));
  const [promotor, setPromotor] = useState<Promotor>(URL_STATE.promotor ?? "privado");
  const [tipo, setTipo] = useState(URL_STATE.tipo ?? "mall");
  const [features, setFeatures] = useState<Features>({});
  // La opción del optimizador que se aplicó; vale mientras sus obras sigan en `features`.
  const [opcion, setOpcion] = useState<Candidate | null>(null);
  const [requested, setRequested] = useState(urlSimulates);
  const [result, setResult] = useState<ProjectResult | null>(null);
  // El resultado anterior al último ajuste, para mostrar qué cambió.
  const [previous, setPrevious] = useState<ProjectResult | null>(null);
  const resultRef = useRef<ProjectResult | null>(null);
  resultRef.current = result;
  const [loading, setLoading] = useState(false);
  // El modelo respondió sin leer las obras del pedido: es una versión anterior a ellas.
  const [worksIgnored, setWorksIgnored] = useState(false);
  // Lo mismo con la entrada y la salida marcadas en el terreno.
  const [accessIgnored, setAccessIgnored] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [pendingArea, setPendingArea] = useState<string | null>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  // Altura elegida con el asa; vale solo mientras el flujo siga en el mismo paso.
  const [detentChoice, setDetentChoice] = useState<{ stage: Stage | null; detent: Detent } | null>(null);
  const [wide, setWide] = useState(false);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [startView, setStartView] = useState(urlStartView);
  const [studies, setStudies] = useState<ImivStudy[]>([]);
  const [imivRadius, setImivRadius] = useState<SearchRadius>(DEFAULT_SEARCH_RADIUS);
  const [summed, setSummed] = useState<string[]>([]);
  const areaReq = useRef(0);
  const [fitOpen, setFitOpen] = useState(false);
  const [routesInView, setRoutesInView] = useState<string[]>([]);
  const [fit, setFit] = useState<FitMap | null>(null);
  const [fitLoading, setFitLoading] = useState(false);
  const [fitError, setFitError] = useState<string | null>(null);
  const [fitSize, setFitSize] = useState(40_000);
  const [fitHover, setFitHover] = useState<FitCell | null>(null);
  const reducedMotion = useReducedMotion();
  // El mapa sigue la sección de la hoja que se lee hasta que se mueve a mano; con movimiento reducido solo cambia con clics.
  const [following, setFollowing] = useState(true);
  const sheetBody = useRef<HTMLDivElement>(null);
  // Última sección cuyo estado se llevó al mapa, o que ya estaba a la vista al cambiar el contenido de la hoja.
  const lastShown = useRef<MapStep | null>(null);
  const dragFrom = useRef<[number, number] | null>(null);
  // Capas que encendió el estado del mapa de la página abierta; se apagan al dejarla.
  const stepLayers = useRef<(keyof LayerVisibility)[]>([]);
  const [layerStep, setLayerStep] = useState<MapStep | null>(null);

  const isHome = areaId === HOME_AREA;
  const redrawMap = useCallback(() => setVersion((v) => v + 1), []);
  const obras = useWorks(data, isHome, redrawMap, escenario !== "base");
  const drawn = useMemo(() => drawnWorks(obras.works), [obras.works]);
  const effects = useMemo(() => workEffects(result?.obras_dibujadas), [result]);
  const acceso = useAccess(isHome ? data : null, polygon, URL_ACCESS);
  const marked = useMemo(() => markedAccess(acceso.marks), [acceso.marks]);
  // La calle frente a cada acceso se busca en la red del mapa, que cambia con las obras.
  const fronts = useMemo(() => (data ? accessFronts(data, acceso.marks) : {}), [data, acceso.marks, version]);
  const gates = accessIgnored ? undefined : result?.accesos_marcados;
  const accessList = useMemo(
    () => accessItems(acceso.marks, fronts, gates, Math.round((result?.criterios.saturacion_max ?? 0) * 100)),
    [acceso.marks, fronts, gates, result],
  );
  const addedSignals = obras.works.signals.length;
  // Un semáforo recién agregado se tiene que ver: se prende su capa.
  useEffect(() => {
    if (addedSignals) setLayers((l) => (l.signals ? l : { ...l, signals: true }));
  }, [addedSignals]);
  const marks = useMemo<MapMarks>(() => {
    if (!isHome) return NO_MARKS;
    const at = (p: { lon: number; lat: number }) => ({ u: lonToU(p.lon), v: latToV(p.lat) });
    return {
      ...NO_MARKS,
      terreno: polygon.map(([lon, lat]) => at({ lon, lat })),
      terrenoAbierto: drawing,
      sitio: result ? at(stampAnchor(result.sitio, polygon, result.accesos[0])) : null,
      etiqueta: result ? (SHORT_LABEL[result.tipo] ?? result.nombre) : "",
      // Con la entrada y la salida marcadas, sus fichas ya muestran por dónde pasan los autos.
      accesos: result && !gates?.entrada ? result.accesos.map(at) : [],
      verde: tipo === "parque",
      ganan: result?.bienestar?.ganan_acceso.map(([lon, lat]) => at({ lon, lat })) ?? [],
      radio: result?.bienestar && result.tipo === "parque" && data ? result.bienestar.radio_m / data.mpu : 0,
      obras: obras.marks,
      puertas: escenario === "base" ? [] : gateMarks(acceso.marks, fronts),
      cabe:
        fitOpen && fit
          ? {
              cells: fit.celdas.map((c) => ({ ...at(c), fits: c.max_m2 >= fitSize })),
              hu: Math.abs(lonToU(fit.celda.lon / 2) - lonToU(0)),
              hv: Math.abs(latToV(-33.4 + fit.celda.lat / 2) - latToV(-33.4)),
              hover: fitHover ? at(fitHover) : null,
            }
          : null,
    };
  }, [isHome, polygon, drawing, result, tipo, data, fitOpen, fit, fitSize, fitHover, obras.marks, acceso.marks, fronts, gates, escenario]);
  const split = isHome && requested && closed;
  const terrainReady = isHome && closed && !drawing;
  const stage: Stage | null = !isHome ? null : split ? (result ? "evaluar" : "simular") : terrainReady ? "proyecto" : "terreno";
  // En el teléfono la evaluación abre a media altura, para que el terreno siga a la vista sobre la hoja.
  const stageDetent = stage ? (phone && split ? "half" : STAGE_TO_DETENT[stage]) : "peek";
  const detent = detentChoice && detentChoice.stage === stage ? detentChoice.detent : stageDetent;
  const sheetWide = wide && split && !phone;
  const inset = sheetInset(phone, sheetWide, detent);
  const nearby = useMemo(
    () => (terrainReady ? nearbyGroups(studies, polygon, imivRadius) : []),
    [terrainReady, studies, polygon, imivRadius],
  );
  const situacionBase = useMemo(
    () => nearby.filter((g) => summed.includes(g.latest.id)).map((g) => toAprobado(g.latest)),
    [nearby, summed],
  );
  const situacionBaseKey = situacionBase.map((a) => a.id).join("|");
  const openStudy = selection?.kind === "imiv" ? studies.find((s) => s.id === selection.id) : undefined;
  const dossier = useImivDetails(openStudy ? [openStudy] : []);
  const openDetail = openStudy ? (dossier.idToDetail.get(openStudy.id) ?? null) : null;
  const plotCentroid = useMemo(() => (terrainReady ? polygonCentroid(polygon) : null), [terrainReady, polygon]);
  const imivMarks = useMemo<ImivMarks>(() => {
    const meters = SEARCH_RADII.find((r) => r.id === imivRadius)?.meters ?? 0;
    const junctions = (openDetail?.cruces ?? []).flatMap((c) =>
      c.lon === null || c.lat === null ? [] : [{ u: lonToU(c.lon), v: latToV(c.lat) }],
    );
    const measures = (openDetail?.medidas ?? []).flatMap((m) =>
      m.lon === null || m.lat === null ? [] : [{ u: lonToU(m.lon), v: latToV(m.lat) }],
    );
    return {
      pins: studies,
      search: plotCentroid && meters && data ? { center: { u: lonToU(plotCentroid[0]), v: latToV(plotCentroid[1]) }, radius: meters / data.mpu } : null,
      junctions,
      measures,
    };
  }, [studies, plotCentroid, imivRadius, openDetail, data]);
  const areaM2 = useMemo(() => polygonArea(polygon), [polygon]);
  const diff = escenario === "diferencia" && Boolean(result);
  const plotView = useMemo(() => (closed && polygon.length >= 3 ? { ...centroid(polygon), zoom: PLOT_ZOOM } : null), [closed, polygon]);
  // Vista a la que vuelve el mapa: el terreno dibujado o, sin terreno, el centro de la zona.
  const home = isHome ? plotView : null;
  const sheetLinked = terrainReady && !fitOpen && Boolean(data);
  const evaluating = split && Boolean(result);
  const { reading, scrolled, hold } = useReadingStep(sheetBody, [stage, stack.join("/"), Boolean(result)].join("|"), sheetLinked);
  const goHome = () => {
    if (home) setFocus({ ...home, key: `home:${Date.now()}` });
    else if (data && !isHome) setFocus(wholeArea(data.meta.bbox, areaId));
    else if (data) setFocus({ lon: data.meta.center[0], lat: data.meta.center[1], zoom: PLOT_ZOOM, key: `home:${Date.now()}` });
  };

  useEffect(() => {
    if (!data || !isHome) return;
    applyOverlay(data, escenario === "base" ? null : (result?.overlay ?? null));
    applyMobility(data, result?.movilidad ?? null, ocupacion);
    setVersion((v) => v + 1);
  }, [data, isHome, result, escenario, ocupacion]);

  // Los autos del proyecto entran y salen por su acceso en la simulación, salvo en el escenario de hoy.
  useEffect(() => {
    if (!data || !isHome) return;
    const shown = escenario === "base" ? null : result;
    const type = catalog?.tipos.find((t) => t.id === shown?.tipo);
    const at = (p: { lon: number; lat: number }) => ({ u: lonToU(p.lon), v: latToV(p.lat) });
    const plot = polygon.map(([lon, lat]) => at({ lon, lat }));
    const near = shown?.accesos[0] ? at(shown.accesos[0]) : null;
    const spots = gateSpots(shown?.accesos_marcados, at);
    setSimProject(data, shown ? tripsOf(shown.metricas.viajes_auto_punta, type, shown.caracteristicas.acceso, plot, near, spots) : null);
  }, [data, isHome, result, escenario, catalog, polygon, obras.works]);

  useEffect(() => {
    if (!requested || !closed || polygon.length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        setLoading(true);
        setSimError(null);
        simulateProject(
          {
            tipo,
            promotor,
            poligono: polygon,
            caracteristicas: features,
            obras_dibujadas: drawn,
            accesos_marcados: marked,
            situacion_base: situacionBase.length ? situacionBase : undefined,
          },
          controller.signal,
        )
          .then((r) => {
            setPrevious(resultRef.current);
            setResult(r);
            setWorksIgnored(Boolean(drawn) && !r.obras_dibujadas);
            setAccessIgnored(Boolean(marked) && !r.accesos_marcados);
            setLoading(false);
          })
          .catch((err: Error) => {
            if (err.name === "AbortError") return;
            setSimError(err.message);
            setLoading(false);
          });
      },
      result ? 400 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // Vuelve a simular cuando cambia el proyecto, no cuando llega el resultado.
  }, [requested, closed, polygon, tipo, promotor, features, drawn, marked, situacionBaseKey]);

  useEffect(() => {
    setSweep(null);
  }, [polygon, tipo, features.estacionamientos]);

  const runSweep = () => {
    setSweeping(true);
    setSimError(null);
    sweepProject({ tipo, promotor, poligono: polygon, caracteristicas: features })
      .then(setSweep)
      .catch((err: Error) => setSimError(err.message))
      .finally(() => setSweeping(false));
  };
  // Elegir el acceso por su calle deja sin efecto la entrada y la salida marcadas en el terreno.
  const pickCombination = (superficie: number, street: string) => {
    acceso.reset();
    setFeatures((f) => ({ ...f, superficie_m2: superficie, acceso: street, obras: undefined }));
  };
  // Las obras del optimizador valen para su acceso y estacionamientos; un cambio a mano las descarta.
  const editFeatures = (f: Features) => setFeatures({ ...f, obras: undefined });

  const startDraw = () => {
    obras.reset();
    acceso.reset();
    setSelection(null);
    setPolygon([]);
    setFeatures({});
    setSummed([]);
    setResult(null);
    setPrevious(null);
    setRequested(false);
    setSimError(null);
    setClosed(false);
    setDrawing(true);
    setEscenario("proyecto");
  };
  const addPoint = (lon: number, lat: number) =>
    setPolygon((pts) => {
      const last = pts.at(-1);
      if (last && Math.abs(last[0] - lon) < 2e-5 && Math.abs(last[1] - lat) < 2e-5) return pts;
      return [...pts, [lon, lat]];
    });
  const closeDraw = () => {
    if (polygon.length < 3) return;
    setDrawing(false);
    setClosed(true);
  };
  const cancelDraw = () => {
    setDrawing(false);
    setPolygon([]);
    setClosed(false);
  };
  const chooseTipo = (next: string) => {
    setTipo(next);
    setFeatures((f) => ({ acceso: f.acceso }));
  };
  const choosePromotor = (next: Promotor) => {
    setPromotor(next);
    const allowed = catalog?.tipos.filter((t) => (t.promotor ?? ["privado"]).includes(next)) ?? [];
    if (allowed.length && !allowed.some((t) => t.id === tipo)) chooseTipo(allowed[0].id);
  };
  const simulate = () => {
    setSelection(null);
    setRequested(true);
    setEscenario("diferencia");
    setFocus({ ...centroid(polygon), zoom: PLOT_ZOOM, key: `open:${Date.now()}` });
  };
  const loadExample = () => {
    obras.reset();
    acceso.reset();
    setSelection(null);
    setDrawing(false);
    setPolygon(EXAMPLE.poligono);
    setClosed(true);
    setPromotor(EXAMPLE.promotor);
    setTipo(EXAMPLE.tipo);
    setFeatures(EXAMPLE.caracteristicas);
    setResult(null);
    setSweep(null);
    setSimError(null);
    setRequested(true);
    setEscenario("diferencia");
    setFocus({ ...centroid(EXAMPLE.poligono), zoom: 16.4, key: `example:${Date.now()}` });
  };
  /** Enciende las capas que pide un estado del mapa y apaga las que había encendido el anterior. */
  const applyStepLayers = (step: MapStep) => {
    const wanted = (STEP_TO_LAYERS[step] ?? []).filter((k) => (k === "zones" ? Boolean(data?.zoning) : k === "sensitive" ? Boolean(data?.sensitive.length) : true));
    const next = { ...layers };
    for (const k of stepLayers.current) if (!wanted.includes(k)) next[k] = false;
    const added = wanted.filter((k) => !layers[k]);
    for (const k of wanted) next[k] = true;
    stepLayers.current = [...stepLayers.current.filter((k) => wanted.includes(k)), ...added];
    if (Object.keys(next).some((k) => next[k as keyof LayerVisibility] !== layers[k as keyof LayerVisibility])) setLayers(next);
    setLayerStep(wanted.length ? step : null);
  };
  /** Lleva el mapa al estado de una sección de la hoja: escenario, capas, hora y encuadre. */
  const showStep = (step: MapStep | null) => {
    if (!step || step === "keep") return;
    lastShown.current = step;
    if (!isHome || !data) return;
    const key = `paso:${step}:${Date.now()}`;
    if (step !== "movilidad") setCapa(null);
    applyStepLayers(step);
    if (result && STEP_TO_ESCENARIO[step]) setEscenario(STEP_TO_ESCENARIO[step]!);
    if (step === "terreno") {
      if (result) setEscenario("base");
      setFocus(plotView ? { ...plotView, key } : wholeArea(data.meta.bbox, areaId));
      return;
    }
    if (step === "base") {
      const meters = SEARCH_RADII.find((r) => r.id === imivRadius)?.meters ?? 0;
      if (!plotCentroid || !meters) return;
      const [lon, lat] = plotCentroid;
      const box = boxAround(lon, lat, meters);
      // Si el mapa libre es muy bajo para encuadrar el círculo, como en el teléfono, se encuadra su ancho.
      const widthZoom = zoomFromScale(((window.innerWidth - inset.left) * ROUTE_FILL) / (lonToU(box[2]) - lonToU(box[0])));
      setFocus({ lon, lat, zoom: Math.min(PLOT_ZOOM, widthZoom), key, box });
      return;
    }
    if ((step === "veredicto" || step === "transito") && result) jumpToWorstPeriod(result);
    if (step === "tramite" && result) jumpToProjectPeak(result);
    // Con una tarjeta de movilidad elegida el mapa ya está en la calle que nombra.
    if (step === "movilidad" && capa) return;
    const zone = result && (step === "veredicto" || step === "transito" || step === "tramite" || step === "calculo") ? studyZoneBox(data, result) : null;
    if (zone) {
      setFocus({ lon: (zone[0] + zone[2]) / 2, lat: (zone[1] + zone[3]) / 2, zoom: PLOT_ZOOM, key, box: zone });
      return;
    }
    if (plotView) setFocus({ ...plotView, key });
  };
  /** Pedido explícito, como «Ver en el mapa» o un paso: el mapa pasa a la sección y vuelve a seguir la hoja. */
  const showOnMap = (step: MapStep) => {
    setFollowing(true);
    hold(step);
    showStep(step);
  };
  /** La hoja salta a una sección desde su índice o sus pestañas: el mapa la sigue si no se soltó. */
  const reachStep = (step: MapStep) => {
    hold(step);
    if (following) showStep(step);
  };
  const followSheet = (follow: boolean) => {
    setFollowing(follow);
    if (follow) showStep(reading === "keep" ? lastShown.current : reading);
  };
  const detachMap = () => {
    if (sheetLinked && following) setFollowing(false);
  };
  const sheetMap: SheetMapLink = { show: showOnMap, reach: reachStep };

  /** Pasa la hoja a otra pila de páginas y el mapa al estado de la de arriba, si sigue la hoja. */
  const showStack = (next: PageId[]) => {
    setStack(next);
    const step = stackMapStep(next);
    if (following) {
      reachStep(step);
      return;
    }
    hold(step);
    // Las capas de movilidad solo se ven con la página del barrio abierta.
    if (step !== "movilidad" && capa) {
      setCapa(null);
      goHome();
    }
  };
  /** Abre una página sobre la de arriba; si ya estaba en la pila, vuelve a ella. */
  const pushPage = (page: PageId) => {
    const at = stack.indexOf(page);
    showStack(at >= 0 ? stack.slice(0, at + 1) : [...stack, page]);
  };
  /** Vuelve a la página de abajo; lo elegido en el mapa se suelta al cerrar su página. */
  const backPage = () => {
    if (stack.at(-1) === "seleccion") setSelection(null);
    showStack(stack.slice(0, -1));
  };
  /** Con la hoja ancha, el riel abre una categoría en lugar de la pila. */
  const railPage = (page: PageId) => {
    setSelection(null);
    showStack([page]);
  };
  /** Paso del encabezado de la hoja: lleva la hoja a su sección y el mapa a su estado. */
  const goToStage = (target: Stage) => {
    const behavior = reducedMotion ? "auto" : "smooth";
    if (split) {
      // En la evaluación el proyecto se ajusta en su pestaña; el terreno y el veredicto se leen arriba.
      if (target === "proyecto") setStack(["ajustar"]);
      if (target === "evaluar") setStack([]);
      setSelection(null);
      sheetBody.current?.scrollTo({ top: 0, behavior });
    } else {
      const anchor = document.getElementById(target === "terreno" ? "step-terrain" : "step-project");
      anchor?.closest("section")?.scrollIntoView({ block: "start", behavior });
    }
    showOnMap(STAGE_TO_MAP_STEP[target]);
  };
  const chooseEscenario = (next: Escenario) => {
    setEscenario(next);
    // Las capas de movilidad muestran el resultado con proyecto; sin proyecto no tienen qué mostrar.
    if (next === "base") setCapa(null);
  };
  const chooseCapa = (next: CapaMovilidad | null, tramo?: string) => {
    setCapa(next);
    if (!next) {
      goHome();
      return;
    }
    // Las capas de movilidad muestran el resultado con proyecto.
    if (escenario === "base") setEscenario("proyecto");
    const seg = tramo ? data?.segments.find((s) => s.id === tramo) : undefined;
    if (seg) {
      const mid = Math.floor(seg.center.u.length / 2);
      setFocus({ lon: uToLon(seg.center.u[mid]), lat: vToLat(seg.center.v[mid]), zoom: STREET_ZOOM, key: `capa:${tramo}:${Date.now()}` });
    }
  };
  const openFit = () => {
    setSelection(null);
    setFitOpen(true);
    setFitError(null);
    const show = (map: FitMap) => {
      const target = features.superficie_m2 ?? fitSize;
      setFitSize(nearestLevel(map.niveles, target));
      const n = map.celdas.length || 1;
      const lon = map.celdas.reduce((acc, c) => acc + c.lon, 0) / n;
      const lat = map.celdas.reduce((acc, c) => acc + c.lat, 0) / n;
      setFocus({ lon, lat, zoom: 14.6, key: `fit:${Date.now()}` });
    };
    if (fit?.tipo === tipo) {
      show(fit);
      return;
    }
    setFit(null);
    setFitLoading(true);
    fitMap(tipo)
      .then((map) => {
        setFit(map);
        show(map);
      })
      .catch((err: Error) => setFitError(err.message))
      .finally(() => setFitLoading(false));
  };
  const pickFitCell = (lon: number, lat: number) => {
    if (!fit) return;
    const cell = cellAt(fit, lon, lat);
    if (!cell) return;
    setFitHover(null);
    obras.reset();
    acceso.reset();
    const type = catalog?.tipos.find((t) => t.id === tipo);
    const area = Math.min(60_000, Math.max(3_000, fitSize / (type?.constructibilidad || 1)));
    const terrain = squareAround(cell.lon, cell.lat, area);
    setFitOpen(false);
    setPolygon(terrain);
    setClosed(true);
    setDrawing(false);
    setFeatures({ superficie_m2: fitSize, acceso: cell.acceso });
    setResult(null);
    setSweep(null);
    setSimError(null);
    setRequested(true);
    setEscenario("diferencia");
    setFocus({ lon: cell.lon, lat: cell.lat, zoom: 16.4, key: `fitcell:${Date.now()}` });
  };
  const closeFit = () => {
    setFitOpen(false);
    setFitHover(null);
    goHome();
  };
  const hoverFitCell = (lon: number, lat: number) => {
    const cell = fit ? cellAt(fit, lon, lat) : null;
    setFitHover((prev) => (prev === cell ? prev : cell));
  };
  const closeEvaluation = () => {
    setCapa(null);
    setWide(false);
    setStack([]);
    setSelection(null);
    setRequested(false);
    setResult(null);
    setPrevious(null);
    setSweep(null);
    setSimError(null);
    setLoading(false);
    setEscenario("proyecto");
    goHome();
  };
  const redraw = () => {
    closeEvaluation();
    startDraw();
  };
  const toggleSum = (id: string) => {
    setSummed((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
    if (!requested) simulate();
  };
  const openImiv = (id: string) => {
    setSelection({ kind: "imiv", id });
    const study = studies.find((s) => s.id === id);
    if (study) setFocus({ lon: study.lon, lat: study.lat, zoom: PLOT_ZOOM, key: `imiv:${id}:${Date.now()}` });
  };
  const switchArea = (id: string) => {
    const area = areas.find((a) => a.id === id);
    if (!area) return;
    if (id === areaId) {
      // Volver a la zona actual cancela la carga pendiente
      areaReq.current++;
      setPendingArea(null);
      return;
    }
    // El mapa anterior queda atenuado hasta que llega la zona nueva; solo cuenta la última pedida
    const req = ++areaReq.current;
    setPendingArea(id);
    loadTwin(area.path)
      .then((twin) => {
        if (req !== areaReq.current) return;
        setSelection(null);
        if (drawing) cancelDraw();
        setFitOpen(false);
        setFitHover(null);
        setCapa(null);
        setEscenario("proyecto");
        // El mapa nuevo no repite el último movimiento de la zona anterior; al volver a Conchalí abre en el terreno.
        setFocus(null);
        setStartView(id === HOME_AREA ? plotView : null);
        setAreaId(id);
        setData(twin);
        setPendingArea(null);
        setFocus(wholeArea(twin.meta.bbox, id));
      })
      .catch((err: Error) => {
        if (req !== areaReq.current) return;
        setPendingArea(null);
        setError(err.message);
      });
  };

  const selectRoute = (id: string | null) => {
    setSelection(id ? { kind: "route", id } : null);
    if (!id || !data) return;
    setLayers((l) => ({ ...l, routes: true }));
    const target = routeFocus(data, id, window.innerWidth - inset.left);
    if (target) setFocus(target);
  };
  const changeLayers = (next: LayerVisibility) => {
    setLayers(next);
    // Lo seleccionado se deja de ver al apagar su capa, así que su detalle también se cierra.
    const layer = selection && SELECTION_TO_LAYER[selection.kind];
    if (layer && !next[layer]) setSelection(null);
  };

  useEffect(() => {
    loadCatalog().then((loaded) => {
      setCatalog(loaded);
      setCatalogLoaded(true);
    });
    loadImivIndex().then(setStudies);
    const areasLoaded = loadAreas();
    areasLoaded.then(setAreas);
    const urlArea = URL_STATE.area
      ? areasLoaded.then((list) => list.find((a) => a.id === URL_STATE.area) ?? null)
      : Promise.resolve(null);
    urlArea
      .then((area) =>
        loadTwin(area?.path).then((twin) => {
          if (area) setAreaId(area.id);
          setData(twin);
          if (URL_STATE.time !== null) clock.setTime(URL_STATE.time);
          const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          if (!URL_STATE.paused && !reduced) clock.play();
        }),
      )
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    publishApp({
      loaded: Boolean(data) && !pendingArea,
      area: areaId,
      layers,
      selection: selection && { kind: selection.kind, id: selection.id },
      drawing,
      plot: polygon,
      access: marked ?? null,
      catalog: !catalogLoaded ? "loading" : catalog ? "ready" : "down",
      evaluation: split
        ? {
            loading,
            error: simError,
            escenario,
            tab: stack.at(-1) ?? "resumen",
            tipo: result?.tipo ?? null,
            carTripsPeak: result?.metricas.viajes_auto_punta ?? null,
            imivCategory: result?.metricas.categoria_imiv ?? null,
            meetsCriteria: result?.metricas.cumple ?? null,
          }
        : null,
    });
  });

  // Al leer otra sección el mapa pasa a su estado, si sigue la hoja; un cambio de contenido solo anota lo que ya se ve.
  useEffect(() => {
    if (!reading || reading === "keep") return;
    if (!scrolled) {
      lastShown.current = reading;
      return;
    }
    if (!following || reducedMotion || reading === lastShown.current) return;
    showStep(reading);
    // Solo cuando cambia la sección leída, no con cada render.
  }, [reading, scrolled]);

  // Lo elegido en el mapa se abre como una página más de la evaluación, y su página se cierra al soltarlo.
  useEffect(() => {
    if (!evaluating) return;
    setStack((s) => {
      const top = s.at(-1);
      if (selection && top !== "seleccion") return [...s, "seleccion"];
      if (!selection && top === "seleccion") return s.slice(0, -1);
      return s;
    });
  }, [selection, evaluating]);

  const onKeyRef = useRef<(event: KeyboardEvent) => void>(() => {});
  onKeyRef.current = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    // Escape cierra lo abierto sobre el mapa aunque el foco esté en un botón.
    if (event.key === "Escape") {
      if (acceso.tool) return acceso.choose(null);
      if (obras.tool) return obras.choose(null);
      if (drawing) cancelDraw();
      if (fitOpen) closeFit();
      if (selection) return setSelection(null);
      // Escape dentro de la hoja vuelve a la página anterior, salvo en un diálogo, que se cierra solo.
      if (evaluating && stack.length && target.closest(".sheet") && !target.closest("dialog")) backPage();
      return;
    }
    // Estos controles usan las flechas y el espacio para sí mismos.
    if (target.closest("input, select, textarea, [role=slider], [role=radio], [role=tab], [role=listbox], [role=option]")) return;
    if (event.code === "Space") {
      // Un botón con foco se activa con el espacio.
      if (target.closest("button")) return;
      event.preventDefault();
      clock.toggle();
    } else if (event.key === "ArrowRight") {
      clock.setTime(clock.get().t + 900);
    } else if (event.key === "ArrowLeft") {
      clock.setTime(clock.get().t - 900);
    }
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => onKeyRef.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error) {
    return (
      <main className="status">
        <h1>No se cargaron los datos</h1>
        <p>{error}</p>
        <p>
          Genera los datos con <code>npm run data</code> dentro de <code>apps/front</code> y recarga la página.
        </p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="status" aria-busy="true">
        <p>Cargando la red vial…</p>
      </main>
    );
  }

  const imivSection = (variant: ImivVariant) =>
    terrainReady && (
      <ImivSection
        groups={nearby}
        radius={imivRadius}
        onRadius={setImivRadius}
        summed={summed}
        onToggleSum={toggleSum}
        openId={openStudy?.id ?? null}
        onOpen={openImiv}
        bbox={data.meta.bbox}
        result={result}
        loading={loading}
        error={simError}
        variant={variant}
        onChangeSum={() => pushPage("ajustar")}
      />
    );

  const chooseWorkTool = (tool: WorkTool | null) => {
    // Las obras son parte del proyecto: se marcan sobre el mapa con proyecto.
    if (tool && escenario === "base") setEscenario("proyecto");
    if (tool) acceso.choose(null);
    obras.choose(tool);
  };
  const chooseAccessTool = (side: AccessSide | null) => {
    if (side && escenario === "base") setEscenario("proyecto");
    if (side) obras.choose(null);
    acceso.choose(side);
  };
  const pickAccess = (lon: number, lat: number) => {
    if (!acceso.pick(lon, lat)) return;
    // El acceso por calle y las obras del optimizador valían para otra entrada.
    setFeatures((f) => (f.acceso || f.obras ? { ...f, acceso: undefined, obras: undefined } : f));
  };

  const worksPanel = (embedded: boolean) => (
    <WorksPanel
      embedded={embedded}
      chip={!embedded}
      effects={effects}
      evaluated={Boolean(result)}
      ignored={worksIgnored}
      works={obras.works}
      tool={obras.tool}
      draftPoints={obras.draft.length}
      hint={obras.hint}
      onTool={chooseWorkTool}
      onRemove={obras.remove}
      access={{
        items: accessList,
        tool: acceso.tool,
        hint: acceso.hint,
        onTool: chooseAccessTool,
        onRemove: acceso.remove,
        ignored: accessIgnored,
      }}
    />
  );

  const inspector = (
    <Inspector
      key={selection ? `${selection.kind}:${selection.id}` : "none"}
      data={data}
      selection={selection}
      onClose={() => setSelection(null)}
      onSelectRoute={selectRoute}
      compareLabel="Sin proyecto"
    />
  );
  const dossierPanel = openStudy && (
    <ImivDossier
      key={openStudy.id}
      study={openStudy}
      versions={studies.filter((s) => s.grupo === openStudy.grupo)}
      detail={openDetail}
      loading={dossier.loading}
      failed={dossier.failed}
      distanceM={plotCentroid ? distanceM(plotCentroid[0], plotCentroid[1], openStudy.lon, openStudy.lat) : null}
      onOpenVersion={openImiv}
      onClose={() => setSelection(null)}
    />
  );
  const selectionDetail = (
    <>
      {inspector}
      {dossierPanel}
    </>
  );
  const type = catalog?.tipos.find((t) => t.id === tipo);
  const draftBuilt = features.superficie_m2 ?? (type ? Math.max(100, Math.round((areaM2 * type.constructibilidad) / 100) * 100) : 0);
  const draftProject = {
    tipo,
    terreno_m2: areaM2,
    caracteristicas: {
      superficie_m2: draftBuilt,
      estacionamientos: features.estacionamientos ?? (type ? Math.round((draftBuilt * type.estacionamientos_por_100m2) / 100) : 0),
    },
    metricas: null,
    criterios: null,
  };

  const homeArea = areas.find((a) => a.id === HOME_AREA);
  const nearbyCount = terrainReady ? nearbyCounts(nearby, summed, data.meta.bbox) : null;
  const sheetContent = !isHome ? (
    <ProjectsUnavailable homeName={homeArea?.name ?? "Conchalí"} onGoHome={() => switchArea(HOME_AREA)} />
  ) : split ? (
    catalog && (
      <EvaluationPane
        title={result ? projectLabel(result) : (catalog.tipos.find((t) => t.id === tipo)?.nombre ?? "Proyecto")}
        subtitle={
          result
            ? `Terreno de ${integer.format(result.terreno_m2)} m², ${accessSummary(gates) ?? `acceso por ${result.caracteristicas.acceso}`}`
            : `Terreno de ${integer.format(areaM2)} m²`
        }
        result={result}
        previous={previous}
        loading={loading}
        error={simError}
        stack={stack}
        onPush={pushPage}
        onBack={backPage}
        onRail={railPage}
        capa={capa}
        onCapa={chooseCapa}
        ocupacion={ocupacion}
        onOcupacion={setOcupacion}
        rules={result && evaluateRegulations(result, polygon, data)}
        selectionDetail={selectionDetail}
        fields={
          <ProjectFields
            catalog={catalog}
            areaM2={areaM2}
            promotor={promotor}
            onPromotor={choosePromotor}
            tipo={tipo}
            onTipo={chooseTipo}
            features={features}
            onFeatures={editFeatures}
            result={result}
          />
        }
        sweep={sweep}
        sweeping={sweeping}
        onSweep={runSweep}
        onPickCombination={pickCombination}
        optimizer={
          <Optimizer
            key={JSON.stringify([polygon, tipo, features.superficie_m2])}
            request={{ tipo, promotor, poligono: polygon, caracteristicas: features }}
            onApply={(c) => {
              acceso.reset();
              setOpcion(c);
              setFeatures((f) => ({ ...f, acceso: c.acceso, estacionamientos: c.estacionamientos, obras: c.obras }));
            }}
          />
        }
        opcion={opcion && features.obras === opcion.obras ? opcion : null}
        onRedraw={redraw}
        onClose={closeEvaluation}
        imiv={terrainReady ? (variant: ImivVariant) => imivSection(variant) : null}
        nearby={nearbyCount}
        imivParts={nearbyCount && nearbySummary(nearbyCount, imivRadius)}
        worksCount={obras.works.signals.length + obras.works.streets.length}
        wide={sheetWide}
        onWide={() => setWide(!wide)}
      />
    )
  ) : fitOpen && !drawing ? (
    <FitPanel
      tipoNombre={catalog?.tipos.find((t) => t.id === tipo)?.nombre ?? "proyecto"}
      fit={fit?.tipo === tipo ? fit : null}
      loading={fitLoading}
      error={fitError}
      size={fitSize}
      onSize={setFitSize}
      hover={fitHover}
      onClose={closeFit}
    />
  ) : (
    <ProjectPanel
      catalog={catalog}
      areaM2={areaM2}
      closed={closed}
      drawing={drawing}
      points={polygon.length}
      onStartDraw={startDraw}
      onExample={loadExample}
      onFit={openFit}
      promotor={promotor}
      onPromotor={choosePromotor}
      tipo={tipo}
      onTipo={chooseTipo}
      features={features}
      onFeatures={editFeatures}
      result={result}
      rules={closed ? evaluateRegulations(draftProject, polygon, data) : undefined}
      works={worksPanel(true)}
      base={imivSection("pre")}
      onOpenFields={() => setDetentChoice({ stage, detent: "full" })}
    />
  );
  const sheetFooter =
    isHome && !split && !fitOpen && catalog ? (
      <SimulateBar closed={closed} drawing={drawing} loading={loading} error={simError} onSimulate={simulate} />
    ) : evaluating && result && !stack.length ? (
      <EvaluationFooter result={result} opcion={opcion && features.obras === opcion.obras ? opcion : null} onAdjust={() => pushPage("ajustar")} />
    ) : null;
  const showScenario = split && Boolean(result);
  const shownLayer: MapLayerShown = fitOpen
    ? { kind: "fit" }
    : split && capa
      ? { kind: "capa", capa }
      : diff
        ? { kind: "diff" }
        : { kind: "speed" };
  const legends = [
    !(split && capa) && !diff && layers.speed ? <SpeedLegend key="speed" /> : null,
    split && capa ? <MobilityLegend key="capa" capa={capa} /> : diff && <Legend key="diff" diffLabel="el proyecto" />,
    split && result && escenario !== "base" && layers.vehicles && <ProjectCarsLegend key="cars" />,
    layers.measured && data.quality && <QualityLegend key="quality" quality={data.quality} />,
    layers.metro && data.metro && data.metro.lines.length > 0 && <MetroLegend key="metro" lines={data.metro.lines} />,
    layers.routes && data.buses.length > 0 && (
      <RoutesLegend
        key="routes"
        buses={data.buses}
        inView={routesInView}
        selected={selection?.kind === "route" ? selection.id : null}
        onSelect={selectRoute}
      />
    ),
  ].filter(Boolean);
  const mapCaption = (
    <MapCaption
      escenario={showScenario ? escenario : null}
      layer={shownLayer}
      periodos={showScenario && result ? result.periodos : {}}
      following={sheetLinked && !reducedMotion ? following : null}
      onFollow={followSheet}
      overlay={layerStep && (STEP_TO_LAYERS[layerStep] ?? []).some((k) => layers[k]) ? (STEP_TO_LAYER_LABEL[layerStep] ?? null) : null}
    />
  );
  const scenarioSwitch = showScenario && <ScenarioSwitch escenario={escenario} onEscenario={chooseEscenario} />;
  // Interruptor para que el mapa siga la hoja; vive en la barra de tiempo, junto al botón de reproducir.
  const followToggle =
    sheetLinked && !reducedMotion ? (
      <button
        type="button"
        className="follow-toggle"
        aria-pressed={following}
        title={following ? "El mapa cambia con la sección de la hoja que lees" : "El mapa quedó donde lo dejaste"}
        onClick={() => followSheet(!following)}
      >
        <span className="map-follow-dot" aria-hidden="true" />
        Seguir el panel
      </button>
    ) : undefined;
  // Menú «⋯» de la hoja: solo cuando la evaluación está abierta.
  const sheetMenu = split
    ? [
        { label: "Otro terreno", onClick: redraw },
        { label: sheetWide ? "Reducir la hoja" : "Ampliar la hoja", onClick: () => setWide(!wide), pressed: sheetWide },
        { label: "Cerrar", onClick: closeEvaluation },
      ]
    : undefined;
  const stepTargets = stage && !drawing ? LINKED_STAGES.filter((s) => STAGES.indexOf(s) <= STAGES.indexOf(stage)) : [];
  const appStyle = { "--sheet-now": `${tokenNumber(DETENT_TO_TOKEN[detent])}%` } as React.CSSProperties;

  return (
    <main
      className={["app", split ? "split" : "", sheetWide ? "wide" : "", selection && !evaluating ? "has-detail" : ""].filter(Boolean).join(" ")}
      data-detent={detent}
      style={appStyle}
      onPointerDown={(event) => {
        dragFrom.current = (event.target as HTMLElement).closest(".map-surface") ? [event.clientX, event.clientY] : null;
      }}
      onPointerMove={(event) => {
        const from = dragFrom.current;
        if (!from || !event.buttons) return;
        if (Math.hypot(event.clientX - from[0], event.clientY - from[1]) < DRAG_DETACH_PX) return;
        dragFrom.current = null;
        detachMap();
      }}
      onWheel={(event) => {
        if ((event.target as HTMLElement).closest(".map-surface")) detachMap();
      }}
      onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest(".map-controls")) detachMap();
      }}
    >
      <header className="command-bar panel" data-covers="top">
        <h1 className="logo">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect x="36" y="18" width="20" height="20" rx="5" fill="var(--marca)" />
            <path d="M8 12h13a8 8 0 0 1 8 8v18a8 8 0 0 0 8 8h19" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="logo-word">inercia</span>
        </h1>
        <div className="command-area">
          {areas.length > 1 ? (
            <AreaPicker areas={areas} selected={areaId} pending={pendingArea} onSelect={switchArea} projectArea={HOME_AREA} boundaryLabel={!isHome ? data.meta.boundary_label : undefined} />
          ) : (
            <p className="area-name">{data.meta.area}</p>
          )}
        </div>
        {drawing ? (
          <DrawBar points={polygon.length} onClose={closeDraw} onCancel={cancelDraw} />
        ) : (
          <LayersPanel
            layers={layers}
            onChange={changeLayers}
            onReset={() => changeLayers(DEFAULT_LAYERS)}
            hasMeasured={data.measured.length > 0}
            metroLines={data.metro?.lines}
            hasSignals={data.signals.length > 0}
            hasImiv={studies.length > 0}
            hasSensitive={data.sensitive.length > 0}
            hasZones={Boolean(data.zoning)}
          />
        )}
      </header>
      <div className="overlay overlay-left" data-covers={phone ? "bottom" : "left"}>
        <SheetMapContext.Provider value={sheetMap}>
          <Sheet
            stage={stage}
            detent={detent}
            onDetent={(next) => setDetentChoice({ stage, detent: next })}
            footer={sheetFooter}
            bodyRef={sheetBody}
            stepTargets={stepTargets}
            onStep={goToStage}
            menu={sheetMenu}
          >
            {sheetContent}
          </Sheet>
        </SheetMapContext.Provider>
      </div>
      <div className="overlay overlay-top" data-covers="top">
        {phone && mapCaption}
        {split && closed && !drawing && !fitOpen && worksPanel(false)}
      </div>
      <div className="overlay overlay-right">
        {selection && !evaluating && (
          <button type="button" className="detail-back" onClick={() => setSelection(null)}>
            Volver
          </button>
        )}
        {!evaluating && selectionDetail}
      </div>
      <MapCanvas
        key={areaId}
        data={data}
        layers={layers}
        selection={selection}
        onSelect={setSelection}
        mode={split && capa ? capa : diff ? "diff" : "speed"}
        marks={marks}
        imiv={imivMarks}
        version={version}
        onRoutesInView={setRoutesInView}
        drawing={drawing}
        onDrawPoint={addPoint}
        onDrawClose={closeDraw}
        onPickPoint={acceso.tool ? pickAccess : obras.tool ? obras.pick : fitOpen && fit ? pickFitCell : undefined}
        onHoverPoint={acceso.tool || obras.tool ? NO_HOVER : fitOpen && fit ? hoverFitCell : undefined}
        focus={focus}
        home={home}
        fitHome={!isHome}
        inset={inset}
        initialView={startView}
      />
      <div className="overlay overlay-bottom">
        <LegendStack legends={legends} defaultOpen={false} />
      </div>
      <div className="time-dock panel" data-covers="bottom">
        <Timeline
          profile={data.meta.profile.ratio}
          traffic={data.meta.profile.flow}
          meanSpeed={data.meta.profile.speed}
          binS={data.meta.bin_s}
          scenario={!phone && scenarioSwitch}
          periods={result?.periodos}
          followToggle={followToggle}
        />
      </div>
    </main>
  );
}
