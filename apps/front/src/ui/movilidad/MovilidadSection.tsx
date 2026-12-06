import { useState } from "react";
import type { CapaMovilidad } from "../../movilidad";
import type { ProjectResult } from "../../project";
import { KpiCard } from "../KpiCard";
import { CongestionStrip } from "./CongestionStrip";
import { DelayBreakdown, type Ocupacion, personasHora } from "./DelayBreakdown";
import { binClock, decimal, formatClp, integer } from "./format";
import { LocalStreets } from "./LocalStreets";
import { QueueList } from "./QueueList";

// Supuestos que quien mira puede cambiar: ninguna fuente oficial da la ocupación urbana.
const OCUPACION_INICIAL: Ocupacion = { personasPorAuto: 1, pasajerosPorBus: 40 };

const CAPAS: { id: CapaMovilidad | null; label: string }[] = [
  { id: null, label: "Velocidad" },
  { id: "desvio", label: "Calles locales" },
  { id: "colas", label: "Colas" },
  { id: "buses", label: "Buses" },
];

interface Props {
  result: ProjectResult;
  capa: CapaMovilidad | null;
  onCapa: (capa: CapaMovilidad | null) => void;
}

/** Indicadores de movilidad del proyecto: tarjetas de resumen, capa del mapa y el detalle de cada uno. */
export function MovilidadSection({ result, capa, onCapa }: Props) {
  const [ocupacion, setOcupacion] = useState(OCUPACION_INICIAL);
  const { desvio_local: desvio, colas, demora, duracion } = result.movilidad;
  const binS = result.overlay.bin_s;
  const calle = desvio.calles[0];
  const cola = colas.tramos[0];
  const congestion = duracion.tramos[0];
  const ph = personasHora(demora, ocupacion);
  const costo = formatClp(ph.total * demora.valor_tiempo_clp_h);
  const tope = Math.round(duracion.tope * 100);

  return (
    <section className="evaluation-section movilidad">
      <h3>Movilidad</h3>
      <p className="scenario-hint">Qué cambia para los que ya circulan: calles locales, colas, demora y duración de la punta.</p>
      <div className="map-view">
        <span id="capa-label">Capa del mapa</span>
        <div className="segmented" role="radiogroup" aria-labelledby="capa-label">
          {CAPAS.map((c) => (
            <button key={c.label} type="button" role="radio" aria-checked={capa === c.id} onClick={() => onCapa(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="kpi-grid">
        <KpiCard title="Calles locales con autos del proyecto" status="info" value={desvio.calles_total} unit="calles">
          {calle ? (
            <>
              La más cargada es <strong>{calle.nombre}</strong>: {integer.format(calle.autos_dia_hoy)} autos al día hoy, más{" "}
              {integer.format(calle.autos_dia_agregados)} del proyecto.
            </>
          ) : (
            "Ningún auto del proyecto pasa por calles locales."
          )}
        </KpiCard>
        <KpiCard title="Cola más larga" status="info" value={cola ? integer.format(cola.cola_max_m) : 0} unit="m">
          {cola ? (
            <>
              En <strong>{cola.nombre}</strong> a las {binClock(cola.bin_max, binS)}.{" "}
              {cola.pasa_al_cruce ? "Pasa al cruce anterior." : `Cabe en su cuadra de ${integer.format(cola.cuadra_m)} m.`}
            </>
          ) : (
            "Ningún tramo recibe más autos de los que puede pasar."
          )}
        </KpiCard>
        <KpiCard title="Demora de los que ya circulan" status="info" value={costo.value} unit={`${costo.unit} al día`}>
          {decimal.format(ph.total)} personas·h al día
          {ph.total > 0 && <>, {integer.format((100 * ph.buses) / ph.total)} % en buses</>}.
        </KpiCard>
        <KpiCard
          title={`Horas sobre ${tope} %`}
          status="info"
          value={congestion ? `+${decimal.format(congestion.horas_con - congestion.horas_base)}` : 0}
          unit="h al día"
        >
          {congestion ? (
            <>
              <strong>{congestion.nombre}</strong> pasa de {decimal.format(congestion.horas_base)} a {decimal.format(congestion.horas_con)} h
              sobre {tope} % de saturación.
            </>
          ) : (
            `Ningún tramo pasa más horas sobre ${tope} %.`
          )}
        </KpiCard>
      </div>

      <LocalStreets desvio={desvio} />
      <QueueList colas={colas.tramos} metrosPorAuto={colas.metros_por_auto} binS={binS} onShow={() => onCapa("colas")} />
      <DelayBreakdown demora={demora} ocupacion={ocupacion} onOcupacion={setOcupacion} />
      <CongestionStrip duracion={duracion} />
    </section>
  );
}
