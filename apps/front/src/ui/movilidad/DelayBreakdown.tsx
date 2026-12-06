import { type Demora, focosDeDemora, type Ocupacion, PARTE_FOCOS } from "../../movilidad";
import { COLORS } from "../../scale";
import { decimal, formatClp, integer } from "./format";

const MAX_ROUTES = 5;
const MAX_FOCOS = 5;
const SEGUNDOS_POR_MINUTO = 60;
const MINUTOS_POR_HORA = 60;

/** Junta los focos de una misma calle, que el mapa dibuja tramo por tramo. */
function porCalle(focos: { nombre: string; horas: number }[]) {
  const calleAHoras = new Map<string, number>();
  for (const f of focos) calleAHoras.set(f.nombre, (calleAHoras.get(f.nombre) ?? 0) + f.horas);
  return [...calleAHoras].map(([nombre, horas]) => ({ nombre, horas })).sort((a, b) => b.horas - a.horas);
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
  const routes = demora.recorridos
    .map((r) => ({ ...r, segundos: Math.max(...r.min_por_bus) * SEGUNDOS_POR_MINUTO }))
    .filter((r) => r.segundos >= 1)
    .slice(0, MAX_ROUTES);
  const calles = porCalle(focosDeDemora(demora, ocupacion));
  return (
    <div className="movilidad-block">
      <h4>Quién pierde el tiempo</h4>
      <div className="bar-track tall" aria-hidden="true">
        <span style={{ width: `${shareBus * 100}%`, background: COLORS.marcaProfunda }} />
        <span style={{ width: `${(1 - shareBus) * 100}%`, background: COLORS.marcaClara }} />
      </div>
      <dl className="movilidad-split">
        <div>
          <dt>
            <span className="chip" style={{ background: COLORS.marcaProfunda }} /> Pasajeros de buses
          </dt>
          <dd>
            {decimal.format(ph.buses)} horas · {clp(ph.buses)}
          </dd>
        </div>
        <div>
          <dt>
            <span className="chip" style={{ background: COLORS.marcaClara }} /> Personas en auto
          </dt>
          <dd>
            {decimal.format(ph.autos)} horas · {clp(ph.autos)}
          </dd>
        </div>
      </dl>
      {calles.length > 0 && (
        <>
          <h4 className="movilidad-subhead">Dónde se pierde el tiempo</h4>
          <ul className="movilidad-list">
            {calles.slice(0, MAX_FOCOS).map((f) => (
              <li key={f.nombre}>
                <div className="movilidad-row">
                  <strong>{f.nombre}</strong>
                  <span className="mono">
                    {decimal.format(f.horas)} h · {integer.format((100 * f.horas) / ph.total)} %
                  </span>
                </div>
                <div className="bar-track" aria-hidden="true">
                  <span style={{ width: `${(100 * f.horas) / calles[0].horas}%`, background: COLORS.lento }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="movilidad-foot">
            {calles.length} calles suman el {Math.round(PARTE_FOCOS * 100)} % del tiempo perdido; son las que marca el mapa.
          </p>
        </>
      )}
      {routes.length > 0 && (
        <table className="movilidad-table">
          <thead>
            <tr>
              <th scope="col">Recorrido</th>
              <th scope="col">Segundos extra por bus, en el peor momento</th>
              <th scope="col">Minutos de bus al día</th>
            </tr>
          </thead>
          <tbody>
            {routes.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <span className="mono">{r.ruta}</span> {r.destino}
                </th>
                <td className="mono">{integer.format(r.segundos)}</td>
                <td className="mono">{integer.format(r.bus_h_dia * MINUTOS_POR_HORA)}</td>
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
