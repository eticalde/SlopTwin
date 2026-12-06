import { type Demora, focosDeDemora, type Ocupacion, PARTE_FOCOS } from "../../movilidad";
import { COLORS } from "../../scale";
import { DAY_S } from "../../sim/stream";
import { binClock, decimal, formatPesos, integer, short } from "./format";
import { RouteDelayStrip } from "./RouteDelayStrip";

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
  /** Lleva a donde se cambia la ocupación. */
  onChangeOcupacion: () => void;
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

/**
 * Ocupación de autos y buses con que se pasa la demora a horas de personas; no tiene fuente oficial urbana.
 *
 * Args:
 *   ocupacion: personas por auto y pasajeros por bus.
 *   onOcupacion: cambia la ocupación.
 *
 * Returns:
 *   Los dos campos.
 */
export function OcupacionFields({ ocupacion, onOcupacion }: { ocupacion: Ocupacion; onOcupacion: (ocupacion: Ocupacion) => void }) {
  return (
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
  );
}

/** Quién paga la demora: personas en auto contra pasajeros de buses, en horas y en pesos, y los recorridos más afectados. */
export function DelayBreakdown({ demora, ocupacion, onChangeOcupacion }: Props) {
  const ph = personasHora(demora, ocupacion);
  const shareBus = ph.total > 0 ? ph.buses / ph.total : 0;
  const clp = (h: number) => formatPesos(h * demora.valor_tiempo_clp_h);
  const routes = demora.recorridos
    .map((r) => ({ ...r, segundos: Math.max(...r.min_por_bus) * SEGUNDOS_POR_MINUTO }))
    .filter((r) => r.segundos >= 1)
    .slice(0, MAX_ROUTES);
  const binS = routes.length ? DAY_S / routes[0].min_por_bus.length : 0;
  const sharedMax = routes.length ? Math.max(...routes.flatMap((r) => r.min_por_bus)) : 0;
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
            {routes.map((r) => {
              const worstBin = r.min_por_bus.indexOf(Math.max(...r.min_por_bus));
              const worst = r.min_por_bus[worstBin];
              return (
                <tr key={r.id}>
                  <th scope="row">
                    <div className="movilidad-route">
                      <span>
                        <span className="mono">{r.ruta}</span> {r.destino}
                      </span>
                      <RouteDelayStrip minutes={r.min_por_bus} binS={binS} max={sharedMax} reason={`recorrido ${r.ruta}`} />
                      <span className="mono small">
                        Hasta {short.format(worst)} min más por viaje a las {binClock(worstBin, binS)}
                      </span>
                    </div>
                  </th>
                  <td className="mono">{integer.format(r.segundos)}</td>
                  <td className="mono">{integer.format(r.bus_h_dia * MINUTOS_POR_HORA)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="movilidad-foot">
        Con {decimal.format(ocupacion.personasPorAuto)} {ocupacion.personasPorAuto === 1 ? "persona" : "personas"} por auto y{" "}
        {integer.format(ocupacion.pasajerosPorBus)} pasajeros por bus.{" "}
        <button type="button" className="link" onClick={onChangeOcupacion}>
          Cambiar ›
        </button>
      </p>
      <p className="movilidad-foot">
        Demora del tránsito que ya circula, en el día: su flujo de hoy a las velocidades con proyecto. Los buses van a la velocidad de
        los autos en cada tramo. {formatPesos(demora.valor_tiempo_clp_h)} por hora de cada persona ({demora.fuente_valor_tiempo}). La
        ocupación no tiene fuente oficial urbana: ajústala.
      </p>
    </div>
  );
}
