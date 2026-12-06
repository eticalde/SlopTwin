import { type GrupoCalle, NEUTRO } from "../../movilidad";
import type { Sweep } from "../../project";
import { COLORS } from "../../scale";
import { decimal } from "./format";

const GROUPS: { id: GrupoCalle; label: string; color: string }[] = [
  { id: "autopista", label: "Autopista", color: COLORS.marcaProfunda },
  { id: "troncal", label: "Troncal", color: COLORS.marcaClara },
  { id: "colectora", label: "Colectora", color: NEUTRO },
  { id: "local", label: "Calles de barrio", color: COLORS.lento },
];

/**
 * Por qué tipo de calle viajan los autos del proyecto con cada acceso, al tamaño actual.
 *
 * Args:
 *   sweep: el barrido de tamaños y accesos.
 *   superficie: superficie del proyecto simulado.
 *   acceso: calle de acceso del proyecto simulado, que se marca como actual.
 *
 * Returns:
 *   Una barra por acceso con su reparto por tipo de calle.
 */
export function AccessSplit({ sweep, superficie, acceso: actual }: { sweep: Sweep; superficie: number; acceso: string }) {
  const rows = sweep.accesos.map((acceso) => {
    const points = sweep.puntos.filter((p) => p.acceso === acceso);
    const closest = points.reduce((a, b) => (Math.abs(b.superficie_m2 - superficie) < Math.abs(a.superficie_m2 - superficie) ? b : a));
    return { acceso, point: closest };
  });
  return (
    <div className="movilidad-block">
      <h4>Por dónde viajan los autos del proyecto</h4>
      <ul className="movilidad-list">
        {rows.map(({ acceso, point }) => (
          <li key={acceso}>
            <div className="movilidad-row">
              <strong>
                {acceso}
                {acceso === actual && " (actual)"}
              </strong>
              <span className="num">{decimal.format(point.reparto_pct.local)} % local en el día</span>
            </div>
            <div className="bar-track tall bordered" aria-hidden="true">
              {GROUPS.map((g) => (
                <span key={g.id} style={{ width: `${point.reparto_pct[g.id]}%`, background: g.color }} />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <p className="movilidad-foot legend-inline">
        {GROUPS.map((g) => (
          <span key={g.id}>
            <span className="chip" style={{ background: g.color }} /> {g.label}
          </span>
        ))}
      </p>
      <p className="movilidad-foot">
        Autos-km del proyecto por tipo de calle en toda la red y en todo el día, con la superficie más cercana a la actual. La tabla de
        arriba mide solo la hora punta dentro de la zona estudiada, por eso su parte por calles de barrio es distinta.
      </p>
    </div>
  );
}
