import { useEffect, useMemo, useState } from "react";
import {
  canSum,
  formatDistance,
  type ImivAvailability,
  type ImivDetail,
  type ImivGroup,
  type ImivStudy,
  insideBbox,
  isAssisted,
  loadImivVectors,
  similarToProject,
  type ImivVectors,
  SEARCH_RADII,
  type SearchRadius,
  useImivDetails,
  versionSummary,
} from "../imiv";
import { type ComparisonMetrics, explainSimilar, type ProjectResult, type SituacionBase } from "../project";
import { AssistedMark } from "./AssistedMark";
import { decimal, integer, PERIOD_LABEL, signed } from "./ResultsPanel";
import { Select } from "./Select";
import { mapStep, MapStepButton } from "./sheetMap";

interface Props {
  groups: ImivGroup[];
  radius: SearchRadius;
  onRadius: (radius: SearchRadius) => void;
  summed: string[];
  onToggleSum: (id: string) => void;
  openId: string | null;
  onOpen: (id: string) => void;
  bbox: [number, number, number, number];
  result: ProjectResult | null;
  loading: boolean;
  error: string | null;
  /** Antes de simular, una fila plegada con todo; en la evaluación, los informes o lo que se suma a la simulación. */
  variant: ImivVariant;
  /** Lleva a donde se suman los proyectos a la simulación. */
  onChangeSum?: () => void;
}

/** Qué parte de los informes cercanos se muestra. */
export type ImivVariant = "pre" | "studies" | "sum";

const AVAILABILITY_LABEL: Record<keyof ImivAvailability, string> = {
  pronostico: "Pronóstico",
  conteos: "Conteos",
  modelo: "Modelo",
  resolucion: "Resolución",
};

const COMPARISONS: { key: keyof SituacionBase["periodos"][string]; label: string }[] = [
  { key: "solo_proyecto", label: "Tu proyecto sobre hoy" },
  { key: "sobre_base", label: "Tu proyecto sobre la situación base (DS 30)" },
  { key: "acumulado", label: "Todo el nodo sobre hoy" },
];

function GroupRow({
  group,
  open,
  summed,
  sumState,
  onOpen,
  onToggleSum,
}: {
  group: ImivGroup;
  open: boolean;
  summed: boolean;
  sumState: "si" | "fuera" | "no" | "sumado";
  onOpen: (id: string) => void;
  onToggleSum: (id: string) => void;
}) {
  const { latest } = group;
  const earlier = group.versions.slice(0, -1);
  const tags = (Object.keys(AVAILABILITY_LABEL) as (keyof ImivAvailability)[]).filter((k) => latest.tiene[k]);
  const shownAssisted = [...tags.map((k) => `tiene.${k}`), "resolucion", ...(latest.veh_h_pt !== null ? ["veh_h_pt"] : [])];
  return (
    <li className={open ? "imiv-row open" : "imiv-row"}>
      <span className={`imiv-pin ${latest.resolucion ?? "sin-resolucion"}`} aria-hidden="true" />
      <div className="imiv-row-body">
        <button type="button" className="imiv-name" onClick={() => onOpen(latest.id)}>
          {latest.nombre}
        </button>
        <p className="imiv-meta">
          {latest.tipo}, {latest.fecha.slice(0, 4)}, a {formatDistance(group.distanceM)}
          {latest.resolucion && `, ${latest.resolucion}`}
        </p>
        {earlier.length > 0 && (
          <p className="imiv-meta">
            Antes:{" "}
            {earlier.map((v, i) => (
              <span key={v.id}>
                {i > 0 && ", "}
                <button type="button" className="link" onClick={() => onOpen(v.id)}>
                  {versionSummary(v)}
                </button>
              </span>
            ))}
          </p>
        )}
        {tags.length > 0 && (
          <ul className="imiv-tags" aria-label="Datos leídos">
            {tags.map((k) => (
              <li key={k}>{AVAILABILITY_LABEL[k]}</li>
            ))}
            {latest.veh_h_pt !== null && <li>{integer.format(latest.veh_h_pt)} autos/h en punta tarde</li>}
            {isAssisted(latest.origen, ...shownAssisted) && (
              <li className="assisted-tag">
                <AssistedMark />
              </li>
            )}
          </ul>
        )}
      </div>
      {sumState === "sumado" && <span className="imiv-summed-tag">Sumado</span>}
      {(sumState === "si" || sumState === "fuera") && (
        <button
          type="button"
          className="secondary small imiv-sum"
          aria-pressed={summed}
          disabled={sumState === "fuera"}
          title={sumState === "fuera" ? "Queda fuera de la red que simula el modelo" : "Sumar a la situación base y volver a simular"}
          onClick={() => onToggleSum(latest.id)}
        >
          Sumar
        </button>
      )}
    </li>
  );
}

function Cell({ m, max }: { m: ComparisonMetrics; max: number }) {
  return (
    <td className={m.costo_social_delta_pct > max ? "bad" : "ok"}>
      {signed.format(m.costo_social_delta_pct)} %<small>{m.tramos_sobre_85} al límite</small>
    </td>
  );
}

function Comparison({ result, base, studies }: { result: ProjectResult; base: SituacionBase; studies: ImivStudy[] }) {
  const periods = Object.keys(result.periodos).filter((p) => base.periodos[p]);
  const max = result.criterios.costo_social_max_pct;
  const assisted = base.proyectos.filter((p) =>
    studies.some((s) => s.id === p.id && isAssisted(s.origen, "veh_h_pt", "tipologia")),
  );
  return (
    <div className="scenario-metrics imiv-comparison">
      <table>
        <thead>
          <tr>
            <th scope="col">Demora total y cuadras al límite</th>
            {periods.map((p) => (
              <th key={p} scope="col">
                {PERIOD_LABEL[p] ?? p}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMPARISONS.map((c) => (
            <tr key={c.key}>
              <th scope="row">{c.label}</th>
              {periods.map((p) => (
                <Cell key={p} m={base.periodos[p][c.key]} max={max} />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sweep-note">
        El veredicto de tránsito considera tu proyecto sobre la situación base. El mapa y la página Barrio lo muestran sobre el tránsito de hoy.
      </p>
      <p className="sweep-note">
        Suma {base.proyectos.map((p) => `${p.nombre} (${integer.format(p.veh_h_punta)} autos/h, acceso por ${p.acceso})`).join("; ")}.
      </p>
      {assisted.length > 0 && (
        <p className="sweep-note">
          Incluye cifras leídas por el asistente: {assisted.map((p) => p.nombre).join("; ")}. <AssistedMark />
        </p>
      )}
    </div>
  );
}

function RateBars({ result, groups }: { result: ProjectResult | null; groups: ImivGroup[] }) {
  const superficie = result?.caracteristicas.superficie_m2 ?? 0;
  const similar = groups.map((g) => g.latest).filter((s) => s.veh_h_pt !== null && s.superficie_m2);
  if (!result || superficie <= 0 || !similar.length) return null;
  const rows = [
    { id: "propio", label: "Tu proyecto", rate: (result.metricas.viajes_auto_punta / superficie) * 100, own: true, assisted: false },
    ...similar.map((s) => ({
      id: s.id,
      label: s.nombre,
      rate: (s.veh_h_pt! / s.superficie_m2!) * 100,
      own: false,
      assisted: isAssisted(s.origen, "veh_h_pt", "superficie_m2"),
    })),
  ];
  const top = Math.max(...rows.map((r) => r.rate)) || 1;
  const anyAssisted = rows.some((r) => r.assisted);
  return (
    <div className="panel-section">
      <h3 className="panel-subhead">Tu tasa frente a proyectos cercanos</h3>
      <p className="scenario-hint">Autos por hora por cada 100 m² construidos. Los informes usan la punta tarde; tu proyecto, su hora punta.</p>
      <ul className={anyAssisted ? "imiv-rates with-assisted" : "imiv-rates"}>
        {rows.map((r) => (
          <li key={r.id} className={r.own ? "own" : undefined}>
            <span className="imiv-rate-label">{r.label}</span>
            <span className="imiv-rate-bar" style={{ width: `${(r.rate / top) * 100}%` }} aria-hidden="true" />
            <span className="imiv-rate-value">{decimal.format(r.rate)}</span>
            {r.assisted && <AssistedMark label="asistente" alignEnd />}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProjectSimilar({ result, onOpen }: { result: ProjectResult; onOpen: (id: string) => void }) {
  const [vectors, setVectors] = useState<ImivVectors | null>(null);
  const [reasons, setReasons] = useState<{ key: string; porQue: Record<string, string> } | null>(null);
  useEffect(() => {
    loadImivVectors().then(setVectors);
  }, []);
  const superficie = result.caracteristicas.superficie_m2;
  const autos = result.metricas.viajes_auto_punta;
  const similar = useMemo(
    () => (vectors ? similarToProject(vectors, result.tipo, superficie, autos) : []),
    [vectors, result.tipo, superficie, autos],
  );
  // La frase depende del proyecto y de los parecidos; un cambio en cualquiera la pide de nuevo.
  const request = JSON.stringify({ proyecto: { nombre: result.nombre, superficie_m2: superficie, veh_h_pt: autos }, ids: similar.map((s) => s.id) });
  useEffect(() => {
    if (!similar.length) return;
    const controller = new AbortController();
    explainSimilar(JSON.parse(request), controller.signal)
      .then((r) => setReasons({ key: request, porQue: r.por_que }))
      .catch(() => controller.signal.aborted || setReasons({ key: request, porQue: {} }));
    return () => controller.abort();
  }, [request, similar.length]);
  if (!similar.length) return null;
  const current = reasons?.key === request ? reasons.porQue : null;
  return (
    <div className="panel-section">
      <h3 className="panel-subhead">
        IMIV parecidos a tu proyecto {current && Object.keys(current).length > 0 && <AssistedMark />}
      </h3>
      <p className="scenario-hint">Similares en base a sus características.</p>
      <ul className="panel-list">
        {similar.map((s) => (
          <li key={s.id}>
            <button type="button" className="link imiv-similar" onClick={() => onOpen(s.id)}>
              {s.nombre}
            </button>
            {current === null ? (
              <span className="imiv-meta imiv-similar-reason">Explicando el parecido…</span>
            ) : (
              current[s.id] && <span className="imiv-meta imiv-similar-reason">{current[s.id]}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Observations({ rejected }: { rejected: ImivStudy[] }) {
  const { idToDetail, loading, failed } = useImivDetails(rejected);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  if (!rejected.length) return null;
  const toggle = (key: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const withReasons = rejected
    .map((s) => idToDetail.get(s.id))
    .filter((d): d is ImivDetail => d !== undefined && d.razones.length > 0);
  return (
    <details className="disclosure rule-group imiv-observations">
      <summary>
        <span className="rule-group-plain">
          Lo que la SEREMI de Transportes ya observó aquí ({rejected.length === 1 ? "1 informe rechazado" : `${rejected.length} informes rechazados`})
        </span>
      </summary>
      {loading && <p className="scenario-hint">Cargando las resoluciones…</p>}
      {failed && <p className="scenario-error">No se pudieron cargar las resoluciones.</p>}
      {!loading && !failed && !withReasons.length && (
        <p className="scenario-hint">Hay informes rechazados en el radio, pero no se leyeron las razones de su rechazo.</p>
      )}
      {withReasons.map((d) => (
        <fieldset key={d.id} className="imiv-checklist">
          <legend>
            {d.nombre}
            {d.resolucion_numero && <small> Resolución {d.resolucion_numero}</small>}
            {isAssisted(d.origen, "razones") && <AssistedMark />}
          </legend>
          {d.razones.map((r) => {
            const key = `${d.id}-${r.n}`;
            return (
              <label key={key}>
                <input type="checkbox" checked={checked.has(key)} onChange={() => toggle(key)} />
                <span>{r.texto}</span>
              </label>
            );
          })}
        </fieldset>
      ))}
    </details>
  );
}

function sameProjects(base: SituacionBase | undefined, summed: string[]) {
  const ids = base?.proyectos.map((p) => p.id) ?? [];
  return ids.length === summed.length && summed.every((id) => ids.includes(id));
}

/** Informes cercanos contados: los que hay, los que se pueden sumar, los sumados y los rechazados. */
export interface NearbyCounts {
  total: number;
  summable: number;
  summed: number;
  rejected: number;
}

/**
 * Cuenta los informes cercanos.
 *
 * Args:
 *   groups: informes en el radio, agrupados por proyecto.
 *   summed: ids de los informes sumados.
 *   bbox: recuadro de la red que simula el modelo.
 *
 * Returns:
 *   Las cuentas.
 */
export function nearbyCounts(groups: ImivGroup[], summed: string[], bbox: [number, number, number, number]): NearbyCounts {
  return {
    total: groups.length,
    summable: groups.filter((g) => canSum(g) && insideBbox(g.latest, bbox)).length,
    summed: summed.length,
    rejected: groups.filter((g) => g.versions.some((v) => v.resolucion === "rechazado")).length,
  };
}

/**
 * Resumen de los informes cercanos en una línea: cuántos hay, cuántos se pueden sumar, cuántos se sumaron y cuántos se rechazaron.
 *
 * Args:
 *   counts: informes cercanos contados.
 *   radius: radio de búsqueda.
 *
 * Returns:
 *   Las partes de la línea, como «14 informes en 1,5 km», «3 sumables», «0 sumados» y «1 rechazado».
 */
export function nearbySummary(counts: NearbyCounts, radius: SearchRadius): string[] {
  const where = SEARCH_RADII.find((r) => r.id === radius);
  const place = where?.meters ? `en ${where.label}` : "dentro del terreno";
  return [
    `${counts.total === 1 ? "1 informe" : `${counts.total} informes`} ${place}`,
    `${counts.summable} sumables`,
    `${counts.summed} ${counts.summed === 1 ? "sumado" : "sumados"}`,
    `${counts.rejected} ${counts.rejected === 1 ? "rechazado" : "rechazados"}`,
  ];
}

/**
 * Informes aprobados cerca del terreno: antes de simular, una fila plegada con todo; en la evaluación, la lista con su evidencia
 * o lo que se suma a la simulación.
 *
 * Args:
 *   props: informes cercanos, radio, sumados, resultado y la parte que se muestra.
 *
 * Returns:
 *   La sección.
 */
export function ImivSection(props: Props) {
  const { groups, radius, onRadius, summed, onToggleSum, openId, onOpen, bbox, result, loading, error, variant, onChangeSum } = props;
  const rejected = groups.flatMap((g) => g.versions).filter((s) => s.resolucion === "rechazado");
  const base = result?.situacion_base;
  const current = sameProjects(base, summed);
  const canToggle = variant !== "studies";
  const shown = variant === "sum" ? groups.filter((g) => canSum(g) || summed.includes(g.latest.id)) : groups;
  const sumStateOf = (g: ImivGroup) => {
    if (!canToggle) return summed.includes(g.latest.id) ? "sumado" : "no";
    return canSum(g) ? (insideBbox(g.latest, bbox) ? "si" : "fuera") : "no";
  };
  const body = (
    <>
      {variant === "pre" && <MapStepButton step="base" label="radio de búsqueda de informes" />}
      <p className="scenario-hint">
        {variant === "sum"
          ? "Suma a la simulación los proyectos aprobados cerca, como pide el reglamento del IMIV para la situación base."
          : "El reglamento del IMIV pide que la situación base incluya los proyectos aprobados cercanos."}
      </p>
      {variant !== "sum" && <p className="imiv-line">{nearbySummary(nearbyCounts(groups, summed, bbox), radius).join(" · ")}</p>}
      <div className="field">
        <span id={`imiv-radius-label-${variant}`}>Buscar informes</span>
        <Select<SearchRadius>
          value={radius}
          options={SEARCH_RADII.map((r) => ({ value: r.id, label: r.label }))}
          onChange={onRadius}
          labelledBy={`imiv-radius-label-${variant}`}
        />
      </div>
      {shown.length ? (
        <ul className="imiv-groups">
          {shown.map((g) => (
            <GroupRow
              key={g.id}
              group={g}
              open={g.versions.some((v) => v.id === openId)}
              summed={summed.includes(g.latest.id)}
              sumState={sumStateOf(g)}
              onOpen={onOpen}
              onToggleSum={onToggleSum}
            />
          ))}
        </ul>
      ) : (
        <p className="scenario-hint">{variant === "sum" ? "No hay informes que se puedan sumar en este radio." : "No hay informes en este radio."}</p>
      )}
      {variant === "studies" && onChangeSum && (
        <button type="button" className="link" onClick={onChangeSum}>
          Sumar proyectos a la simulación ›
        </button>
      )}
      {canToggle && summed.length > 0 && (error || (loading && !current) || (result && base)) && (
        <div className="panel-section imiv-block" aria-busy={loading}>
          <h3 className="panel-subhead">Con la situación base</h3>
          {error && <p className="scenario-error">{error}</p>}
          {loading && !current && <p className="scenario-hint">Simulando con los proyectos aprobados…</p>}
          {result && base && <Comparison result={result} base={base} studies={groups.flatMap((g) => g.versions)} />}
        </div>
      )}
      {variant !== "sum" && <RateBars result={result} groups={groups} />}
      {variant !== "sum" && result && <ProjectSimilar result={result} onOpen={onOpen} />}
      {variant !== "sum" && <Observations rejected={rejected} />}
      <p className="rule-source">Fuente: DS 30/2017 MTT, art. 3.4.1</p>
    </>
  );
  if (variant !== "pre") return <div className="imiv-section">{body}</div>;
  return (
    <details className="disclosure results-section imiv-section" {...mapStep("base")}>
      <summary>
        Sumar proyectos aprobados (opcional)
        <span className="summary-count">{summed.length === 1 ? "1 sumado" : `${summed.length} sumados`}</span>
      </summary>
      {body}
    </details>
  );
}
