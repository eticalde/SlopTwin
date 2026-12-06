import type { ReactNode } from "react";
import { type CapaMovilidad, colasPorAumento, type DesvioLocal, focosDeDemora, type Movilidad, type Ocupacion } from "../../movilidad";
import type { ProjectResult } from "../../project";
import { KpiCard } from "../KpiCard";
import { PERIOD_LABEL } from "../ResultsPanel";
import { BeforeAfter } from "./BeforeAfter";
import { CongestionStrip } from "./CongestionStrip";
import { DelayBreakdown, personasHora } from "./DelayBreakdown";
import { binClock, decimal, formatPesos, goToBin, integer, short } from "./format";
import { LocalStreets } from "./LocalStreets";
import { QueueList } from "./QueueList";

// Una calle pasa a «Revisar» si queda más horas casi llena que hoy; la referencia es la duración de hoy que entrega el modelo.
const PEAK_GROWTH_TO_REVIEW_H = 0;

/**
 * Calles de barrio sin la calle de acceso del proyecto, que es por donde tiene que entrar.
 *
 * Args:
 *   desvio: autos nuevos en calles de barrio, como los entrega el modelo.
 *   acceso: nombre de la calle de acceso.
 *
 * Returns:
 *   El mismo indicador sin la calle de acceso.
 */
export function barrioStreets(desvio: DesvioLocal, acceso: string): DesvioLocal {
  const calles = desvio.calles.filter((c) => c.nombre !== acceso);
  return { ...desvio, calles, calles_total: desvio.calles_total - (desvio.calles.length - calles.length) };
}

/** Lo que el barrio tiene para revisar y la frase que lo resume. */
export interface BarrioReading {
  /** Puntos que pasan una referencia del modelo; el barrio no tiene límite legal. */
  toReview: number;
  /** Frase corta para el resumen. */
  headline: string;
  /** Frase que abre la página del barrio. */
  sentence: string;
}

function longerPeak(movilidad: Movilidad) {
  const tramo = movilidad.duracion.tramos[0];
  return tramo && tramo.horas_con - tramo.horas_base > PEAK_GROWTH_TO_REVIEW_H ? tramo : undefined;
}

/**
 * Lectura del barrio: una cola que llega al cruce anterior o una hora punta más larga que hoy son puntos a revisar.
 *
 * Args:
 *   movilidad: indicadores de movilidad del modelo.
 *   ocupacion: personas por auto y pasajeros por bus.
 *   binS: segundos de cada intervalo, para dar la hora de la cola.
 *
 * Returns:
 *   Cuántos puntos revisar y las frases que los resumen.
 */
export function readBarrio(movilidad: Movilidad, ocupacion: Ocupacion, binS: number): BarrioReading {
  const cola = colasPorAumento(movilidad.colas.tramos)[0];
  const blocks = cola?.pasa_al_cruce ? cola : undefined;
  const peak = longerPeak(movilidad);
  const lost = personasHora(movilidad.demora, ocupacion).total;
  const lostText = `${decimal.format(lost)} horas al día perdidas por quienes ya circulan`;
  const queueText = blocks
    ? `Cola de ${integer.format(blocks.autos_max)} autos en ${blocks.nombre} a las ${binClock(blocks.bin_max, binS)}: llega al cruce anterior`
    : null;
  const peakText = peak ? `${peak.nombre} pasa ${short.format(peak.horas_con - peak.horas_base)} horas más casi llena` : null;
  const toReview = [queueText, peakText].filter(Boolean).length;
  const headline = queueText ?? peakText ?? `${lostText[0].toUpperCase()}${lostText.slice(1)}`;
  const sentence = toReview
    ? `${[queueText, peakText].filter(Boolean).join("; ")}. El resto del día cambia poco: ${lostText}.`
    : `Ninguna cola llega al cruce anterior ni alarga la hora punta. ${lostText[0].toUpperCase()}${lostText.slice(1)}.`;
  return { toReview, headline, sentence };
}

interface SelectableProps {
  label: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}

/** Tarjeta que también elige qué detalle se ve debajo y qué capa muestra el mapa; un botón la cubre entera. */
function SelectableCard({ label, selected, onSelect, children }: SelectableProps) {
  return (
    <div className={selected ? "kpi-select selected" : "kpi-select"}>
      {children}
      <button type="button" aria-pressed={selected} aria-label={`Ver ${label} en el mapa y en detalle`} onClick={onSelect} />
      <span className={selected ? "kpi-select-tag" : "kpi-select-cue"} aria-hidden="true">
        {selected ? "En el mapa y abajo" : "Ver detalle"}
      </span>
    </div>
  );
}

/** Una tarjeta sin nada que mostrar no abre un detalle vacío. */
function MaybeSelectable({ empty, children, ...props }: SelectableProps & { empty: boolean }) {
  return empty ? <div className="kpi-select empty">{children}</div> : <SelectableCard {...props}>{children}</SelectableCard>;
}

/** Autos del proyecto por calles de barrio y velocidad en los corredores, en cada período. */
function PeriodIndicators({ result }: { result: ProjectResult }) {
  const periods = Object.keys(result.periodos);
  return (
    <div className="scenario-metrics barrio-periods">
      <table>
        <thead>
          <tr>
            <th scope="col">Otros indicadores</th>
            {periods.map((p) => (
              <th key={p} scope="col">
                {PERIOD_LABEL[p] ?? p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Autos del proyecto por calles de barrio</th>
            {periods.map((p) => (
              <td key={p}>{decimal.format(result.metricas.periodos[p].pct_local)} %</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Velocidad en Independencia y Vespucio</th>
            {periods.map((p) => {
              const v = result.metricas.periodos[p].vel_corredores;
              return (
                <td key={p}>
                  {v.con_proyecto === null ? "—" : `${integer.format(v.con_proyecto)} km/h`}
                  {v.base !== null && v.con_proyecto !== null && (
                    <small>{Math.round(v.base) === Math.round(v.con_proyecto) ? "igual" : `antes ${integer.format(v.base)}`}</small>
                  )}
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

interface Props {
  result: ProjectResult;
  ocupacion: Ocupacion;
  /** Lleva a donde se cambia la ocupación. */
  onChangeOcupacion: () => void;
  /** Capa del mapa elegida; su tarjeta queda marcada y su detalle se ve debajo. */
  capa: CapaMovilidad | null;
  /** Cambia la capa del mapa; con `tramo`, también centra el mapa en esa calle. */
  onCapa: (capa: CapaMovilidad | null, tramo?: string) => void;
}

/**
 * Lo que cambia en el barrio: una frase, cuatro tarjetas que eligen la capa del mapa y el detalle de la elegida.
 *
 * Args:
 *   props: resultado, ocupación, capa elegida y cómo cambiarla.
 *
 * Returns:
 *   La página del barrio.
 */
export function MovilidadSection({ result, ocupacion, onChangeOcupacion, capa: vista, onCapa }: Props) {
  const { colas, demora, duracion } = result.movilidad;
  const desvio = barrioStreets(result.movilidad.desvio_local, result.caracteristicas.acceso);
  const binS = result.overlay.bin_s;
  const calle = desvio.calles[0];
  const cola = colasPorAumento(colas.tramos)[0];
  const congestion = duracion.tramos[0];
  const ph = personasHora(demora, ocupacion);
  const tope = Math.round(duracion.tope * 100);
  const subePct = calle && calle.autos_dia_hoy > 0 ? (100 * calle.autos_dia_agregados) / calle.autos_dia_hoy : null;
  const otrasCalles = desvio.calles_total - 1;
  const reading = readBarrio(result.movilidad, ocupacion, binS);
  const vistaATramo: Record<CapaMovilidad, string | undefined> = {
    desvio: calle?.tramo,
    colas: cola?.id,
    demora: focosDeDemora(demora, ocupacion)[0]?.id,
    duracion: congestion?.id,
  };
  // Cada tarjeta cambia el mapa: su capa, la calle que nombra y, si su capa cambia con la hora, su peor momento.
  const choose = (next: CapaMovilidad) => {
    if (vista === next) {
      onCapa(null);
      return;
    }
    if (next === "colas" && cola) goToBin(cola.bin_max, binS, `peor cola, en ${cola.nombre}`);
    onCapa(next, vistaATramo[next]);
  };
  const colaHoy = cola && cola.cola_max_base_m >= colas.metros_por_auto ? `hoy ${integer.format(cola.cola_max_base_m)} m` : "hoy no hay cola";
  const peakLonger = Boolean(longerPeak(result.movilidad));

  return (
    <section className="movilidad">
      <p className="page-lead">{reading.sentence}</p>
      <p className="scenario-hint">Cada tarjeta compara con hoy; elige una para ver su detalle y su capa en el mapa.</p>

      <div className="kpi-grid movilidad-grid">
        <MaybeSelectable empty={!calle} label="calles de barrio" selected={vista === "desvio"} onSelect={() => choose("desvio")}>
          <KpiCard
            title="Autos nuevos en calles de barrio"
            status="info"
            value={!calle ? 0 : subePct !== null ? `+${integer.format(subePct)} %` : `+${integer.format(calle.autos_dia_agregados)}`}
            unit={!calle ? "autos" : subePct !== null ? undefined : "autos al día"}
            gauge={
              calle ? (
                <BeforeAfter
                  before={calle.autos_dia_hoy}
                  after={calle.autos_dia_hoy + calle.autos_dia_agregados}
                  unit="autos al día"
                  format={integer.format}
                />
              ) : undefined
            }
          >
            {calle ? (
              <>
                En <strong>{calle.nombre}</strong>, que pasa de {integer.format(calle.autos_dia_hoy)} a{" "}
                {integer.format(calle.autos_dia_hoy + calle.autos_dia_agregados)} autos al día.
                {otrasCalles > 0 && ` Otras ${integer.format(otrasCalles)} calles de barrio reciben menos autos del proyecto.`}
              </>
            ) : (
              "Los autos del proyecto no pasan por calles de barrio."
            )}
          </KpiCard>
        </MaybeSelectable>
        <MaybeSelectable empty={!cola} label="colas" selected={vista === "colas"} onSelect={() => choose("colas")}>
          <KpiCard
            title="La cola que más crece"
            status={cola?.pasa_al_cruce ? "review" : "info"}
            value={cola ? integer.format(cola.autos_max) : 0}
            unit="autos esperando"
            gauge={cola ? <BeforeAfter before={cola.cola_max_base_m} after={cola.cola_max_m} unit="m" format={integer.format} /> : undefined}
          >
            {cola ? (
              <>
                En <strong>{cola.nombre}</strong> a las {binClock(cola.bin_max, binS)}
                {cola.autos_en_tramo !== undefined && `, ${integer.format(cola.autos_en_tramo)} en su cuadra`}: una fila de {integer.format(cola.cola_max_m)} m por pista,{" "}
                {colaHoy}. {cola.pasa_al_cruce ? "Llega hasta el cruce anterior y lo bloquea." : `Cabe en su cuadra de ${integer.format(cola.cuadra_m)} m.`}
              </>
            ) : (
              "Ninguna calle recibe más autos de los que puede pasar."
            )}
          </KpiCard>
        </MaybeSelectable>
        <MaybeSelectable empty={ph.total <= 0} label="tiempo perdido" selected={vista === "demora"} onSelect={() => choose("demora")}>
          <KpiCard title="Tiempo que pierden quienes ya circulan" status="info" value={decimal.format(ph.total)} unit="horas al día">
            {ph.total > 0 ? (
              <>
                Suma del tiempo extra de todos los viajes en auto y bus. {integer.format((100 * ph.buses) / ph.total)} % lo pierden pasajeros de
                buses. Equivale a {formatPesos(ph.total * demora.valor_tiempo_clp_h)} al día.
              </>
            ) : (
              "Nadie que ya circula pierde tiempo con el proyecto."
            )}
          </KpiCard>
        </MaybeSelectable>
        <MaybeSelectable empty={!congestion} label="hora punta" selected={vista === "duracion"} onSelect={() => choose("duracion")}>
          <KpiCard
            title="Hora punta más larga"
            status={peakLonger ? "review" : "info"}
            value={congestion ? `+${short.format(congestion.horas_con - congestion.horas_base)}` : "0"}
            unit={congestion ? "horas al día" : "horas más"}
            gauge={
              congestion ? (
                <BeforeAfter
                  before={congestion.horas_base}
                  after={congestion.horas_con}
                  unit="horas"
                  format={short.format}
                />
              ) : undefined
            }
          >
            {congestion ? (
              <>
                <strong>{congestion.nombre}</strong> pasa de {short.format(congestion.horas_base)} a {short.format(congestion.horas_con)} horas
                al día casi llena: sobre el {tope} % de su capacidad, el límite del IMIV.
              </>
            ) : (
              "Igual que hoy: ninguna calle pasa más tiempo casi llena."
            )}
          </KpiCard>
        </MaybeSelectable>
      </div>

      {vista === "desvio" && <LocalStreets desvio={desvio} />}
      {vista === "colas" && <QueueList colas={colas.tramos} metrosPorAuto={colas.metros_por_auto} binS={binS} onFocus={(id) => onCapa("colas", id)} />}
      {vista === "demora" && <DelayBreakdown demora={demora} ocupacion={ocupacion} onChangeOcupacion={onChangeOcupacion} />}
      {vista === "duracion" && <CongestionStrip duracion={duracion} />}

      <PeriodIndicators result={result} />
    </section>
  );
}
