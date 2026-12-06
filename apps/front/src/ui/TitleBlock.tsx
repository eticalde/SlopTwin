interface Props {
  area: string;
  project: string | null;
  synthetic: boolean;
  transit: string;
  population?: string;
}

const today = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "2-digit", year: "numeric" })
  .format(new Date())
  .replaceAll("/", "-");

export function TitleBlock({ area, project, synthetic, transit, population }: Props) {
  return (
    <dl className="title-block panel" aria-label="Cajetín de la lámina">
      <div>
        <dt>Plano</dt>
        <dd title={area}>{area}</dd>
      </div>
      <div>
        <dt>Fecha</dt>
        <dd>{today}</dd>
      </div>
      <div>
        <dt>Proyecto</dt>
        <dd title={project ?? undefined}>{project ?? "Sin dibujar"}</dd>
      </div>
      <div>
        <dt>Modelo</dt>
        <dd title="Curva BPR con asignación incremental">BPR, asignación incr.</dd>
      </div>
      <div>
        <dt>Autos</dt>
        <dd>{synthetic ? "Sintético, sin calibrar" : "Conteos IMIV"}</dd>
      </div>
      <div>
        <dt>Buses</dt>
        <dd title={transit}>{transit}</dd>
      </div>
      {population && (
        <>
          <div>
            <dt>Población</dt>
            <dd title={population}>{population}</dd>
          </div>
          <div>
            <dt>Áreas verdes</dt>
            <dd>OpenStreetMap</dd>
          </div>
        </>
      )}
    </dl>
  );
}
