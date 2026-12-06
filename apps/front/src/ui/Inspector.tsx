import { useMemo } from "react";
import type { TwinData } from "../data";
import { bearingLabel } from "../geo";
import type { Selection } from "../map/MapCanvas";
import { formatClock, useClock } from "../sim/clock";
import { CLASS_LABEL, number, ratioColor } from "../scale";
import { DayRibbon } from "./DayRibbon";
import { Icon } from "./icons";

interface Props {
  data: TwinData;
  selection: Selection;
  onClose: () => void;
  compact?: boolean;
  compareLabel?: string;
}

const NEAR_STOP_M = 25;

export function Inspector({ data, selection, onClose, compact = false, compareLabel = "Sin proyecto" }: Props) {
  const { t } = useClock();
  const binS = data.meta.bin_s;
  const bin = Math.floor(t / binS);

  const segment = selection?.kind === "segment" ? data.segments.find((s) => s.id === selection.id) : undefined;
  const stop = selection?.kind === "stop" ? data.stops.find((s) => s.id === selection.id) : undefined;
  const point = selection?.kind === "measured" ? data.measured.find((p) => p.id === selection.id) : undefined;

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
      const entry = seen.get(route.route) ?? { route: route.route, color: route.color, ids: [] };
      entry.ids.push(route.id);
      seen.set(route.route, entry);
    }
    return [...seen.values()].sort((a, b) => a.route.localeCompare(b.route, "es", { numeric: true }));
  }, [stop, data]);

  if (point) {
    const hour = Math.floor(t / 3600) % 24;
    const now = point.flow[hour];
    const hours = point.flow.flatMap((f, h) => (f === null ? [] : [h]));
    const [y, m, d] = point.fecha.split("-");
    return (
      <aside className="inspector panel" aria-live="polite">
        <header>
          <h2 className="with-icon">
            <Icon name="count" className="inspector-icon" />
            {point.cruce}
          </h2>
          <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
            ×
          </button>
        </header>
        <p className="inspector-sub">
          Conteo del {point.estudio}, medido el {d}-{m}-{y}
        </p>
        <dl className="stats">
          <div>
            <dt>Autos que entran al cruce a las {formatClock(t)}</dt>
            <dd>{now === null ? <small>Sin medición a esta hora</small> : <>{number.format(now)} <small>veh/h</small></>}</dd>
          </div>
          <div>
            <dt>Horas medidas</dt>
            <dd>
              <small>{hours.map((h) => `${h}:00`).join(", ")}</small>
            </dd>
          </div>
        </dl>
        <ul className="measured-hours">
          {hours.map((h) => (
            <li key={h} className={h === hour ? "now" : undefined}>
              <span>{h}:00</span>
              <span>{number.format(point.flow[h]!)} veh/h</span>
            </li>
          ))}
        </ul>
        <p className="inspector-note">Día laboral, suma de todos los accesos. Los tramos que llegan a este cruce usan estos autos en el mapa.</p>
      </aside>
    );
  }

  if (!segment && !stop) {
    if (compact) return null;
    return (
      <aside className="inspector panel inspector-empty" aria-live="polite">
        <p>Haz clic en una calle para ver cómo cambia su velocidad durante el día, o en un paradero para ver qué buses pasan.</p>
      </aside>
    );
  }

  if (segment) {
    const ratios = segment.speed.map((s) => s / segment.vf);
    const worst = segment.speed.reduce((best, s, i) => (s < segment.speed[best] ? i : best), 0);
    const speedNow = segment.speed[bin];
    const changed = segment.speed !== segment.baseSpeed;
    const baseNow = segment.baseSpeed[bin];
    const added = segment.added?.[bin] ?? 0;
    return (
      <aside className="inspector panel" aria-live="polite">
        <header>
          <h2>{segment.name || "Calle sin nombre"}</h2>
          <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
            ×
          </button>
        </header>
        <p className="inspector-sub">
          {CLASS_LABEL[segment.cls] ?? "Vía"}, {bearingLabel(segment.center)}, {segment.lanes}{" "}
          {segment.lanes === 1 ? "pista" : "pistas"}
        </p>
        <dl className="stats">
          <div>
            <dt>Velocidad a las {formatClock(t)}</dt>
            <dd>
              <span className="chip" style={{ background: ratioColor(speedNow / segment.vf) }} aria-hidden="true" />
              {speedNow.toFixed(0)} <small>km/h</small>
            </dd>
            {changed && Math.round(baseNow) !== Math.round(speedNow) && (
              <dd className="stats-compare">
                {compareLabel}: {baseNow.toFixed(0)} km/h
              </dd>
            )}
          </div>
          <div>
            <dt>Flujo</dt>
            <dd>
              {number.format(segment.flow[bin])} <small>veh/h</small>
            </dd>
          </div>
          {changed && added > 0 && (
            <div>
              <dt>Autos del proyecto</dt>
              <dd>
                {number.format(added)} <small>veh/h</small>
              </dd>
            </div>
          )}
          <div>
            <dt>Flujo libre</dt>
            <dd>
              {segment.vf} <small>km/h</small>
            </dd>
          </div>
        </dl>
        <DayRibbon values={ratios} t={t} height={14} axis label={`Velocidad de ${segment.name || "esta calle"} durante el día`} />
        <p className="inspector-note">
          Lo más lento es de {formatClock(worst * binS)} a {formatClock((worst + 1) * binS)}, a{" "}
          {segment.speed[worst].toFixed(0)} km/h.
        </p>
      </aside>
    );
  }

  const busesNow = stopRoutes.reduce(
    (sum, r) => sum + r.ids.reduce((s, id) => s + (data.buses.find((b) => b.id === id)?.bph[bin] ?? 0), 0),
    0,
  );

  return (
    <aside className="inspector panel" aria-live="polite">
      <header>
        <h2 className="with-icon">
          {stop!.kind === "bus" && <Icon name="stop" className="inspector-icon" />}
          {stop!.name}
        </h2>
        <button type="button" className="close" onClick={onClose} aria-label="Cerrar detalle">
          ×
        </button>
      </header>
      <p className="inspector-sub">{stop!.kind === "metro" ? "Estación de Metro" : stop!.kind === "brt" ? "Estación de TransMilenio" : `Paradero ${stop!.code}`}</p>
      {stopRoutes.length > 0 ? (
        <>
          <dl className="stats">
            <div>
              <dt>Buses por hora a las {formatClock(t)}</dt>
              <dd>{number.format(busesNow)}</dd>
            </div>
            <div>
              <dt>Recorridos</dt>
              <dd>{stopRoutes.length}</dd>
            </div>
          </dl>
          <ul className="routes">
            {stopRoutes.map((r) => (
              <li key={r.route} style={{ borderColor: r.color }}>
                {r.route}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="inspector-note">No hay recorridos de buses a menos de {NEAR_STOP_M} m en el área cargada.</p>
      )}
    </aside>
  );
}
