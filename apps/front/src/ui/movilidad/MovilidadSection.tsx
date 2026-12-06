import { type ReactNode, useState } from "react";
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

type Vista = "desvio" | "colas" | "demora" | "duracion";

// La duración se lee sobre la capa de velocidad; las demás tienen su propia capa.
const VISTA_A_CAPA: Record<Vista, CapaMovilidad | null> = {
  desvio: "desvio",
  colas: "colas",
  demora: "buses",
  duracion: null,
};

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
      {selected && (
        <span className="kpi-select-tag" aria-hidden="true">
          En el mapa y abajo
        </span>
      )}
    </div>
  );
}

interface Props {
  result: ProjectResult;
  onCapa: (capa: CapaMovilidad | null) => void;
}

/** Indicadores de movilidad del proyecto: tarjetas de resumen, capa del mapa y el detalle de cada uno. */
export function MovilidadSection({ result, onCapa }: Props) {
  const [ocupacion, setOcupacion] = useState(OCUPACION_INICIAL);
  const [vista, setVista] = useState<Vista | null>(null);
  const choose = (next: Vista) => {
    const nextVista = vista === next ? null : next;
    setVista(nextVista);
    onCapa(nextVista ? VISTA_A_CAPA[nextVista] : null);
  };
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
      <p className="scenario-hint">
        Qué cambia para los que ya circulan. Elige una tarjeta para ver su detalle y su capa en el mapa; otro clic vuelve a la velocidad.
      </p>

      <div className="kpi-grid">
        <SelectableCard label="calles locales" selected={vista === "desvio"} onSelect={() => choose("desvio")}>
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
        </SelectableCard>
        <SelectableCard label="colas" selected={vista === "colas"} onSelect={() => choose("colas")}>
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
        </SelectableCard>
        <SelectableCard label="demora" selected={vista === "demora"} onSelect={() => choose("demora")}>
          <KpiCard title="Demora de los que ya circulan" status="info" value={costo.value} unit={`${costo.unit} al día`}>
            {decimal.format(ph.total)} personas·h al día
            {ph.total > 0 && <>, {integer.format((100 * ph.buses) / ph.total)} % en buses</>}.
          </KpiCard>
        </SelectableCard>
        <SelectableCard label="duración de la congestión" selected={vista === "duracion"} onSelect={() => choose("duracion")}>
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
        </SelectableCard>
      </div>

      {vista === "desvio" && <LocalStreets desvio={desvio} />}
      {vista === "colas" && <QueueList colas={colas.tramos} metrosPorAuto={colas.metros_por_auto} binS={binS} />}
      {vista === "demora" && <DelayBreakdown demora={demora} ocupacion={ocupacion} onOcupacion={setOcupacion} />}
      {vista === "duracion" && <CongestionStrip duracion={duracion} />}
    </section>
  );
}
