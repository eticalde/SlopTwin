import { type ReactNode, useEffect, useRef, useState } from "react";
import { clock, formatClock, useClockJump, useClockPlaying, useClockRate, useClockStep } from "../sim/clock";
import { DayRibbon } from "./DayRibbon";
import { PERIOD_LABEL } from "./ResultsPanel";

const RATES = [
  { value: 1, label: "×1" },
  { value: 30, label: "×30" },
  { value: 60, label: "×60" },
  { value: 300, label: "×300" },
];

const HOUR_S = 3600;

type Periodos = Record<string, [number, number]>;

type Peak = { label: string; reason: string; t: number };

const WEEKDAY_SUFFIX = "-L";

// Las horas punta del IMIV: el reloj salta al centro de cada una, como los enlaces de la evaluación.
const DAY_PEAKS: Peak[] = [
  { label: "Mañana", reason: "punta mañana", t: 7.5 * HOUR_S },
  { label: "Mediodía", reason: "punta mediodía", t: 13.5 * HOUR_S },
  { label: "Tarde", reason: "punta tarde", t: 18.5 * HOUR_S },
];

// Nombre corto del período, sin la palabra «Punta»: «mañana» se muestra como «Mañana».
function shortPeriodLabel(code: string): string {
  const full = PERIOD_LABEL[code] ?? code;
  const short = full.replace(/^Punta\s+/i, "");
  return short.charAt(0).toUpperCase() + short.slice(1);
}

// Los períodos de días hábiles son los que deciden el veredicto; los de fin de semana se excluyen.
function weekdayPeriods(periods: Periodos): [string, [number, number]][] {
  return Object.entries(periods).filter(([code]) => code.endsWith(WEEKDAY_SUFFIX));
}

// Los picos saltables: el centro de cada período de día hábil; sin resultado, los picos fijos.
function peaksFor(periods?: Periodos): Peak[] {
  if (!periods) return DAY_PEAKS;
  return weekdayPeriods(periods).map(([code, [h0, h1]]) => ({
    label: shortPeriodLabel(code),
    reason: (PERIOD_LABEL[code] ?? code).toLowerCase(),
    t: ((h0 + h1) / 2) * HOUR_S,
  }));
}

const SHORTCUTS = [
  { keys: "Espacio", action: "Reproduce o pausa el día" },
  { keys: "Flecha izquierda o derecha", action: "Mueve la hora 15 minutos" },
  { keys: "Flecha arriba o abajo, en el asa de la hoja", action: "Cambia la altura de la hoja" },
  { keys: "Escape", action: "Cierra el detalle o cancela lo que se marca en el mapa" },
];

/** Botón «?» que muestra los atajos de teclado del mapa. */
function ShortcutsHelp() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="shortcuts" ref={ref}>
      <button
        type="button"
        className="shortcuts-open"
        aria-expanded={open}
        aria-controls="shortcuts-list"
        aria-label="Atajos de teclado"
        title="Atajos de teclado"
        onClick={() => setOpen(!open)}
      >
        ?
      </button>
      {open && (
        <div id="shortcuts-list" className="shortcuts-list panel">
          <h2>Atajos de teclado</h2>
          <dl>
            {SHORTCUTS.map((s) => (
              <div key={s.keys}>
                <dt>{s.keys}</dt>
                <dd>{s.action}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

/**
 * Saltos del reloj: las horas punta, «Volver a» la hora de antes del último salto y el aviso de cada salto.
 *
 * Args:
 *   periods: períodos del análisis, en horas [inicio, fin); los de días hábiles usan sus puntos medios.
 *
 * Returns:
 *   Los botones de horas punta, el de volver y una región que anuncia el salto.
 */
export function ClockJumps({ periods }: { periods?: Periodos }) {
  const jump = useClockJump();
  const peaks = peaksFor(periods);
  return (
    <div className="clock-jumps" role="group" aria-label="Ir a una hora punta">
      {peaks.map((p) => (
        <button
          key={p.label}
          type="button"
          className="peak-chip"
          aria-label={`${p.label} ${formatClock(p.t)}`}
          title={`Ir a la ${p.reason}, ${formatClock(p.t)}`}
          onClick={() => clock.jump(p.t, p.reason)}
        >
          {p.label} <span className="peak-time">{formatClock(p.t)}</span>
        </button>
      ))}
      {jump && (
        <button type="button" className="time-back" onClick={() => clock.undoJump()}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6 3.5 2.5 7 6 10.5M3 7h6.5a4 4 0 0 1 0 8H8" />
          </svg>
          Volver a <span className="mono">{formatClock(jump.from)}</span>
        </button>
      )}
      <p className="visually-hidden" aria-live="polite">
        {jump ? `Hora: ${formatClock(jump.to)}, ${jump.reason}` : ""}
      </p>
    </div>
  );
}

interface Props {
  profile: number[];
  /** Autos circulando en cada bin respecto del máximo del día. */
  traffic: number[];
  meanSpeed: number[];
  binS: number;
  /** Selector de escenario, junto al reloj, cuando hay resultado. */
  scenario?: ReactNode;
  /** Períodos del análisis, en horas [inicio, fin); los de días hábiles se dibujan como bandas. */
  periods?: Periodos;
  /** Interruptor para seguir la hoja, junto al botón de reproducir. */
  followToggle?: ReactNode;
}

/**
 * Línea de tiempo del día: reproducir, reloj, escenario, cinta del día, velocidad y atajos.
 *
 * Args:
 *   profile: velocidad de la red en cada bin, respecto del flujo libre.
 *   traffic: autos circulando en cada bin respecto del máximo del día.
 *   meanSpeed: velocidad media en vías principales por bin.
 *   binS: duración de cada bin en segundos.
 *   scenario: selector de escenario que va tras el reloj; se omite antes de simular.
 *   periods: períodos del análisis; los de días hábiles se dibujan como bandas en la cinta.
 *   followToggle: interruptor para seguir la hoja; se omite cuando no hay hoja que seguir.
 *
 * Returns:
 *   La barra de tiempo.
 */
export function Timeline({ profile, traffic, meanSpeed, binS, scenario, periods, followToggle }: Props) {
  const playing = useClockPlaying();
  const rate = useClockRate();
  const jump = useClockJump();
  // A ×1 se muestran segundos; a mayor velocidad basta un render por minuto simulado
  const t = useClockStep(rate === 1 ? 1 : 60);
  const bin = Math.floor(t / binS);
  const bands = periods
    ? weekdayPeriods(periods).map(([code, [h0, h1]]) => ({ label: shortPeriodLabel(code), h0, h1 }))
    : undefined;
  const peaks = peaksFor(periods);

  return (
    <section className="timeline" role="region" aria-label="Hora del día">
      <button
        type="button"
        className="play"
        onClick={() => clock.toggle()}
        aria-label={playing ? "Pausar" : "Reproducir"}
        title={playing ? "Pausar (barra espaciadora)" : "Reproducir (barra espaciadora)"}
      >
        {playing ? (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="3" y="2" width="3.5" height="12" rx="1" />
            <rect x="9.5" y="2" width="3.5" height="12" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 2.5v11a.8.8 0 0 0 1.2.7l9-5.5a.8.8 0 0 0 0-1.4l-9-5.5A.8.8 0 0 0 4 2.5z" />
          </svg>
        )}
      </button>
      {followToggle}
      <div className="clock" role="group" aria-label={`Hora actual: ${formatClock(t)}`}>
        <span className="clock-time">{formatClock(t, rate === 1)}</span>
        <span className="clock-sub">{`${meanSpeed[bin].toFixed(0)} km/h en vías`}</span>
      </div>
      {jump && (
        <button type="button" className="time-back" onClick={() => clock.undoJump()}>
          Volver a <span className="mono">{formatClock(jump.from)}</span>
        </button>
      )}
      {scenario}
      <div className="timeline-ribbon" title="Alto: autos circulando. Color: velocidad en las vías principales.">
        <DayRibbon
          values={profile}
          heights={traffic}
          t={t}
          height={26}
          axis
          onScrub={(value) => clock.setTime(value)}
          label="Autos circulando y velocidad de la red durante el día. Arrastra para cambiar la hora."
          bands={bands}
          peaks={peaks}
          onPeak={(time, reason) => clock.jump(time, reason)}
        />
      </div>
      <div className="rates" role="radiogroup" aria-label="Velocidad de reproducción">
        {RATES.map((r) => (
          <button
            key={r.value}
            type="button"
            role="radio"
            aria-checked={rate === r.value}
            className={rate === r.value ? "active" : undefined}
            onClick={() => clock.setRate(r.value)}
          >
            {r.label}
          </button>
        ))}
      </div>
      <ShortcutsHelp />
    </section>
  );
}
