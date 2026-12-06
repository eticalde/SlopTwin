import { useState } from "react";
import type { ProjectResult } from "../project";
import { clock } from "../sim/clock";
import { Gauge, KpiCard } from "./KpiCard";
import { integer, PERIOD_LABEL, signed } from "./ResultsPanel";
import { NEAR_LIMIT_SHARE, nearLimit, periodLabel, worstCostPeriod } from "./verdict";

const SECONDS_PER_HOUR = 3600;
// La escala de la barra de demora deja aire sobre el máximo, para que el límite no quede al borde.
const COST_SCALE_OVER_LIMIT = 1.6;
const SATURATION_SCALE_PCT = 110;
const PERCENT = 100;
// Al elegir un período el reloj va a la mitad de su primera hora.
const PERIOD_MIDPOINT_H = 0.5;

interface PeriodValue {
  name: string;
  text: string;
  /** Parte de la barra, de 0 a 1. */
  share: number;
  bad: boolean;
}

/** Valor de un criterio en cada período, con el período elegido marcado. */
function PeriodValues({ values, selected, worst }: { values: PeriodValue[]; selected: string; worst: string }) {
  return (
    <ul className="period-values" aria-label="Por período">
      {values.map((v) => (
        <li key={v.name} className={v.name === selected ? "selected" : undefined}>
          <span className="period-values-name">
            {PERIOD_LABEL[v.name] ?? v.name}
            {v.name === worst && values.length > 1 && <small> peor</small>}
          </span>
          <span className="period-values-bar" aria-hidden="true">
            <span className={v.bad ? "over" : undefined} style={{ width: `${Math.max(2, Math.min(1, v.share) * PERCENT)}%` }} />
          </span>
          <span className={v.bad ? "period-values-num bad" : "period-values-num"}>{v.text}</span>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  result: ProjectResult;
  /** Abre el trámite del IMIV que le corresponde. */
  onTramite: () => void;
}

/**
 * Criterios de tránsito del DS 30, con un valor por período; elegir un período lleva el reloj a él.
 *
 * Args:
 *   result: el resultado de la simulación.
 *   onTramite: abre el trámite del IMIV.
 *
 * Returns:
 *   La página de tránsito.
 */
export function TransitoPage({ result, onTramite }: Props) {
  const { periodos, criterios, metricas: m } = result;
  const names = Object.keys(periodos);
  const worstCost = worstCostPeriod(result);
  const [period, setPeriod] = useState(worstCost.name);
  const shown = m.periodos[period] ? period : worstCost.name;
  const p = m.periodos[shown];
  const tope = Math.round(criterios.saturacion_max * PERCENT);
  const costMax = criterios.costo_social_max_pct;
  const costFails = names.some((n) => m.periodos[n].costo_social_delta_pct > costMax);
  const satFails = names.some((n) => m.periodos[n].arcos_sobre_85.length > 0);
  const satScore = (n: string) => m.periodos[n].arcos_sobre_85.length * PERCENT + m.periodos[n].saturacion_max;
  const satWorst = names.reduce((a, b) => (satScore(b) > satScore(a) ? b : a), names[0]);
  const streets = [...new Set(p.arcos_sobre_85.map((f) => f.nombre).filter(Boolean))];
  const costNear = nearLimit(p.costo_social_delta_pct, costMax);
  const satNear = nearLimit(p.saturacion_max, criterios.saturacion_max);
  const nearLimitLine = (
    <span className="near-limit">
      Al borde: queda a menos del {Math.round(NEAR_LIMIT_SHARE * 100)} % del límite; el resultado puede cambiar con mejores datos.
    </span>
  );
  const choose = (name: string) => {
    setPeriod(name);
    clock.jump((periodos[name][0] + PERIOD_MIDPOINT_H) * SECONDS_PER_HOUR, periodLabel(name));
  };

  return (
    <>
      <div className="period-chips" role="group" aria-label="Período que muestran las tarjetas y el mapa">
        {names.map((n) => (
          <button key={n} type="button" aria-pressed={n === shown} onClick={() => choose(n)}>
            {PERIOD_LABEL[n] ?? n}
          </button>
        ))}
      </div>
      <div className="kpi-grid kpi-criteria">
        <KpiCard
          title="Demora total en la zona"
          status={costFails ? "fail" : "ok"}
          value={signed.format(p.costo_social_delta_pct)}
          unit="%"
          gauge={<Gauge value={p.costo_social_delta_pct} max={costMax * COST_SCALE_OVER_LIMIT} limit={costMax} />}
          detail={
            <PeriodValues
              selected={shown}
              worst={worstCost.name}
              values={names.map((n) => {
                const v = m.periodos[n].costo_social_delta_pct;
                return { name: n, text: `${signed.format(v)} %`, share: v / (costMax * COST_SCALE_OVER_LIMIT), bad: v > costMax };
              })}
            />
          }
        >
          El tiempo extra que suman todos los viajes de la zona con el proyecto, en la {periodLabel(shown)}. El máximo es {costMax} %.{" "}
          {costNear && nearLimitLine}
        </KpiCard>
        <KpiCard
          title="Cuadras al límite"
          status={satFails ? "fail" : "ok"}
          value={p.arcos_sobre_85.length}
          unit={p.arcos_sobre_85.length === 1 ? "cuadra" : "cuadras"}
          gauge={<Gauge value={p.saturacion_max * PERCENT} max={SATURATION_SCALE_PCT} limit={tope} />}
          detail={
            <PeriodValues
              selected={shown}
              worst={satWorst}
              values={names.map((n) => {
                const q = m.periodos[n];
                return {
                  name: n,
                  text: `${q.arcos_sobre_85.length} · ${integer.format(q.saturacion_max * PERCENT)} %`,
                  share: (q.saturacion_max * PERCENT) / SATURATION_SCALE_PCT,
                  bad: q.arcos_sobre_85.length > 0,
                };
              })}
            />
          }
        >
          Sobre el {tope} % de su capacidad.{" "}
          {streets.length
            ? `${streets.slice(0, 2).join(" y ")}${streets.length > 2 ? ` y ${streets.length - 2} más` : ""}. `
            : "Ninguna en este período. "}
          La más cargada queda al {integer.format(p.saturacion_max * PERCENT)} %.{" "}
          {satNear && nearLimitLine}
        </KpiCard>
      </div>
      <div className="kpi-grid kpi-criteria">
        <KpiCard title="Autos del proyecto en su hora punta" status="info" value={integer.format(m.viajes_auto_punta)} unit="autos/h">
          {m.viajes_auto_punta >= 20 ? (
            <>
              Le corresponde un <strong>IMIV {m.categoria_imiv.toLowerCase()}</strong>.{" "}
              <button type="button" className="link" onClick={onTramite}>
                Ver el trámite ›
              </button>
            </>
          ) : (
            "Menos de 20 autos por hora: no requiere IMIV."
          )}
        </KpiCard>
      </div>
      <p className="page-note">Zona estudiada: {integer.format(m.tramos_area)} cuadras alrededor del proyecto.</p>
      <p className="rule-source">Fuente: DS 30/2017 MTT, art. 3.6.11 (costo social de la red y saturación de tramos)</p>
    </>
  );
}
