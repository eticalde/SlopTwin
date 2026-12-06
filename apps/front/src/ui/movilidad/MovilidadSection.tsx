import { type ReactNode, useState } from "react";
import type { CapaMovilidad } from "../../movilidad";
import type { ProjectResult } from "../../project";
import { KpiCard } from "../KpiCard";
import { CongestionStrip } from "./CongestionStrip";
import { DelayBreakdown, type Ocupacion, personasHora } from "./DelayBreakdown";
import { binClock, decimal, formatClp, goToBin, integer, short } from "./format";
import { LocalStreets } from "./LocalStreets";
import { QueueList } from "./QueueList";

// Supuestos que quien mira puede cambiar: ninguna fuente oficial da la ocupación urbana.
const OCUPACION_INICIAL: Ocupacion = { personasPorAuto: 1, pasajerosPorBus: 40 };

type Vista = "desvio" | "colas" | "demora" | "duracion";

const VISTA_A_CAPA: Record<Vista, CapaMovilidad> = {
  desvio: "desvio",
  colas: "colas",
  demora: "buses",
  duracion: "duracion",
};

/** Bin en que los buses pierden más minutos sumando todos los recorridos; null si no pierden. */
function peakBusBin(recorridos: { min_por_bus: number[] }[]): number | null {
  if (!recorridos.length) return null;
  const total = recorridos[0].min_por_bus.map((_, b) => recorridos.reduce((sum, r) => sum + r.min_por_bus[b], 0));
  const peak = total.indexOf(Math.max(...total));
  return total[peak] > 0 ? peak : null;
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

interface Props {
  result: ProjectResult;
  /** Cambia la capa del mapa; con `tramo`, también centra el mapa en esa calle. */
  onCapa: (capa: CapaMovilidad | null, tramo?: string) => void;
}

/** Indicadores de movilidad del proyecto: tarjetas de resumen, capa del mapa y el detalle de cada uno. */
export function MovilidadSection({ result, onCapa }: Props) {
  const [ocupacion, setOcupacion] = useState(OCUPACION_INICIAL);
  const [vista, setVista] = useState<Vista | null>(null);
  const { desvio_local: desvio, colas, demora, duracion } = result.movilidad;
  const binS = result.overlay.bin_s;
  const calle = desvio.calles[0];
  const cola = colas.tramos[0];
  const congestion = duracion.tramos[0];
  const ph = personasHora(demora, ocupacion);
  const costo = formatClp(ph.total * demora.valor_tiempo_clp_h);
  const tope = Math.round(duracion.tope * 100);
  const subePct = calle && calle.autos_dia_hoy > 0 ? (100 * calle.autos_dia_agregados) / calle.autos_dia_hoy : null;
  const otrasCalles = desvio.calles_total - 1;
  const vistaATramo: Record<Vista, string | undefined> = {
    desvio: calle?.tramo,
    colas: cola?.id,
    demora: undefined,
    duracion: congestion?.id,
  };
  // Cada tarjeta cambia el mapa: su capa, la calle que nombra y, si su capa cambia con la hora, su peor momento.
  const choose = (next: Vista) => {
    const nextVista = vista === next ? null : next;
    setVista(nextVista);
    if (!nextVista) {
      onCapa(null);
      return;
    }
    const peak = nextVista === "colas" ? (cola?.bin_max ?? null) : nextVista === "demora" ? peakBusBin(demora.recorridos) : null;
    if (peak !== null) goToBin(peak, binS);
    onCapa(VISTA_A_CAPA[nextVista], vistaATramo[nextVista]);
  };
  const colaHoy = cola && cola.cola_max_base_m >= colas.metros_por_auto ? `hoy ${integer.format(cola.cola_max_base_m)} m` : "hoy no hay cola";

  return (
    <section className="movilidad">
      <p className="scenario-hint">
        Cómo cambia el día de quienes ya circulan cerca del proyecto. Cada tarjeta compara con hoy; elige una para ver el detalle y su
        capa en el mapa.
      </p>

      <div className="kpi-grid movilidad-grid">
        <SelectableCard label="calles de barrio" selected={vista === "desvio"} onSelect={() => choose("desvio")}>
          <KpiCard
            title="Autos nuevos en calles de barrio"
            status="info"
            value={!calle ? 0 : subePct !== null ? `+${integer.format(subePct)}` : `+${integer.format(calle.autos_dia_agregados)}`}
            unit={!calle ? "autos" : subePct !== null ? "% en la calle más afectada" : "autos al día"}
          >
            {calle ? (
              <>
                <strong>{calle.nombre}</strong> pasa de {integer.format(calle.autos_dia_hoy)} a{" "}
                {integer.format(calle.autos_dia_hoy + calle.autos_dia_agregados)} autos al día.
                {otrasCalles > 0 && ` Otras ${integer.format(otrasCalles)} calles de barrio reciben menos autos del proyecto.`}
              </>
            ) : (
              "Los autos del proyecto no pasan por calles de barrio."
            )}
          </KpiCard>
        </SelectableCard>
        <SelectableCard label="colas" selected={vista === "colas"} onSelect={() => choose("colas")}>
          <KpiCard title="La cola más larga" status="info" value={cola ? integer.format(cola.autos_max) : 0} unit="autos esperando">
            {cola ? (
              <>
                En <strong>{cola.nombre}</strong> a las {binClock(cola.bin_max, binS)}: una fila de {integer.format(cola.cola_max_m)} m por pista,{" "}
                {colaHoy}. {cola.pasa_al_cruce ? "Llega hasta el cruce anterior y lo bloquea." : `Cabe en su cuadra de ${integer.format(cola.cuadra_m)} m.`}
              </>
            ) : (
              "Ninguna calle recibe más autos de los que puede pasar."
            )}
          </KpiCard>
        </SelectableCard>
        <SelectableCard label="tiempo perdido" selected={vista === "demora"} onSelect={() => choose("demora")}>
          <KpiCard title="Tiempo que pierden quienes ya circulan" status="info" value={decimal.format(ph.total)} unit="horas al día">
            {ph.total > 0 ? (
              <>
                Suma del tiempo extra de todos los viajes en auto y bus. {integer.format((100 * ph.buses) / ph.total)} % lo pierden pasajeros de
                buses. Equivale a {costo.value} {costo.unit} al día.
              </>
            ) : (
              "Nadie que ya circula pierde tiempo con el proyecto."
            )}
          </KpiCard>
        </SelectableCard>
        <SelectableCard label="hora punta" selected={vista === "duracion"} onSelect={() => choose("duracion")}>
          <KpiCard
            title="Hora punta más larga"
            status="info"
            value={congestion ? `+${short.format(congestion.horas_con - congestion.horas_base)}` : "Igual"}
            unit={congestion ? "horas al día" : "que hoy"}
          >
            {congestion ? (
              <>
                <strong>{congestion.nombre}</strong> pasa de {short.format(congestion.horas_base)} a {short.format(congestion.horas_con)} horas
                al día casi llena: sobre el {tope} % de su capacidad, el límite del IMIV.
              </>
            ) : (
              "Ninguna calle pasa más tiempo casi llena."
            )}
          </KpiCard>
        </SelectableCard>
      </div>

      {vista === "desvio" && <LocalStreets desvio={desvio} />}
      {vista === "colas" && <QueueList colas={colas.tramos} metrosPorAuto={colas.metros_por_auto} binS={binS} onFocus={(id) => onCapa("colas", id)} />}
      {vista === "demora" && <DelayBreakdown demora={demora} ocupacion={ocupacion} onOcupacion={setOcupacion} />}
      {vista === "duracion" && <CongestionStrip duracion={duracion} />}
    </section>
  );
}
