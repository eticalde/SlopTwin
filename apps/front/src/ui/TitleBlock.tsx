interface Props {
  area: string;
  project: string | null;
  synthetic: boolean;
}

const today = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "2-digit", year: "numeric" })
  .format(new Date())
  .replaceAll("/", "-");

export function TitleBlock({ area, project, synthetic }: Props) {
  return (
    <dl className="title-block panel" aria-label="Cajetín de la lámina">
      <div>
        <dt>Plano</dt>
        <dd title={area}>{area}</dd>
      </div>
      <div>
        <dt>Proyecto</dt>
        <dd title={project ?? undefined}>{project ?? "Sin dibujar"}</dd>
      </div>
      <div>
        <dt>Fecha</dt>
        <dd>{today}</dd>
      </div>
      <div>
        <dt>Tránsito de autos</dt>
        <dd>{synthetic ? "Sintético" : "Conteos medidos"}</dd>
      </div>
    </dl>
  );
}
