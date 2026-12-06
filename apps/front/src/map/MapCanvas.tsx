import { useEffect, useRef, useState } from "react";
import { select, zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3";
import type { TwinData } from "../data";
import type { MapMarks } from "../scenarios";
import { distanceToLine, latToV, lonToU, scaleFromZoom, uToLon, vToLat, zoomFromScale } from "../geo";
import { clock } from "../sim/clock";
import { CLASS_RANK } from "../scale";
import {
  drawBase,
  drawLabels,
  drawStreets,
  drawVehicles,
  type LayerVisibility,
  type StreetMode,
  type View,
  zoomOf,
} from "./render";
import { clipToSim, drawContext, drawContextLabels } from "./context";

export type Selection =
  | { kind: "segment"; id: string }
  | { kind: "stop"; id: string }
  | { kind: "measured"; id: string }
  | null;

interface Props {
  data: TwinData;
  layers: LayerVisibility;
  selection: Selection;
  onSelect: (selection: Selection) => void;
  mode?: StreetMode;
  marks?: MapMarks;
  version?: number;
  focus?: { lon: number; lat: number; zoom: number; key: string } | null;
  drawing?: boolean;
  onDrawPoint?: (lon: number, lat: number) => void;
  onDrawClose?: () => void;
}

const CLOSE_PX = 12;

const INITIAL_ZOOM = 16.4;
const MIN_ZOOM = 13;
const MAX_ZOOM = 21;

type CanvasName = "base" | "streets" | "vehicles" | "labels";
const CANVASES: CanvasName[] = ["base", "streets", "vehicles", "labels"];

function pick(data: TwinData, view: View, x: number, y: number, layers: LayerVisibility): Selection {
  const z = zoomOf(view);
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
    const d = distanceToLine(high ? seg.band : seg.center, x, y, view.tx, view.ty, view.k);
    const tolerance = high ? Math.max(8, (seg.bandWidth * view.k) / view.mpu / 2) : 7;
    if (d > tolerance) continue;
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
  version = 0,
  focus = null,
  drawing = false,
  onDrawPoint,
  onDrawClose,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<Record<CanvasName, HTMLCanvasElement | null>>({
    base: null,
    streets: null,
    vehicles: null,
    labels: null,
  });
  const viewRef = useRef<View>({ tx: 0, ty: 0, k: scaleFromZoom(INITIAL_ZOOM), w: 0, h: 0, mpu: data.mpu });
  const dirty = useRef(new Set<CanvasName>(CANVASES));
  const frame = useRef(0);
  const binRef = useRef(-1);
  const zoomRef = useRef<ZoomBehavior<HTMLDivElement, unknown> | null>(null);
  const propsRef = useRef({ layers, selection, mode, marks, drawing });
  propsRef.current = { layers, selection, mode, marks, drawing };
  const hoverRef = useRef<readonly [number, number] | null>(null);
  const [zoomLevel, setZoomLevel] = useState(INITIAL_ZOOM);

  const scheduleRef = useRef<(names: CanvasName[]) => void>(() => {});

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

    const render = () => {
      frame.current = 0;
      const view = viewRef.current;
      const ctx = contexts();
      const { layers: lv, selection: sel, mode: streetMode, marks: mapMarks, drawing: isDrawing } = propsRef.current;
      const dpr = window.devicePixelRatio || 1;
      for (const name of dirty.current) ctx[name].setTransform(dpr, 0, 0, dpr, 0, 0);
      const t = clock.get().t;
      const bin = Math.floor(t / binS);
      if (dirty.current.has("base")) {
        drawBase(ctx.base, view, data, lv);
        drawContext(ctx.base, view, data);
      }
      if (dirty.current.has("streets")) {
        ctx.streets.clearRect(0, 0, view.w, view.h);
        if (lv.speed) {
          clipToSim(ctx.streets, view, data);
          drawStreets(ctx.streets, view, data, bin, sel?.kind === "segment" ? sel.id : null, streetMode, lv.onlyMeasured);
          ctx.streets.restore();
        }
      }
      if (dirty.current.has("vehicles")) drawVehicles(ctx.vehicles, view, data, t, lv);
      if (dirty.current.has("labels")) {
        drawLabels(ctx.labels, view, data, lv, sel?.kind === "stop" ? sel.id : null, mapMarks, sel?.kind === "measured" ? sel.id : null);
        drawContextLabels(ctx.labels, view, data);
        const last = mapMarks?.terreno.at(-1);
        const hover = hoverRef.current;
        if (isDrawing && last && hover) {
          ctx.labels.beginPath();
          ctx.labels.moveTo(view.tx + view.k * last.u, view.ty + view.k * last.v);
          ctx.labels.lineTo(hover[0], hover[1]);
          ctx.labels.strokeStyle = "rgba(28, 36, 48, 0.6)";
          ctx.labels.lineWidth = 2;
          ctx.labels.setLineDash([4, 4]);
          ctx.labels.stroke();
          ctx.labels.setLineDash([]);
        }
      }
      dirty.current.clear();
    };

    const schedule = (names: CanvasName[]) => {
      for (const name of names) dirty.current.add(name);
      if (!frame.current) frame.current = requestAnimationFrame(render);
    };
    scheduleRef.current = schedule;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const view = viewRef.current;
      view.w = rect.width;
      view.h = rect.height;
      for (const name of CANVASES) {
        const canvas = canvasRefs.current[name];
        if (!canvas) continue;
        canvas.width = Math.round(rect.width * dpr);
        canvas.height = Math.round(rect.height * dpr);
        canvas.style.width = `${rect.width}px`;
        canvas.style.height = `${rect.height}px`;
      }
      schedule(CANVASES);
    };

    const [w, s, e, n] = data.meta.bbox;
    const pad = 0.03;
    const behavior = d3zoom<HTMLDivElement, unknown>()
      .scaleExtent([scaleFromZoom(MIN_ZOOM), scaleFromZoom(MAX_ZOOM)])
      .translateExtent([
        [lonToU(w - pad), latToV(n + pad)],
        [lonToU(e + pad), latToV(s - pad)],
      ])
      .on("zoom", (event: { transform: ZoomTransform }) => {
        const view = viewRef.current;
        view.tx = event.transform.x;
        view.ty = event.transform.y;
        view.k = event.transform.k;
        setZoomLevel(zoomFromScale(view.k));
        schedule(CANVASES);
      });
    zoomRef.current = behavior;

    resize();
    const selection = select(container);
    selection.call(behavior).on("dblclick.zoom", null);
    const k = scaleFromZoom(INITIAL_ZOOM);
    const [lon, lat] = data.meta.center;
    selection.call(
      behavior.transform,
      zoomIdentity.translate(viewRef.current.w / 2 - k * lonToU(lon), viewRef.current.h / 2 - k * latToV(lat)).scale(k),
    );

    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const unsubscribe = clock.subscribe(() => {
      const bin = Math.floor(clock.get().t / binS);
      if (bin !== binRef.current) {
        binRef.current = bin;
        schedule(["streets", "vehicles"]);
      } else {
        schedule(["vehicles"]);
      }
    });

    document.fonts?.ready.then(() => schedule(["labels"]));

    return () => {
      observer.disconnect();
      unsubscribe();
      selection.on(".zoom", null);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [data]);

  useEffect(() => {
    scheduleRef.current(CANVASES);
  }, [layers, selection, mode, marks, version, drawing]);

  const focusKey = focus?.key;
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !zoomRef.current || !focus) return;
    const k = scaleFromZoom(focus.zoom);
    const view = viewRef.current;
    select(container)
      .transition()
      .duration(700)
      .call(
        zoomRef.current.transform,
        zoomIdentity.translate(view.w / 2 - k * lonToU(focus.lon), view.h / 2 - k * latToV(focus.lat)).scale(k),
      );
    // Solo se mueve cuando cambia el destino, no en cada render.
  }, [focusKey]);

  const zoomBy = (factor: number) => {
    const container = containerRef.current;
    if (!container || !zoomRef.current) return;
    select(container).transition().duration(250).call(zoomRef.current.scaleBy, factor);
  };

  const resetView = () => {
    const container = containerRef.current;
    if (!container || !zoomRef.current) return;
    const k = scaleFromZoom(INITIAL_ZOOM);
    const [lon, lat] = data.meta.center;
    const view = viewRef.current;
    select(container)
      .transition()
      .duration(500)
      .call(
        zoomRef.current.transform,
        zoomIdentity.translate(view.w / 2 - k * lonToU(lon), view.h / 2 - k * latToV(lat)).scale(k),
      );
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
          onSelect(pick(data, view, x, y, layers));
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
          event.currentTarget.style.cursor = pick(data, viewRef.current, x, y, layers) ? "pointer" : "grab";
        }}
      >
        {CANVASES.map((name) => (
          <canvas
            key={name}
            ref={(el) => {
              canvasRefs.current[name] = el;
            }}
            className="map-layer"
            aria-hidden="true"
          />
        ))}
      </div>
      <ScaleBar metersPerPx={data.mpu / scaleFromZoom(zoomLevel)} />
      <div className="map-controls">
        <button type="button" onClick={() => zoomBy(2)} aria-label="Acercar">
          +
        </button>
        <span className="zoom-readout" aria-live="polite">
          z{zoomLevel.toFixed(1)}
        </span>
        <button type="button" onClick={() => zoomBy(0.5)} aria-label="Alejar">
          −
        </button>
        <button type="button" className="reset" onClick={resetView}>
          Volver al inicio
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
    <div className="scale-bar" aria-label={`Escala: la barra mide ${label}`}>
      <span className="scale-bar-ticks" style={{ width }}>
        <i />
        <i />
      </span>
      <span className="scale-bar-label">0</span>
      <span className="scale-bar-label" style={{ left: width }}>
        {label}
      </span>
    </div>
  );
}
