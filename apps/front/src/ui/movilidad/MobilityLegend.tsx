import { CLASES_BUS, CLASES_COLA, CLASES_DESVIO, CLASES_DURACION, type CapaMovilidad, type Clase } from "../../movilidad";

const CAPTION: Record<CapaMovilidad, string> = {
  desvio: "Autos al día que el proyecto suma a cada calle de barrio",
  colas: "Autos detenidos en cola, a escala desde el final de cada calle",
  buses: "Minutos que pierde cada bus ahora; punteado si pierde en otra hora. Las calles muestran el cambio de velocidad",
  duracion: "Horas más al día que cada calle pasa casi llena",
};

const CAPA_A_CLASES: Record<CapaMovilidad, Clase[]> = {
  desvio: CLASES_DESVIO,
  colas: CLASES_COLA,
  buses: CLASES_BUS,
  duracion: CLASES_DURACION,
};

export function MobilityLegend({ capa }: { capa: CapaMovilidad }) {
  return (
    <figure className="legend panel" aria-label={CAPTION[capa]}>
      <figcaption>{CAPTION[capa]}</figcaption>
      <ul className="legend-classes">
        {CAPA_A_CLASES[capa].map((c) => (
          <li key={c.label}>
            <span className="legend-swatch" style={{ background: c.color }} />
            {c.label}
          </li>
        ))}
      </ul>
    </figure>
  );
}
