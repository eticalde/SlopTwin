import type { Demora } from "../../movilidad";
import { COLORS } from "../../scale";
import { decimal, formatClp, integer } from "./format";

const MAX_ROUTES = 5;

export interface Ocupacion {
  personasPorAuto: number;
  pasajerosPorBus: number;
}

/** Personas·h perdidas por los que ya circulan en auto y en bus, con la ocupación que fija quien mira. */
export function personasHora(demora: Demora, ocupacion: Ocupacion) {
  const autos = demora.autos_veh_h.dia * ocupacion.personasPorAuto;
  const buses = demora.buses_bus_h.dia * ocupacion.pasajerosPorBus;
  return { autos, buses, total: autos + buses };
}

interface Props {
  demora: Demora;
  ocupacion: Ocupacion;
  onOcupacion: (ocupacion: Ocupacion) => void;
}

function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="movilidad-input">
      {label}
      <input
        type="number"
        min={0}
        step={step}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v) && v >= 0) onChange(v);
        }}
      />
    </label>
  );
}

/** Quién paga la demora: personas en auto contra pasajeros de buses, en horas y en pesos, y los recorridos más afectados. */
export function DelayBreakdown({ demora, ocupacion, onOcupacion }: Props) {
  const ph = personasHora(demora, ocupacion);
  const shareBus = ph.total > 0 ? ph.buses / ph.total : 0;
  const clp = (h: number) => {
    const { value, unit } = formatClp(h * demora.valor_tiempo_clp_h);
    return `${value} ${unit}`;
  };
  const routes = demora.recorridos.slice(0, MAX_ROUTES);
  return (
    <div className="movilidad-block">
      <h4>Quién pierde el tiempo</h4>
      <div className="bar-track tall" aria-hidden="true">
        <span style={{ width: `${shareBus * 100}%`, background: COLORS.azulProfundo }} />
        <span style={{ width: `${(1 - shareBus) * 100}%`, background: COLORS.fluido }} />
      </div>
      <dl className="movilidad-split">
        <div>
          <dt>
            <span className="chip" style={{ background: COLORS.azulProfundo }} /> Pasajeros de buses
          </dt>
          <dd>
            {decimal.format(ph.buses)} horas · {clp(ph.buses)}
          </dd>
        </div>
        <div>
          <dt>
            <span className="chip" style={{ background: COLORS.fluido }} /> Personas en auto
          </dt>
          <dd>
            {decimal.format(ph.autos)} horas · {clp(ph.autos)}
          </dd>
        </div>
      </dl>
      {routes.length > 0 && (
        <table className="movilidad-table">
          <thead>
            <tr>
              <th scope="col">Recorrido</th>
              <th scope="col">Minutos extra por bus, en el peor momento</th>
              <th scope="col">Horas de bus al día</th>
            </tr>
          </thead>
          <tbody>
            {routes.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <span className="mono">{r.ruta}</span> {r.destino}
                </th>
                <td className="mono">{decimal.format(Math.max(...r.min_por_bus))}</td>
                <td className="mono">{decimal.format(r.bus_h_dia)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <fieldset className="movilidad-assumptions">
        <legend>Ocupación</legend>
        <NumberField
          label="Personas por auto"
          value={ocupacion.personasPorAuto}
          step={0.1}
          onChange={(v) => onOcupacion({ ...ocupacion, personasPorAuto: v })}
        />
        <NumberField
          label="Pasajeros por bus"
          value={ocupacion.pasajerosPorBus}
          step={5}
          onChange={(v) => onOcupacion({ ...ocupacion, pasajerosPorBus: v })}
        />
      </fieldset>
      <p className="movilidad-foot">
        Demora del tránsito que ya circula, en el día: su flujo de hoy a las velocidades con proyecto. Los buses van a la velocidad de
        los autos en cada tramo. {integer.format(demora.valor_tiempo_clp_h)} CLP por hora de cada persona ({demora.fuente_valor_tiempo}). La
        ocupación no tiene fuente oficial urbana: ajústala.
      </p>
    </div>
  );
}
