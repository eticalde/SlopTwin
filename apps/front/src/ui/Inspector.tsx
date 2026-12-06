import { useMemo } from "react";
import type { TwinData } from "../data";
import type { Selection } from "../map/MapCanvas";
import { clock, formatClock, useClockStep } from "../sim/clock";
import { projectRoutesThrough } from "../sim/micro";
import { CLASS_LABEL, number, ratioColor } from "../scale";
import { DayRibbon } from "./DayRibbon";
import { Icon } from "./icons";
import { routeIndex } from "../routes";

interface Props {
  data: TwinData;
  selection: Selection;
  onClose: () => void;
  onSelectRoute?: (route: string) => void;
  compareLabel?: string;
}

const NEAR_STOP_M = 25;
const RATIO_SLOW = 0.55;
const RATIO_FAST = 0.85;
const RIBBON_HEIGHT = 28;

/** "Av. X (60 %), Y (25 %)" a partir de la parte de autos de cada calle. */
function formatShares(list: { street: string; share: number }[]): string {
  return list.map((r) => `${r.street} (${Math.round(r.share * 100)} %)`).join(", ");
}

/** Estado de la calle según la razón entre velocidad actual y libre. */
function speedStatus(ratio: number): string {
  if (ratio < RATIO_SLOW) return "Lenta";
  if (ratio < RATIO_FAST) return "Media";
  return "Fluida";
}

/** Etiqueta del tipo de paradero, sin el conteo de recorridos. */
function stopKindLabel(kind: "metro" | "brt" | "bus", code: string): string {
  if (kind === "metro") return "Estación de Metro";
  if (kind === "brt") return "Estación de TransMilenio";
  return `Paradero ${code}`;
}

export function Inspector({ data, selection, onClose, onSelectRoute, compareLabel = "Sin proyecto" }: Props) {
  const t = useClockStep(60);
  const binS = data.meta.bin_s;
  const bin = Math.floor(t / binS);

  const segment = selection?.kind === "segment" ? data.segments.find((s) => s.id === selection.id) : undefined;
  const stop = selection?.kind === "stop" ? data.stops.find((s) => s.id === selection.id) : undefined;
  const point = selection?.kind === "measured" ? data.measured.find((p) => p.id === selection.id) : undefined;
  const route = selection?.kind === "route" ? routeIndex(data.buses).byRoute.get(selection.id) : undefined;

  const stopRoutes = useMemo(() => {
    if (!stop) return [];
    const maxUnits = NEAR_STOP_M / data.mpu;
    const seen = new Map<string, { route: string; color: string; ids: string[] }>();
    for (const route of data.buses) {
      const { u, v } = route.line;
      let near = false;
      for (let i = 0; i < u.length && !near; i++) {
        near = Math.hypot(u[i] - stop.u, v[i] - stop.v) < maxUnits;
      }
      if (!near) continue;
      const color = routeIndex(data.buses).byRoute.get(route.route)?.color ?? route.color;
      const entry = seen.get(route.route) ?? { route: route.route, color, ids: [] };
      entry.ids.push(route.id);
      seen.set(route.route, entry);
    }
    return [...seen.values()].sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }));
  }, [stop, data]);

  const segmentChanged = segment ? segment.speed !== segment.baseSpeed : false;
  const routes = useMemo(
    () => (segmentChanged && segment ? projectRoutesThrough(segment.id) : null),
    [segmentChanged, segment?.id],
  );

  if (route) {
    const directions = new Map<string, number>();
    for (const variant of route.variants) {
      const at = variant.bph[Math.floor(t / (86_400 / variant.bph.length)) % variant.bph.length] ?? 0;
      directions.set(variant.headsign, (directions.get(variant.headsign) ?? 0) + at);
    }
    return (
      <aside className="inspector panel" aria-labelledby="inspector-title">
        <header>
          <h2 id="inspector-title">
            <span className="route-chip static" style={{ borderLeftColor: route.color }}>
              {route.route}
            </span>
          </h2>
          <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
            ×
          </button>
        </header>
        <p className="inspector-sub">Buses por hora en cada sentido</p>
        <dl className="inspector-stats">
          {[...directions].map(([headsign, bph]) => (
            <div key={headsign} className="inspector-row">
              <dt>Hacia {headsign.replace(/^© /, "")}</dt>
              <dd>{number.format(bph)}</dd>
            </div>
          ))}
        </dl>
      </aside>
    );
  }

  if (point) {
    const hour = Math.floor(t / 3600) % 24;
    const now = point.flow[hour];
    const hours = point.flow.flatMap((f, h) => (f === null ? [] : [h]));
    const [y, m, d] = point.fecha.split("-");
    return (
      <aside className="inspector panel" aria-labelledby="inspector-title">
        <header>
          <h2 id="inspector-title" className="with-icon">
            <Icon name="count" className="inspector-icon" />
            {point.cruce}
          </h2>
          <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
            ×
          </button>
        </header>
        <p className="inspector-sub">Medición del estudio {point.estudio}, el {d}-{m}-{y}</p>
        <dl className="inspector-stats">
          <div className="inspector-row">
            <dt>Autos que entran al cruce</dt>
            <dd>
              {now === null ? (
                <small>Sin medición a esta hora</small>
              ) : (
                <>
                  {number.format(now)} <span className="inspector-unit">autos/h</span>
                </>
              )}
            </dd>
          </div>
        </dl>
        <ul className="measured-hours">
          {hours.map((h) => (
            <li key={h} className={h === hour ? "now" : undefined}>
              <span>{h}:00</span>
              <span>{number.format(point.flow[h]!)} autos/h</span>
            </li>
          ))}
        </ul>
        <p className="inspector-note">Día laboral, suma de todos los accesos. Los tramos que llegan a este cruce usan estos autos en el mapa.</p>
      </aside>
    );
  }

  if (!segment && !stop) return null;

  if (segment) {
    const ratios = segment.speed.map((s) => s / segment.vf);
    const busiest = Math.max(...segment.flow, 1);
    const loads = segment.flow.map((f) => f / busiest);
    const worst = segment.speed.reduce((best, s, i) => (s < segment.speed[best] ? i : best), 0);
    const speedNow = segment.speed[bin];
    const changed = segment.speed !== segment.baseSpeed;
    const baseNow = segment.baseSpeed[bin];
    const added = segment.added?.[bin] ?? 0;
    const ratio = speedNow / segment.vf;
    return (
      <aside className="inspector panel" aria-labelledby="inspector-title">
        <header>
          <h2 id="inspector-title">{segment.name || "Calle sin nombre"}</h2>
          <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
            ×
          </button>
        </header>
        <p className="inspector-sub">
          {CLASS_LABEL[segment.cls] ?? "Vía"} · {segment.lanes} {segment.lanes === 1 ? "pista" : "pistas"} · libre {segment.vf} km/h
        </p>
        <dl className="inspector-stats">
          <div className="inspector-row">
            <dt>Velocidad</dt>
            <dd>
              <span className="chip" style={{ background: ratioColor(ratio) }} aria-hidden="true" />
              {speedNow.toFixed(0)} <span className="inspector-unit">km/h</span>
              <span className="inspector-status" style={{ color: ratioColor(ratio) }}>
                {speedStatus(ratio)}
              </span>
            </dd>
          </div>
          <div className="inspector-row">
            <dt>Flujo</dt>
            <dd>
              {number.format(segment.flow[bin])} <span className="inspector-unit">autos/h</span>
            </dd>
          </div>
        </dl>
        {changed && Math.round(baseNow) !== Math.round(speedNow) && (
          <p className="inspector-compare">
            {compareLabel}: <span className="mono">{baseNow.toFixed(0)} km/h</span>
          </p>
        )}
        {changed && added > 0 && <p className="inspector-added">+ {number.format(added)} autos/h del proyecto</p>}
        <DayRibbon
          values={ratios}
          heights={loads}
          t={t}
          height={RIBBON_HEIGHT}
          axis
          label={`Autos y velocidad de ${segment.name || "esta calle"} durante el día`}
          onScrub={(v) => clock.setTime(v)}
        />
        {changed && added > 0 && (
          <>
            {routes && routes.arrivals.length + routes.departures.length > 0 ? (
              <>
                {routes.arrivals.length > 0 && <p className="inspector-note primary">Llegan desde: {formatShares(routes.arrivals)}</p>}
                {routes.departures.length > 0 && <p className="inspector-note primary">Salen hacia: {formatShares(routes.departures)}</p>}
              </>
            ) : (
              <p className="inspector-note primary">Ningún auto del proyecto usa esta calle</p>
            )}
          </>
        )}
        <p className="inspector-note">
          Lo más lento entre las {formatClock(worst * binS)} y las {formatClock((worst + 1) * binS)}: {segment.speed[worst].toFixed(0)} km/h
        </p>
        {data.measured.length > 0 && (
          <p className="inspector-note">
            {segment.measured
              ? "Tránsito contado en un IMIV aprobado"
              : `Tránsito estimado: sin conteo oficial${data.quality ? ` (error típico ±${data.quality.typical_error_pct} %)` : ""}`}
          </p>
        )}
      </aside>
    );
  }

  const busesNow = stopRoutes.reduce(
    (sum, r) => sum + r.ids.reduce((s, id) => s + (data.buses.find((b) => b.id === id)?.bph[bin] ?? 0), 0),
    0,
  );
  const kindLabel = stopKindLabel(stop!.kind, stop!.code);

  return (
    <aside className="inspector panel" aria-labelledby="inspector-title">
      <header>
        <h2 id="inspector-title" className="with-icon">
          {stop!.kind === "bus" && <Icon name="stop" className="inspector-icon" />}
          {stop!.name}
        </h2>
        <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
          ×
        </button>
      </header>
      <p className="inspector-sub">
        {kindLabel} · {stopRoutes.length} {stopRoutes.length === 1 ? "recorrido" : "recorridos"}
      </p>
      {stopRoutes.length > 0 ? (
        <>
          <dl className="inspector-stats">
            <div className="inspector-row">
              <dt>Buses por hora</dt>
              <dd>{number.format(busesNow)}</dd>
            </div>
          </dl>
          <ul className="routes">
            {stopRoutes.map((r) => (
              <li key={r.route}>
                <button
                  type="button"
                  className="route-chip"
                  style={{ borderLeftColor: r.color }}
                  onClick={() => onSelectRoute?.(r.route)}
                  aria-label={`Recorrido ${r.route}`}
                  disabled={!onSelectRoute}
                >
                  {r.route}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="inspector-note">No hay recorridos de bus a menos de {NEAR_STOP_M} m.</p>
      )}
    </aside>
  );
}
