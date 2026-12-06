import { type DesvioLocal, NEUTRO } from "../../movilidad";
import { COLORS } from "../../scale";
import { integer } from "./format";

/** Calles locales que más autos del proyecto reciben, con los de hoy y los que suma en la misma barra. */
export function LocalStreets({ desvio }: { desvio: DesvioLocal }) {
  if (!desvio.calles.length) return null;
  const scale = Math.max(...desvio.calles.map((c) => c.autos_dia_hoy + c.autos_dia_agregados));
  const pct = (n: number) => `${(100 * n) / scale}%`;
  return (
    <div className="movilidad-block">
      <h4>Calles de barrio que más cambian</h4>
      <ul className="movilidad-list">
        {desvio.calles.map((c) => (
          <li key={c.tramo}>
            <div className="movilidad-row">
              <strong>{c.nombre}</strong>
              <span className="mono">
                {integer.format(c.autos_dia_hoy)} + {integer.format(c.autos_dia_agregados)}
              </span>
            </div>
            <div className="bar-track" aria-hidden="true">
              <span style={{ width: pct(c.autos_dia_hoy), background: NEUTRO }} />
              <span style={{ width: pct(c.autos_dia_agregados), background: COLORS.lento }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="movilidad-foot">
        Autos al día: hoy más los que suma el proyecto, en el tramo más cargado de cada calle. Calles de barrio son las vías locales,
        no avenidas. {desvio.calles_total} reciben autos del proyecto; suman {integer.format(desvio.autos_km_dia_locales)} kilómetros recorridos en auto al día.
      </p>
    </div>
  );
}
