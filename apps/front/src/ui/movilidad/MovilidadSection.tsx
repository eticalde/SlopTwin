import type { ReactNode } from "react";
import { type CapaMovilidad, colasPorAumento, type DesvioLocal, focosDeDemora, type Movilidad, type Ocupacion } from "../../movilidad";
import type { ProjectResult } from "../../project";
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

interface BarrioRowProps {
  id: CapaMovilidad;
  title: string;
  review: boolean;
  value: string;
  unit?: string;
  gauge?: ReactNode;
  note: ReactNode;
  empty: boolean;
  selected: boolean;
  onSelect: () => void;
  detail: ReactNode;
}

/** Fila de un indicador del barrio; una fila vacía es un div sin interacción. */
function BarrioRow({ id, title, review, value, unit, gauge, note, empty, selected, onSelect, detail }: BarrioRowProps) {
  const content = (
    <>
      <span className="barrio-row-head">
        <span className="barrio-row-title">{title}</span>
        {review && !empty && <span className="barrio-chip">Revisar</span>}
        {!empty && (
          <span className="barrio-chevron" aria-hidden="true">
            {selected ? "▾" : "▸"}
          </span>
        )}
      </span>
      <span className="barrio-row-value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {gauge}
      <span className="barrio-row-note">{note}</span>
    </>
  );
  return (
    <div className="barrio-row-wrap">
      {empty ? (
        <div className="barrio-row empty">{content}</div>
      ) : (
        <button
          type="button"
          className="barrio-row"
          aria-pressed={selected}
          aria-expanded={selected}
          aria-controls={`barrio-detail-${id}`}
          onClick={onSelect}
        >
          {content}
        </button>
      )}
      {!empty && selected && (
        <div id={`barrio-detail-${id}`} className="barrio-detail">
          {detail}
        </div>
      )}
    </div>
  );
}

/** Autos del proyecto por calles de barrio y velocidad en los corredores, en cada período. */
function PeriodIndicators({ result }: { result: ProjectResult }) {
  const periods = Object.keys(result.periodos);
  return (
    <details className="barrio-periods">
      <summary>Otros indicadores</summary>
      <div className="scenario-metrics">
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
    </details>
  );
}

interface Props {
  result: ProjectResult;
  ocupacion: Ocupacion;
  /** Lleva a donde se cambia la ocupación. */
  onChangeOcupacion: () => void;
  /** Capa del mapa elegida; su fila queda marcada y su detalle se ve debajo. */
  capa: CapaMovilidad | null;
  /** Cambia la capa del mapa; con `tramo`, también centra el mapa en esa calle. */
  onCapa: (capa: CapaMovilidad | null, tramo?: string) => void;
}

/**
 * Lo que cambia en el barrio: una frase, cuatro filas que eligen la capa del mapa y el detalle de la elegida.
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
  // Cada fila cambia el mapa: su capa, la calle que nombra y, si su capa cambia con la hora, su peor momento.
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
      <p className="barrio-caption">Elige una fila para ver el detalle y su capa en el mapa.</p>

      <div className="barrio-list">
        <BarrioRow
          id="desvio"
          title="Autos nuevos en calles de barrio"
          review={false}
          value={!calle ? "0" : subePct !== null ? `+${integer.format(subePct)} %` : `+${integer.format(calle.autos_dia_agregados)}`}
          unit={!calle ? "autos" : subePct !== null ? undefined : "autos al día"}
          gauge={
            calle ? (
              <BeforeAfter before={calle.autos_dia_hoy} after={calle.autos_dia_hoy + calle.autos_dia_agregados} unit="autos al día" format={integer.format} />
            ) : undefined
          }
          note={
            calle ? (
              <>
                En <strong>{calle.nombre}</strong>, que pasa de {integer.format(calle.autos_dia_hoy)} a{" "}
                {integer.format(calle.autos_dia_hoy + calle.autos_dia_agregados)} autos al día.
                {otrasCalles > 0 && ` Otras ${integer.format(otrasCalles)} calles de barrio reciben menos autos del proyecto.`}
              </>
            ) : (
              "Los autos del proyecto no pasan por calles de barrio."
            )
          }
          empty={!calle}
          selected={vista === "desvio"}
          onSelect={() => choose("desvio")}
          detail={<LocalStreets desvio={desvio} />}
        />
        <BarrioRow
          id="colas"
          title="La cola que más crece"
          review={Boolean(cola?.pasa_al_cruce)}
          value={cola ? integer.format(cola.autos_max) : "0"}
          unit="autos esperando"
          gauge={cola ? <BeforeAfter before={cola.cola_max_base_m} after={cola.cola_max_m} unit="m" format={integer.format} /> : undefined}
          note={
            cola ? (
              <>
                En <strong>{cola.nombre}</strong> a las {binClock(cola.bin_max, binS)}
                {cola.autos_en_tramo !== undefined && `, ${integer.format(cola.autos_en_tramo)} en su cuadra`}: una fila de {integer.format(cola.cola_max_m)} m por pista,{" "}
                {colaHoy}. {cola.pasa_al_cruce ? "Llega hasta el cruce anterior y lo bloquea." : `Cabe en su cuadra de ${integer.format(cola.cuadra_m)} m.`}
              </>
            ) : (
              "Ninguna calle recibe más autos de los que puede pasar."
            )
          }
          empty={!cola}
          selected={vista === "colas"}
          onSelect={() => choose("colas")}
          detail={<QueueList colas={colas.tramos} metrosPorAuto={colas.metros_por_auto} binS={binS} onFocus={(id) => onCapa("colas", id)} />}
        />
        <BarrioRow
          id="demora"
          title="Tiempo que pierden quienes ya circulan"
          review={false}
          value={decimal.format(ph.total)}
          unit="horas al día"
          note={
            ph.total > 0 ? (
              <>
                Suma del tiempo extra de todos los viajes en auto y bus. {integer.format((100 * ph.buses) / ph.total)} % lo pierden pasajeros de buses. Equivale a{" "}
                {formatPesos(ph.total * demora.valor_tiempo_clp_h)} al día.
              </>
            ) : (
              "Nadie que ya circula pierde tiempo con el proyecto."
            )
          }
          empty={ph.total <= 0}
          selected={vista === "demora"}
          onSelect={() => choose("demora")}
          detail={<DelayBreakdown demora={demora} ocupacion={ocupacion} onChangeOcupacion={onChangeOcupacion} />}
        />
        <BarrioRow
          id="duracion"
          title="Hora punta más larga"
          review={peakLonger}
          value={congestion ? `+${short.format(congestion.horas_con - congestion.horas_base)}` : "0"}
          unit={congestion ? "horas al día" : "horas más"}
          gauge={
            congestion ? (
              <BeforeAfter before={congestion.horas_base} after={congestion.horas_con} unit="horas" format={short.format} />
            ) : undefined
          }
          note={
            congestion ? (
              <>
                <strong>{congestion.nombre}</strong> pasa de {short.format(congestion.horas_base)} a {short.format(congestion.horas_con)} horas al día casi llena: sobre el {tope} % de su capacidad, el límite del IMIV.
              </>
            ) : (
              "Igual que hoy: ninguna calle pasa más tiempo casi llena."
            )
          }
          empty={!congestion}
          selected={vista === "duracion"}
          onSelect={() => choose("duracion")}
          detail={<CongestionStrip duracion={duracion} />}
        />
      </div>

      <PeriodIndicators result={result} />
    </section>
  );
}
