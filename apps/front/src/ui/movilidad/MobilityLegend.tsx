import { CLASES_COLA, CLASES_DESVIO, CLASES_DURACION, type CapaMovilidad, type Clase, PARTE_FOCOS } from "../../movilidad";
import { COLORS } from "../../scale";

const CAPTION: Record<CapaMovilidad, string> = {
  desvio: "Autos al día que el proyecto suma a cada calle de barrio",
  colas: "Autos detenidos en cola, a escala desde el final de cada calle",
  demora: `Calles donde se pierde el ${Math.round(PARTE_FOCOS * 100)} % del tiempo, más anchas cuantas más horas al día`,
  duracion: "Horas más al día que cada calle pasa casi llena",
};

const TITLE: Record<CapaMovilidad, string> = {
  desvio: "Autos extra por calle",
  colas: "Cola de autos por calle",
  demora: "Calles que pierden más tiempo",
  duracion: "Horas casi llenas",
};

const CAPA_A_CLASES: Record<Exclude<CapaMovilidad, "demora">, Clase[]> = {
  desvio: CLASES_DESVIO,
  colas: CLASES_COLA,
  duracion: CLASES_DURACION,
};

// El ancho de la línea, no su color, dice cuántas horas se pierden.
const ANCHOS_DEMORA = [
  { label: "Menos horas", height: 3 },
  { label: "Más horas", height: 10 },
];

/** Leyenda de la capa de movilidad elegida, con su título y la explicación larga en el atributo title.
 *
 * Args:
 *   capa: la capa de movilidad que pinta el mapa.
 *
 * Returns:
 *   La figura de la leyenda.
 */
export function MobilityLegend({ capa }: { capa: CapaMovilidad }) {
  return (
    <figure className="legend" title={CAPTION[capa]}>
      <figcaption>{TITLE[capa]}</figcaption>
      <ul className="legend-classes">
        {capa === "demora"
          ? ANCHOS_DEMORA.map((w) => (
              <li key={w.label}>
                <span className="legend-swatch" style={{ background: COLORS.lento, height: w.height }} />
                {w.label}
              </li>
            ))
          : CAPA_A_CLASES[capa].map((c) => (
              <li key={c.label}>
                <span className="legend-swatch" style={{ background: c.color }} />
                {c.label}
              </li>
            ))}
      </ul>
    </figure>
  );
}
