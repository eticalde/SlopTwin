import { useEffect, useMemo, useRef, useState } from "react";
import {
  easeCubicInOut,
  easeCubicOut,
  select,
  zoom as d3zoom,
  zoomIdentity,
  zoomTransform,
  type D3ZoomEvent,
  type ZoomBehavior,
  type ZoomTransform,
} from "d3";
import type { TwinData } from "../data";
import type { MapMarks } from "../scenarios";
import { distanceToLine, latToV, lonToU, scaleFromZoom, uToLon, vToLat, zoomFromScale } from "../geo";
import { publishView } from "../agentHooks";
import { clock } from "../sim/clock";
import { invalidateSim, simOf } from "../sim/micro";
import { CLASS_RANK } from "../scale";
import {
  drawBase,
  drawDriveways,
  drawParkingLevel,
  drawLabels,
  drawnCounts,
  drawStreets,
  drawLostTimeLabels,
  drawsModelCars,
  drawVehicles,
  type LayerVisibility,
  type StreetMode,
  vehiclesVisible,
  type View,
  zoomOf,
  routesInView,
  setRouteViewInset,
} from "./render";
import { clipToSim, drawContext, drawContextLabels } from "./context";
import { drawTrains } from "./trains";
import { type ImivMarks, pickImiv } from "./imiv";

export type Selection =
  | { kind: "segment"; id: string }
  | { kind: "stop"; id: string }
  | { kind: "measured"; id: string }
  | { kind: "route"; id: string }
  | { kind: "imiv"; id: string }
  | null;

/** Destino al que se mueve el mapa; cada `key` nueva dispara el movimiento. */
export interface MapFocus {
  lon: number;
  lat: number;
  zoom: number;
  key: string;
  /** Si viene, la cámara encuadra este rectángulo [oeste, sur, este, norte] en el espacio que dejan libre los paneles. */
  box?: [number, number, number, number];
}

// Aire alrededor del encuadre, y espacio arriba para el rótulo del marco de la zona.
const FIT_GAP_PX = 32;
const FIT_LABEL_PX = 40;

/** Franja del mapa tapada por la hoja: a la izquierda en escritorio, abajo en el teléfono. */
export interface MapInset {
  left: number;
  bottom: number;
  /** Franja de arriba tapada por la barra de la zona y el rótulo del mapa. */
  top?: number;
}

const NO_INSET: MapInset = { left: 0, bottom: 0 };

/** Cámara que deja un punto al centro de la parte del mapa que no tapa la hoja. */
function centeredOn(view: { w: number; h: number }, inset: MapInset, k: number, lon: number, lat: number) {
  const cx = inset.left + (view.w - inset.left) / 2;
  const top = inset.top ?? 0;
  const cy = top + (view.h - top - inset.bottom) / 2;
  return zoomIdentity.translate(cx - k * lonToU(lon), cy - k * latToV(lat)).scale(k);
}

/** Parte del mapa que no tapan los paneles: cada uno declara con `data-covers` el borde que ocupa. */
function freeRect(container: HTMLElement) {
  const box = container.getBoundingClientRect();
  const rectsOf = (edge: string) =>
    Array.from(document.querySelectorAll(`[data-covers="${edge}"]`), (el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  const left = Math.max(0, ...rectsOf("left").map((r) => r.right - box.left));
  const top = Math.max(0, ...rectsOf("top").map((r) => r.bottom - box.top));
  const bottom = Math.min(box.height, ...rectsOf("bottom").map((r) => r.top - box.top));
  const right = Math.min(box.width, ...rectsOf("right").map((r) => r.left - box.left));
  return { x0: left + FIT_GAP_PX, y0: top + FIT_LABEL_PX, x1: right - FIT_GAP_PX, y1: bottom - FIT_GAP_PX };
}

/** Cámara que encuadra `box` en la parte libre del mapa; null si no queda espacio. */
function fitBox(container: HTMLElement, [w, s, e, n]: [number, number, number, number]) {
  const free = freeRect(container);
  const fw = free.x1 - free.x0;
  const fh = free.y1 - free.y0;
  if (fw < 80 || fh < 80) return null;
  const k = Math.min(fw / (lonToU(e) - lonToU(w)), fh / (latToV(s) - latToV(n)));
  const cu = (lonToU(w) + lonToU(e)) / 2;
  const cv = (latToV(s) + latToV(n)) / 2;
  return zoomIdentity.translate((free.x0 + free.x1) / 2 - k * cu, (free.y0 + free.y1) / 2 - k * cv).scale(k);
}

interface Props {
  data: TwinData;
  layers: LayerVisibility;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  mode?: StreetMode;
  marks?: MapMarks;
  imiv?: ImivMarks | null;
  version?: number;
  focus?: MapFocus | null;
  /** Vista a la que lleva «Volver al inicio»; sin ella, el centro de la zona. */
  home?: { lon: number; lat: number; zoom: number } | null;
  /** «Centrar» encuadra la zona entera en vez de ir al centro de cerca. */
  fitHome?: boolean;
  drawing?: boolean;
  onDrawPoint?: (lon: number, lat: number) => void;
  onDrawClose?: () => void;
  /** Si está, un clic en el mapa entrega el punto en vez de seleccionar calles o paraderos. */
  onPickPoint?: (lon: number, lat: number) => void;
  onHoverPoint?: (lon: number, lat: number) => void;
  /** Lo que tapa la hoja; el centrado usa solo la parte visible. */
  inset?: MapInset;
  /** Called when the set of bus routes crossing the visible map changes. */
  onRoutesInView?: (routes: string[]) => void;
  /** Vista con la que abre el mapa; lo que falte sale del centro de la zona y del zoom inicial. */
  initialView?: { lon: number | null; lat: number | null; zoom: number | null } | null;
}

const CLOSE_PX = 12;

const INITIAL_ZOOM = 16.4;
const MIN_ZOOM = 13;
const MAX_ZOOM = 21;
// Margen en grados alrededor del área; el contexto llega a ~0.08°.
const EXTENT_PAD = 0.1;

// Inercia al soltar un arrastre.
const INERTIA_MIN_SPEED = 0.3; // px/ms mínimos al soltar
const INERTIA_WINDOW_MS = 80; // ventana para medir la velocidad
const INERTIA_MAX_IDLE_MS = 50; // pausa máxima antes de soltar
const INERTIA_TAU_MS = 110; // fricción: v(t) = v0·e^(-t/τ)
const INERTIA_STOP_SPEED = 0.03; // px/ms bajo los que se detiene
const INERTIA_MAX_DIST = 0.25; // recorrido máximo, fracción del viewport
const CLICK_PX = 4; // movimiento que aún cuenta como clic
// Suavizado del zoom con rueda de mouse.
const WHEEL_TAU_MS = 60;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const dur = (ms: number) => (reducedMotion.matches ? 0 : ms);

type CanvasName = "base" | "streets" | "vehicles" | "labels";
const CANVASES: CanvasName[] = ["base", "streets", "vehicles", "labels"];
type StaticName = "base" | "streets" | "labels";
const STATIC: StaticName[] = ["base", "streets", "labels"];
// Espera tras el último evento de zoom antes del redibujo nítido.
const SETTLE_MS = 60;
// Si las capas estáticas se dibujan en menos que esto, se redibujan en cada cuadro del gesto.
const LIVE_REDRAW_MS = 12;
// Margen dibujado fuera de pantalla en las capas estáticas, en px CSS: al mover el mapa ya hay
// contenido listo en los bordes mientras llega el redibujo.
const OVERSCAN = 256;
setRouteViewInset(OVERSCAN);
const dprOf = () => Math.min(window.devicePixelRatio || 1, 2);

function pick(data: TwinData, view: View, x: number, y: number, layers: LayerVisibility, imiv: ImivMarks | null): Selection {
  const z = zoomOf(view);
  if (layers.imiv && imiv) {
    const id = pickImiv(imiv, view, x, y);
    if (id) return { kind: "imiv", id };
  }
  if (layers.measured) {
    let bestPoint: string | null = null;
    let bestD = 10;
    for (const p of data.measured) {
      const d = Math.hypot(view.tx + view.k * p.u - x, view.ty + view.k * p.v - y);
      if (d < bestD) {
        bestD = d;
        bestPoint = p.id;
      }
    }
    if (bestPoint) return { kind: "measured", id: bestPoint };
  }
  if (z >= 15) {
    let bestStop: string | null = null;
    let bestD = 12;
    for (const stop of data.stops) {
      if (stop.kind === "bus" && z < 16) continue;
      const d = Math.hypot(view.tx + view.k * stop.u - x, view.ty + view.k * stop.v - y);
      if (d < bestD) {
        bestD = d;
        bestStop = stop.id;
      }
    }
    if (bestStop) return { kind: "stop", id: bestStop };
  }
  const high = z >= 15;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const seg of data.segments) {
    const rank = CLASS_RANK[seg.cls] ?? 1;
    if (rank === 1 && z < 14) continue;
    const line = high ? seg.band : seg.center;
    const b = line.bbox;
    const tol = high ? Math.max(8, (seg.bandWidth * view.k) / view.mpu / 2) : 7;
    if (
      x < view.tx + view.k * b[0] - tol ||
      x > view.tx + view.k * b[2] + tol ||
      y < view.ty + view.k * b[1] - tol ||
      y > view.ty + view.k * b[3] + tol
    )
      continue;
    const d = distanceToLine(line, x, y, view.tx, view.ty, view.k);
    if (d > tol) continue;
    const score = d - rank * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = seg.id;
    }
  }
  return best ? { kind: "segment", id: best } : null;
}

export function MapCanvas({
  data,
  layers,
  selection,
  onSelect,
  mode = "speed",
  marks,
  imiv = null,
  version = 0,
  onRoutesInView,
  focus = null,
  home = null,
  fitHome = false,
  drawing = false,
  onDrawPoint,
  onDrawClose,
  onPickPoint,
  onHoverPoint,
  inset = NO_INSET,
  initialView = null,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<Record<CanvasName, HTMLCanvasElement | null>>({
    base: null,
    streets: null,
    vehicles: null,
    labels: null,
  });
  const routesKeyRef = useRef("");
  const viewRef = useRef<View>({ tx: 0, ty: 0, k: scaleFromZoom(INITIAL_ZOOM), w: 0, h: 0, mpu: data.mpu });
  const dirty = useRef(new Set<CanvasName>(CANVASES));
  const frame = useRef(0);
  const binRef = useRef(-1);
  const hourRef = useRef(-1);
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const propsRef = useRef({ layers, selection, mode, marks, imiv, drawing, onRoutesInView });
  propsRef.current = { layers, selection, mode, marks, imiv, drawing, onRoutesInView };
  const hoverRef = useRef<readonly [number, number] | null>(null);
  const [zoomLevel, setZoomLevel] = useState(INITIAL_ZOOM);

  const scheduleRef = useRef<(names: CanvasName[]) => void>(() => {});
  // Detiene la inercia y el zoom de rueda en curso.
  const stopMotionRef = useRef(() => {});
  const targetZoom = useRef(INITIAL_ZOOM);
  const zoomUntil = useRef(0);
  const pickFrame = useRef(0);
  const lastPtr = useRef<[number, number]>([0, 0]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const binS = data.meta.bin_s;

    const contexts = () => {
      const out = {} as Record<CanvasName, CanvasRenderingContext2D>;
      for (const name of CANVASES) {
        const ctx = canvasRefs.current[name]?.getContext("2d");
        if (ctx) out[name] = ctx;
      }
      return out;
    };

    // Vista con la que se dibujó cada capa estática; durante un gesto se mueven con CSS.
    const drawn: Record<StaticName, { tx: number; ty: number; k: number }> = {
      base: { tx: 0, ty: 0, k: 1 },
      streets: { tx: 0, ty: 0, k: 1 },
      labels: { tx: 0, ty: 0, k: 1 },
    };
    let gesturing = false;
    let framesDrawn = 0;
    let settleTimer = 0;
    // Promedio móvil del costo de redibujar las capas estáticas, en ms.
    let staticCost = 0;

    const staticView = (view: View): View => ({
      ...view,
      tx: view.tx + OVERSCAN,
      ty: view.ty + OVERSCAN,
      w: view.w + 2 * OVERSCAN,
      h: view.h + 2 * OVERSCAN,
      screen: { x0: OVERSCAN, y0: OVERSCAN, x1: OVERSCAN + view.w, y1: OVERSCAN + view.h },
    });

    // Margen que le queda al bitmap movido antes de dejar ver un borde vacío, en px.
    const slack = (s: number, ox: number, oy: number, view: View) =>
      Math.min(
        s * OVERSCAN - ox,
        ox + s * (view.w + OVERSCAN) - view.w,
        s * OVERSCAN - oy,
        oy + s * (view.h + OVERSCAN) - view.h,
      );

    const offsetOf = (name: StaticName, view: View) => {
      const d = drawn[name];
      const s = view.k / d.k;
      return { s, ox: view.tx - d.tx * s, oy: view.ty - d.ty * s };
    };

    const markDrawn = (name: StaticName, view: View) => {
      drawn[name] = { tx: view.tx, ty: view.ty, k: view.k };
      const el = canvasRefs.current[name];
      if (el) el.style.transform = "";
    };

    const render = () => {
      frame.current = 0;
      const view = viewRef.current;
      const ctx = contexts();
      // Al desmontar, React suelta los canvas antes de limpiar el efecto y el reloj aún puede pedir un cuadro.
      if (CANVASES.some((name) => !ctx[name])) return;
      const { layers: lv, selection: sel, mode: streetMode, marks: mapMarks, imiv: imivMarks, drawing: isDrawing } = propsRef.current;
      // Si redibujar es barato, se hace en cada cuadro y nunca asoman bordes vacíos; si no, el
      // bitmap se mueve con CSS hasta que queda muy escalado o desplazado.
      const live = staticCost < LIVE_REDRAW_MS;
      for (const name of STATIC) {
        if (dirty.current.has(name)) continue;
        const { s, ox, oy } = offsetOf(name, view);
        const moved = s !== 1 || ox !== 0 || oy !== 0;
        // Se redibuja antes de gastar todo el margen, para que el borde nunca quede vacío.
        if ((live && moved) || s < 0.5 || s > 2 || slack(s, ox, oy, view) < OVERSCAN / 2) dirty.current.add(name);
      }
      const fullStatic = STATIC.every((name) => dirty.current.has(name));
      const t0 = performance.now();
      const dpr = dprOf();
      for (const name of dirty.current) ctx[name].setTransform(dpr, 0, 0, dpr, 0, 0);
      const sv = staticView(view);
      const t = clock.get().t;
      // Bin fraccional; con movimiento reducido el color salta al centro de cada bin.
      const tb = reducedMotion.matches ? Math.floor(t / binS) + 0.5 : t / binS;
      if (dirty.current.has("base")) {
        drawBase(ctx.base, sv, data, lv);
        drawContext(ctx.base, sv, data);
        markDrawn("base", view);
      }
      if (dirty.current.has("streets")) {
        ctx.streets.clearRect(0, 0, sv.w, sv.h);
        if (lv.speed) {
          clipToSim(ctx.streets, sv, data);
          drawStreets(ctx.streets, sv, data, tb, sel?.kind === "segment" ? sel.id : null, streetMode, lv.onlyMeasured);
          ctx.streets.restore();
        }
        drawDriveways(ctx.streets, sv, data, mapMarks);
        markDrawn("streets", view);
      }
      // La simulación avanza hasta la hora del reloj justo antes de dibujar los autos.
      let simBusy = false;
      if (dirty.current.has("vehicles")) {
        // Con autos en pantalla, los trenes usan la hora de la simulación de autos, que a velocidades
        // altas va atrasada respecto del reloj; así no corren más rápido que los autos.
        let trainT = t;
        // Con los autos del modelo, el motor de agentes solo avanza si lleva buses o autos del proyecto por dentro de su terreno.
        const engineCars = lv.vehicles && !drawsModelCars(data, lv);
        if (vehiclesVisible(view) && (engineCars || lv.buses || (lv.vehicles && simOf(data).hasPlot))) {
          const now = clock.get();
          const sim = simOf(data);
          sim.show(engineCars, lv.buses, lv.vehicles);
          simBusy = sim.advance(now.t, now.rate, now.playing);
          if (sim.ready && (engineCars || lv.buses)) trainT = sim.t;
        }
        drawVehicles(ctx.vehicles, view, data, t, lv);
        drawParkingLevel(ctx.vehicles, view, data, t, lv);
        drawnCounts.trains = 0;
        if (lv.metro && data.metro) drawTrains(ctx.vehicles, view, data.metro, trainT);
      }
      if (dirty.current.has("labels")) {
        drawLabels(
          ctx.labels,
          sv,
          data,
          lv,
          sel?.kind === "stop" ? sel.id : null,
          mapMarks,
          sel?.kind === "measured" ? sel.id : null,
          sel?.kind === "route" ? sel.id : null,
          imivMarks,
          sel?.kind === "imiv" ? sel.id : null,
        );
        drawContextLabels(ctx.labels, sv, data);
        const routesKey = routesInView.join("|");
        if (routesKey !== routesKeyRef.current) {
          routesKeyRef.current = routesKey;
          propsRef.current.onRoutesInView?.(routesInView);
        }
        if (streetMode === "demora") drawLostTimeLabels(ctx.labels, sv, data);
        const last = mapMarks?.terreno.at(-1);
        const hover = hoverRef.current;
        if (isDrawing && last && hover) {
          ctx.labels.beginPath();
          ctx.labels.moveTo(sv.tx + sv.k * last.u, sv.ty + sv.k * last.v);
          ctx.labels.lineTo(hover[0] + OVERSCAN, hover[1] + OVERSCAN);
          ctx.labels.strokeStyle = "rgba(21, 24, 51, 0.6)";
          ctx.labels.lineWidth = 2;
          ctx.labels.setLineDash([4, 4]);
          ctx.labels.stroke();
          ctx.labels.setLineDash([]);
        }
        markDrawn("labels", view);
      }
      if (fullStatic) staticCost = staticCost * 0.7 + (performance.now() - t0) * 0.3;
      if (!lv.speed) drawnCounts.streets = 0;
      const rect = container.getBoundingClientRect();
      publishView({
        zoom: zoomFromScale(view.k),
        lon: uToLon((view.w / 2 - view.tx) / view.k),
        lat: vToLat((view.h / 2 - view.ty) / view.k),
        left: rect.left,
        top: rect.top,
        project: (lon, lat) => ({ x: view.tx + view.k * lonToU(lon), y: view.ty + view.k * latToV(lat) }),
        frames: ++framesDrawn,
      });
      // Las capas no redibujadas se mueven en la GPU, en el mismo frame que los vehículos.
      for (const name of STATIC) {
        if (dirty.current.has(name)) continue;
        const el = canvasRefs.current[name];
        if (!el) continue;
        const { s, ox, oy } = offsetOf(name, view);
        el.style.transform = s === 1 && ox === 0 && oy === 0 ? "" : `translate3d(${ox}px, ${oy}px, 0) scale(${s})`;
      }
      dirty.current.clear();
      setZoomLevel(Math.round(zoomFromScale(view.k) * 20) / 20);
      // Mientras la simulación se pone al día sigue pidiendo cuadros, aunque el reloj esté en pausa.
      if (simBusy) schedule(["vehicles"]);
    };

    const schedule = (names: CanvasName[]) => {
      for (const name of names) dirty.current.add(name);
      if (!frame.current) frame.current = requestAnimationFrame(render);
    };
    scheduleRef.current = schedule;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = dprOf();
      const view = viewRef.current;
      view.w = rect.width;
      view.h = rect.height;
      for (const name of CANVASES) {
        const canvas = canvasRefs.current[name];
        if (!canvas) continue;
        const pad = name === "vehicles" ? 0 : OVERSCAN;
        const cw = rect.width + 2 * pad;
        const ch = rect.height + 2 * pad;
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
        canvas.style.width = `${cw}px`;
        canvas.style.height = `${ch}px`;
        canvas.style.left = `${-pad}px`;
        canvas.style.top = `${-pad}px`;
        // El origen de la transformación queda en la esquina de la pantalla, no del canvas.
        canvas.style.transformOrigin = `${pad}px ${pad}px`;
      }
      schedule(CANVASES);
    };

    const [w, s, e, n] = data.meta.bbox;
    const pad = EXTENT_PAD;
    let samples: { x: number; y: number; k: number; t: number }[] = [];
    let dragFrom: [number, number] = [0, 0];
    let glide = 0;
    let targetK = 0;
    let anchor: [number, number] = [0, 0];
    let wheelRaf = 0;
    let wheelPrev = 0;
    const stopMotion = () => {
      cancelAnimationFrame(glide);
      cancelAnimationFrame(wheelRaf);
      glide = 0;
      wheelRaf = 0;
    };
    stopMotionRef.current = stopMotion;

    const startGlide = (vx: number, vy: number, from: number) => {
      let prev = from;
      const step = (t: number) => {
        const dt = Math.min(t - prev, 32);
        if (dt <= 0) {
          glide = requestAnimationFrame(step);
          return;
        }
        prev = t;
        const decay = Math.exp(-dt / INERTIA_TAU_MS);
        const travel = INERTIA_TAU_MS * (1 - decay);
        const dx = vx * travel;
        const dy = vy * travel;
        vx *= decay;
        vy *= decay;
        // translateBy pasa por constrain, así el borde frena sin saltos.
        const before = zoomTransform(container);
        behavior.translateBy(selection, dx / before.k, dy / before.k);
        const after = zoomTransform(container);
        if (Math.abs(after.x - before.x) < Math.abs(dx) / 2) vx = 0;
        if (Math.abs(after.y - before.y) < Math.abs(dy) / 2) vy = 0;
        glide = Math.hypot(vx, vy) < INERTIA_STOP_SPEED ? 0 : requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    };

    const behavior = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([scaleFromZoom(MIN_ZOOM), scaleFromZoom(MAX_ZOOM)])
      .translateExtent([
        [lonToU(w - pad), latToV(n + pad)],
        [lonToU(e + pad), latToV(s - pad)],
      ])
      .clickDistance(CLICK_PX)
      .duration(dur(250))
      .filter(
        (e: Event & { ctrlKey?: boolean; button?: number }) =>
          !e.ctrlKey && !e.button && e.type !== "wheel" && !(e.type === "dblclick" && propsRef.current.drawing),
      )
      .on("start.render", () => {
        gesturing = true;
        clearTimeout(settleTimer);
      })
      .on("zoom", (event: { transform: ZoomTransform }) => {
        const view = viewRef.current;
        view.tx = event.transform.x;
        view.ty = event.transform.y;
        view.k = event.transform.k;
        schedule(gesturing ? ["vehicles"] : CANVASES);
      })
      .on("end.render", () => {
        clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => {
          gesturing = false;
          const view = viewRef.current;
          const stale = STATIC.filter((name) => {
            const d = drawn[name];
            return d.k !== view.k || d.tx !== view.tx || d.ty !== view.ty;
          });
          if (stale.length) schedule(stale);
        }, SETTLE_MS);
      })
      .on("start.inertia", (e: D3ZoomEvent<HTMLDivElement, unknown>) => {
        // Solo los gestos del usuario; translateBy emite starts sin sourceEvent.
        if (!e.sourceEvent) return;
        stopMotion();
        zoomUntil.current = 0;
        samples = [];
        dragFrom = [e.transform.x, e.transform.y];
        // d3 corta el mousemove durante el arrastre: se quita el cursor en línea para que mande el grabbing.
        if (e.sourceEvent.type === "mousedown" && !propsRef.current.drawing) {
          cancelAnimationFrame(pickFrame.current);
          pickFrame.current = 0;
          container.style.cursor = "";
        }
      })
      .on("zoom.inertia", (e: D3ZoomEvent<HTMLDivElement, unknown>) => {
        const type = e.sourceEvent?.type;
        if (type !== "mousemove" && type !== "touchmove") return;
        const t = performance.now();
        const p = e.transform;
        if (samples.length && samples[samples.length - 1].k !== p.k) samples = [];
        samples.push({ x: p.x, y: p.y, k: p.k, t });
        while (samples[0].t < t - 2 * INERTIA_WINDOW_MS) samples.shift();
      })
      .on("end.inertia", (e: D3ZoomEvent<HTMLDivElement, unknown>) => {
        const type = e.sourceEvent?.type;
        const pts = samples;
        samples = [];
        if (reducedMotion.matches || (type !== "mouseup" && type !== "touchend")) return;
        const now = performance.now();
        const last = pts.at(-1);
        const first = pts.find((p) => p.t >= now - INERTIA_WINDOW_MS);
        if (!last || !first || first === last || now - last.t > INERTIA_MAX_IDLE_MS) return;
        // Un clic con temblor no desliza el mapa.
        if (Math.hypot(last.x - dragFrom[0], last.y - dragFrom[1]) <= CLICK_PX) return;
        const span = now - first.t;
        let vx = (last.x - first.x) / span;
        let vy = (last.y - first.y) / span;
        const speed = Math.hypot(vx, vy);
        if (speed < INERTIA_MIN_SPEED) return;
        const view = viewRef.current;
        const maxSpeed = (INERTIA_MAX_DIST * Math.min(view.w, view.h)) / INERTIA_TAU_MS;
        if (speed > maxSpeed) {
          vx *= maxSpeed / speed;
          vy *= maxSpeed / speed;
        }
        startGlide(vx, vy, now);
      });
    zoomRef.current = behavior;

    resize();
    const selection = select(container);
    selection.call(behavior);

    const wheelStep = (t: number) => {
      const dt = Math.max(0, Math.min(t - wheelPrev, 50));
      wheelPrev = t;
      const k = zoomTransform(container).k;
      const gap = Math.log2(targetK / k);
      const next = Math.abs(gap) < 0.003 ? targetK : k * 2 ** (gap * (1 - Math.exp(-dt / WHEEL_TAU_MS)));
      behavior.scaleTo(selection, next, anchor);
      wheelRaf = next === targetK ? 0 : requestAnimationFrame(wheelStep);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(glide);
      glide = 0;
      zoomUntil.current = 0;
      const rect = container.getBoundingClientRect();
      anchor = [e.clientX - rect.left, e.clientY - rect.top];
      const d = -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.002) * (e.ctrlKey ? 10 : 1);
      const [k0, k1] = behavior.scaleExtent();
      if (!wheelRaf) targetK = zoomTransform(container).k;
      targetK = Math.min(k1, Math.max(k0, targetK * 2 ** d));
      // Trackpad y pinch responden al instante; la rueda de mouse se suaviza.
      const trackpad = e.deltaMode === 0 && (e.ctrlKey || Math.abs(e.deltaY) < 40);
      if (trackpad || reducedMotion.matches) {
        cancelAnimationFrame(wheelRaf);
        wheelRaf = 0;
        behavior.scaleTo(selection, targetK, anchor);
        return;
      }
      if (!wheelRaf) {
        wheelPrev = performance.now();
        wheelRaf = requestAnimationFrame(wheelStep);
      }
    };
    container.addEventListener("wheel", onWheel, { passive: false });
    const [centerLon, centerLat] = data.meta.center;
    const k = scaleFromZoom(initialView?.zoom ?? INITIAL_ZOOM);
    const lon = initialView?.lon ?? centerLon;
    const lat = initialView?.lat ?? centerLat;
    selection.call(
      behavior.transform,
      centeredOn(viewRef.current, inset, k, lon, lat),
    );

    const observer = new ResizeObserver(resize);
    observer.observe(container);

    // Las calles se redibujan 16 veces por bin para que el color cambie de a poco.
    const unsubscribe = clock.subscribe(() => {
      // Las fichas de la entrada y la salida del proyecto dicen los autos de la hora en curso.
      const hour = Math.floor(clock.get().t / 3600);
      if (hour !== hourRef.current) {
        hourRef.current = hour;
        if (propsRef.current.marks?.puertas.length) schedule(["labels"]);
      }
      const step = Math.floor(clock.get().t / (reducedMotion.matches ? binS : binS / 16));
      if (step !== binRef.current) {
        binRef.current = step;
        schedule(["streets", "vehicles"]);
      } else {
        schedule(["vehicles"]);
      }
    });

    document.fonts?.ready.then(() => schedule(["labels"]));

    return () => {
      // Antes del timer: interrumpir emite end, que lo vuelve a armar.
      selection.interrupt();
      clearTimeout(settleTimer);
      stopMotion();
      stopMotionRef.current = () => {};
      container.removeEventListener("wheel", onWheel);
      observer.disconnect();
      unsubscribe();
      selection.on(".zoom", null);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [data]);

  useEffect(() => {
    scheduleRef.current(CANVASES);
  }, [layers]);

  // La base solo depende de la vista, los datos y las capas.
  useEffect(() => {
    scheduleRef.current(["streets", "vehicles", "labels"]);
  }, [selection, mode, marks, imiv, version, drawing]);

  // Un proyecto cambia flujos y velocidades: la simulación vuelve a leer su demanda. Sus obras cambian además las calles del fondo.
  useEffect(() => {
    invalidateSim(data);
    scheduleRef.current(["base"]);
  }, [data, version]);

  const refFns = useMemo(
    () =>
      Object.fromEntries(
        CANVASES.map((name) => [
          name,
          (el: HTMLCanvasElement | null) => {
            canvasRefs.current[name] = el;
          },
        ]),
      ) as Record<CanvasName, (el: HTMLCanvasElement | null) => void>,
    [],
  );

  useEffect(() => () => cancelAnimationFrame(pickFrame.current), []);

  const focusKey = focus?.key;
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !zoomRef.current || !focus) return;
    const view = viewRef.current;
    const k = scaleFromZoom(focus.zoom);
    const centered = centeredOn(view, inset, k, focus.lon, focus.lat);
    const fitted = focus.box ? fitBox(container, focus.box) : null;
    const target = fitted || centered;
    // Si el destino ya está a la vista y el zoom apenas cambia, el movimiento no cambiaría nada visible.
    const current = zoomTransform(container);
    const targetZoom = fitted ? zoomFromScale(fitted.k) : focus.zoom;
    if (Math.abs(zoomFromScale(current.k) - targetZoom) < 0.75) {
      const free = freeRect(container);
      const inside = (x: number, y: number) => x >= free.x0 && x <= free.x1 && y >= free.y0 && y <= free.y1;
      if (fitted && focus.box) {
        const [w, s, e, n] = focus.box;
        const corners: [number, number][] = [[w, s], [e, s], [w, n], [e, n]];
        const visible = corners.every(([lon, lat]) => inside(current.applyX(lonToU(lon)), current.applyY(latToV(lat))));
        if (visible) return;
      } else {
        if (inside(current.applyX(lonToU(focus.lon)), current.applyY(latToV(focus.lat)))) return;
      }
    }
    stopMotionRef.current();
    zoomUntil.current = 0;
    select(container).transition().duration(dur(700)).ease(easeCubicInOut).call(zoomRef.current.transform, target);
    // Solo se mueve cuando cambia el destino, no en cada render.
  }, [focusKey]);

  // Los clics seguidos se acumulan sobre el destino y aterrizan en zooms enteros.
  const zoomBy = (dz: number) => {
    const container = containerRef.current;
    if (!container || !zoomRef.current) return;
    stopMotionRef.current();
    const now = performance.now();
    const cur = zoomFromScale(zoomTransform(container).k);
    const base = now < zoomUntil.current ? targetZoom.current : cur;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(base + dz)));
    targetZoom.current = z;
    zoomUntil.current = now + Math.max(dur(300), 100);
    select(container)
      .transition()
      .duration(dur(300))
      .ease(easeCubicOut)
      .call(zoomRef.current.scaleTo, scaleFromZoom(z));
  };

  const resetView = () => {
    const container = containerRef.current;
    if (!container || !zoomRef.current) return;
    const [centerLon, centerLat] = data.meta.center;
    const { lon, lat, zoom } = home ?? { lon: centerLon, lat: centerLat, zoom: INITIAL_ZOOM };
    const k = scaleFromZoom(zoom);
    const view = viewRef.current;
    const centered = centeredOn(view, inset, k, lon, lat);
    const target = (fitHome && !home && fitBox(container, data.meta.bbox)) || centered;
    stopMotionRef.current();
    zoomUntil.current = 0;
    select(container).transition().duration(dur(600)).ease(easeCubicInOut).call(zoomRef.current.transform, target);
  };

  const pointer = (event: React.MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top] as const;
  };

  return (
    <div className="map">
      <div
        ref={containerRef}
        className="map-surface"
        role="application"
        aria-label="Mapa del tránsito. Arrastra para moverte, usa la rueda para acercar y haz clic en una calle para ver su detalle."
        onClick={(event) => {
          const [x, y] = pointer(event);
          const view = viewRef.current;
          if (drawing) {
            const first = marks?.terreno[0];
            const nearFirst =
              first && marks.terreno.length >= 3 && Math.hypot(view.tx + view.k * first.u - x, view.ty + view.k * first.v - y) <= CLOSE_PX;
            if (nearFirst) onDrawClose?.();
            else onDrawPoint?.(uToLon((x - view.tx) / view.k), vToLat((y - view.ty) / view.k));
            return;
          }
          if (onPickPoint) {
            onPickPoint(uToLon((x - view.tx) / view.k), vToLat((y - view.ty) / view.k));
            return;
          }
          const picked = pick(data, view, x, y, layers, imiv);
          const current = propsRef.current.selection;
          // A second click on whatever is selected clears it.
          const same = Boolean(picked && current && picked.kind === current.kind && picked.id === current.id);
          onSelect(same ? null : picked);
        }}
        onMouseMove={(event) => {
          const [x, y] = pointer(event);
          if (drawing) {
            hoverRef.current = [x, y];
            event.currentTarget.style.cursor = "crosshair";
            scheduleRef.current(["labels"]);
            return;
          }
          hoverRef.current = null;
          if (onHoverPoint && !event.buttons) {
            const view = viewRef.current;
            onHoverPoint(uToLon((x - view.tx) / view.k), vToLat((y - view.ty) / view.k));
            event.currentTarget.style.cursor = "pointer";
            return;
          }
          const el = event.currentTarget;
          // Arrastrando: sin pick y sin cursor en línea, para que mande el grabbing del CSS.
          if (event.buttons) {
            cancelAnimationFrame(pickFrame.current);
            pickFrame.current = 0;
            if (el.style.cursor) el.style.cursor = "";
            return;
          }
          lastPtr.current = [x, y];
          if (pickFrame.current) return;
          pickFrame.current = requestAnimationFrame(() => {
            pickFrame.current = 0;
            const [px, py] = lastPtr.current;
            el.style.cursor = pick(data, viewRef.current, px, py, propsRef.current.layers, propsRef.current.imiv) ? "pointer" : "";
          });
        }}
      >
        {CANVASES.map((name) => (
          <canvas
            key={name}
            ref={refFns[name]}
            className="map-layer"
            aria-hidden="true"
          />
        ))}
      </div>
      <ScaleBar metersPerPx={data.mpu / scaleFromZoom(zoomLevel)} />
      <div className="map-controls" data-covers="right">
        <button type="button" onClick={() => zoomBy(1)} aria-label="Acercar" title="Acercar">
          +
        </button>
        <button type="button" onClick={() => zoomBy(-1)} aria-label="Alejar" title="Alejar">
          −
        </button>
        <button type="button" className="reset" onClick={resetView} aria-label="Centrar el mapa" title="Centrar el mapa">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
          </svg>
        </button>
      </div>
    </div>
  );
}

const SCALE_STEPS = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000];

function ScaleBar({ metersPerPx }: { metersPerPx: number }) {
  const meters = SCALE_STEPS.find((m) => m / metersPerPx >= 70) ?? 5000;
  const width = meters / metersPerPx;
  const label = meters >= 1000 ? `${meters / 1000} km` : `${meters} m`;
  return (
    <div className="scale-bar" style={{ width }} aria-label={`Escala: la barra mide ${label}`}>
      <span className="scale-bar-line" />
      <span className="scale-bar-label">0</span>
      <span className="scale-bar-label" style={{ left: width }}>
        {label}
      </span>
    </div>
  );
}
