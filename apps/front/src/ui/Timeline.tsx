import { clock, formatClock, useClockPlaying, useClockRate, useClockStep } from "../sim/clock";
import { DayRibbon } from "./DayRibbon";

const RATES = [
  { value: 1, label: "×1" },
  { value: 30, label: "×30" },
  { value: 60, label: "×60" },
  { value: 300, label: "×300" },
];

interface Props {
  profile: number[];
  /** Autos circulando en cada bin respecto del máximo del día. */
  traffic: number[];
  meanSpeed: number[];
  binS: number;
}

export function Timeline({ profile, traffic, meanSpeed, binS }: Props) {
  const playing = useClockPlaying();
  const rate = useClockRate();
  // A ×1 se muestran segundos; a mayor velocidad basta un render por minuto simulado
  const t = useClockStep(rate === 1 ? 1 : 60);
  const bin = Math.floor(t / binS);

  return (
    <section className="timeline panel" aria-label="Hora del día">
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
      <span className="clock-time" title={`${meanSpeed[bin].toFixed(0)} km/h en vías principales`}>
        {formatClock(t, rate === 1)}
      </span>
      <div className="timeline-ribbon" title="Alto: autos circulando. Color: velocidad en las vías principales.">
        <DayRibbon
          values={profile}
          heights={traffic}
          t={t}
          height={26}
          axis
          onScrub={(value) => clock.setTime(value)}
          label="Autos circulando y velocidad de la red durante el día. Arrastra para cambiar la hora."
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
    </section>
  );
}
