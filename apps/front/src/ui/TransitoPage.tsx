import { useState } from "react";
import { baseSituationFigures, type ProjectResult } from "../project";
import { clock } from "../sim/clock";
import { Gauge } from "./KpiCard";
import { integer, PERIOD_LABEL, signed } from "./ResultsPanel";
import { StatusTag } from "./status";
import { NEAR_LIMIT_SHARE, nearLimit, periodLabel, trafficReason, worstCostPeriod } from "./verdict";

const SECONDS_PER_HOUR = 3600;
// La escala de la barra de demora deja aire sobre el máximo, para que el límite no quede al borde.
const COST_SCALE_OVER_LIMIT = 1.6;
const PERCENT = 100;
const PERIOD_MIDPOINT_H = 0.5;
const IMIV_MIN_AUTO_PEAK = 20;

interface Props {
  result: ProjectResult;
  /** Abre el trámite del IMIV que le corresponde. */
  onTramite: () => void;
}

/**
 * Criterios de tránsito del DS 30: un panel con los dos criterios y los períodos detrás de un acordeón.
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

  const reasons: string[] = [];
  if (costFails) reasons.push(`la demora total sube más de ${costMax}\u00a0%`);
  if (satFails) {
    const n = m.periodos[satWorst].arcos_sobre_85.length;
    reasons.push(`${n === 1 ? "una cuadra queda" : `${n} cuadras quedan`} al límite de su capacidad`);
  }
  const base = baseSituationFigures(result.situacion_base, criterios);
  const baseFails = base !== null && !base.complies;
  const verdict = reasons.length
    ? `No cumple: ${reasons.join(" y ")}`
    : baseFails
      ? `No cumple: ${trafficReason(result)}`
      : "Cumple los dos criterios DS 30";

  const choose = (name: string) => {
    setPeriod(name);
    clock.jump((periodos[name][0] + PERIOD_MIDPOINT_H) * SECONDS_PER_HOUR, periodLabel(name));
  };

  const nearLimitLine = (
    <span className="crit-alborde">
      Al borde: queda a menos del {Math.round(NEAR_LIMIT_SHARE * 100)} % del límite; el resultado puede cambiar con mejores datos.
    </span>
  );

  return (
    <div className="transito-page">
      <div className="tabs" role="group" aria-label="Período que muestran las cifras y el mapa">
        {names.map((n) => (
          <button key={n} type="button" aria-pressed={n === shown} onClick={() => choose(n)}>
            {PERIOD_LABEL[n] ?? n}
          </button>
        ))}
      </div>
      <p className="verdict-line">{verdict}</p>
      <section className="crit-panel" aria-label="Criterios del DS 30">
        <div className="crit-row">
          <div className="crit-head">
            <h3>Demora total en la zona</h3>
            <StatusTag verdict={costFails ? "falla" : "cumple"} />
          </div>
          <p className="crit-value">
            {signed.format(p.costo_social_delta_pct)} <small>%</small>
          </p>
          <Gauge value={p.costo_social_delta_pct} max={costMax * COST_SCALE_OVER_LIMIT} limit={costMax} fails={p.costo_social_delta_pct > costMax} />
          <p className="crit-gauge-cap">Límite: {costMax} %</p>
          <p className="crit-note">
            El tiempo extra que suman todos los viajes de la zona con el proyecto, en la {periodLabel(shown)}. El máximo es{" "}
            {costMax} %.
          </p>
          {costNear && nearLimitLine}
        </div>
        <div className="crit-row">
          <div className="crit-head">
            <h3>Cuadras al límite</h3>
            <StatusTag verdict={satFails ? "falla" : "cumple"} />
          </div>
          <p className="crit-value">
            {p.arcos_sobre_85.length} <small>{p.arcos_sobre_85.length === 1 ? "cuadra" : "cuadras"}</small>
          </p>
          <Gauge value={p.saturacion_max * PERCENT} max={PERCENT} limit={tope} fails={p.arcos_sobre_85.length > 0} />
          <p className="crit-gauge-cap">Límite: {tope} % de capacidad</p>
          <p className="crit-note">
            Sobre el {tope} % de su capacidad.{" "}
            {streets.length
              ? `${streets.slice(0, 2).join(" y ")}${streets.length > 2 ? ` y ${streets.length - 2} más` : ""}. `
              : "Ninguna en este período. "}
            La más cargada queda al {integer.format(p.saturacion_max * PERCENT)} %.
          </p>
          {satNear && nearLimitLine}
        </div>
        {base && (
          <div className="crit-row">
            <div className="crit-head">
              <h3>Sobre la situación base</h3>
              <StatusTag verdict={base.complies ? "cumple" : "falla"} />
            </div>
            <p className="crit-note">
              Con los proyectos aprobados sumados, tu proyecto sube la demora total {signed.format(base.costPct)} % (máx. {costMax} %) y deja{" "}
              {base.atLimit} {base.atLimit === 1 ? "cuadra" : "cuadras"} al límite, en su peor período. Las cifras de arriba, el mapa y la página
              Barrio muestran tu proyecto sobre el tránsito de hoy.
            </p>
          </div>
        )}
      </section>
      <details className="disclosure period-compare">
        <summary>Comparar períodos</summary>
        <table className="period-compare-table">
          <thead>
            <tr>
              <th scope="col">Período</th>
              <th scope="col">Demora</th>
              <th scope="col">Cuadras al límite</th>
            </tr>
          </thead>
          <tbody>
            {names.map((n) => {
              const q = m.periodos[n];
              return (
                <tr key={n} className={n === shown ? "selected" : undefined}>
                  <td>
                    <button type="button" aria-pressed={n === shown} onClick={() => choose(n)}>
                      {PERIOD_LABEL[n] ?? n}
                    </button>
                  </td>
                  <td>
                    {signed.format(q.costo_social_delta_pct)} %
                    {n === worstCost.name && names.length > 1 && <small> peor</small>}
                  </td>
                  <td>
                    {q.arcos_sobre_85.length}
                    {n === satWorst && names.length > 1 && <small> peor</small>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </details>
      {m.viajes_auto_punta >= IMIV_MIN_AUTO_PEAK ? (
        <p className="imiv-line">
          Autos en su hora punta: {integer.format(m.viajes_auto_punta)} autos/h · IMIV {m.categoria_imiv.toLowerCase()} ·{" "}
          <button type="button" className="link" onClick={onTramite}>
            Ver el trámite ›
          </button>
        </p>
      ) : (
        <p className="imiv-line">Menos de 20 autos/h: no requiere IMIV.</p>
      )}
      <p className="page-footer">
        Zona: {integer.format(m.tramos_area)} cuadras alrededor del proyecto · Fuente: DS 30/2017 MTT, art. 3.6.11
      </p>
    </div>
  );
}
