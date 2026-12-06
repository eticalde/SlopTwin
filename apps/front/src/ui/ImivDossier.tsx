import { useState } from "react";
import { scaleLinear } from "d3";
import {
  formatDistance,
  type ImivDetail,
  type ImivModelPeriod,
  type ImivStudy,
  isAssisted,
  MEASURE_TYPE_LABEL,
  safeFolderUrl,
  versionLabel,
  versionSummary,
} from "../imiv";
import { AssistedMark } from "./AssistedMark";
import { Icon } from "./icons";
import { decimal, integer, signed } from "./ResultsPanel";
import { SERIES } from "./SweepChart";

interface Props {
  study: ImivStudy;
  versions: ImivStudy[];
  detail: ImivDetail | null;
  loading: boolean;
  failed: boolean;
  distanceM: number | null;
  onOpenVersion: (id: string) => void;
  onClose: () => void;
}

type Tab = "pronostico" | "conteos" | "modelo" | "resolucion" | "medidas";

const TABS: { id: Tab; label: string }[] = [
  { id: "pronostico", label: "Pronóstico" },
  { id: "conteos", label: "Conteos" },
  { id: "modelo", label: "Modelo" },
  { id: "resolucion", label: "Resolución" },
  { id: "medidas", label: "Medidas" },
];

const RESOLUCION_BADGE: Record<string, string> = {
  aprobado: "Aprobado",
  rechazado: "Rechazado",
  desistido: "Desistido",
};

const STATUS_SUFFIX = /[-–—]\s*(aprobado|rechazado|desistido)\s*$/i;

/** Quita el sufijo de dictamen del nombre del informe (" - DESISTIDO"), dejando solo la identificación. */
function stripStatusSuffix(nombre: string): string {
  return nombre.replace(STATUS_SUFFIX, "").trim();
}

const MODEL_PERIOD_LABEL: Record<string, string> = {
  punta_manana: "Punta mañana",
  mediodia: "Mediodía",
  punta_tarde: "Punta tarde",
  sabado: "Sábado",
};

/** Traduce los códigos de período del impacto (PM, PMD, PT, PML, PTL, …) a nombres legibles. */
function impactPeriodLabel(code: string): string {
  const key = code
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (key.includes("pmd") || key.includes("md") || key.includes("mediodia")) return "Punta mediodía";
  if (key.includes("pt") || key.includes("tarde")) return "Punta tarde";
  if (key.includes("pm") || key.includes("manana")) return "Punta mañana";
  return code;
}

const SIMILARES_VISIBLE = 3;

function tabsWithData(detail: ImivDetail): Tab[] {
  const tabToHasData: Record<Tab, boolean> = {
    pronostico: detail.impacto.length > 0 || detail.saturacion.length > 0,
    conteos: detail.cruces.length > 0,
    modelo: Object.keys(detail.modelo).length > 0,
    resolucion: detail.resolucion !== null || detail.razones.length > 0,
    medidas: detail.medidas.length > 0,
  };
  return TABS.map((t) => t.id).filter((id) => tabToHasData[id]);
}

function KeyFigures({ study, versions, detail }: { study: ImivStudy; versions: ImivStudy[]; detail: ImivDetail | null }) {
  const superficie = detail?.superficie_m2 ?? study.superficie_m2;
  const others = versions.filter((v) => v.id !== study.id && v.superficie_m2 !== null);
  const pt = detail?.veh_h_pt ?? study.veh_h_pt;
  const arcos = detail ? (detail.arcos_no_cumplen ?? (detail.saturacion.length || null)) : null;
  const origen = detail?.origen ?? study.origen;
  const mark = (...keys: string[]) => isAssisted(origen, ...keys) && <AssistedMark label="asistida" />;
  return (
    <dl className="dossier-figures">
      {superficie !== null && (
        <div className="dossier-figure">
          <dt>
            <span className="dossier-figure-label">Superficie</span> {mark("superficie_m2")}
          </dt>
          <dd>
            {integer.format(superficie)} <small>m²</small>
          </dd>
          <p className="dossier-figure-caption">
            {others.length > 0 && (
              <>
                {others.map((v, i) => (
                  <span key={v.id}>
                    {i > 0 && " · "}
                    {versionLabel(v)}: {integer.format(v.superficie_m2!)} m²
                    {isAssisted(v.origen, "superficie_m2") && <AssistedMark label="asistida" />}
                  </span>
                ))}
              </>
            )}
          </p>
        </div>
      )}
      {detail?.impacto_max_pct != null && (
        <div className="dossier-figure">
          <dt>
            <span className="dossier-figure-label">Peor impacto</span> {mark("impacto_max_pct")}
          </dt>
          <dd>
            {signed.format(detail.impacto_max_pct)} <small>%</small>
          </dd>
          <p className="dossier-figure-caption">
            {detail.impacto_max_periodo && `${impactPeriodLabel(detail.impacto_max_periodo)}`}
            {detail.impacto_max_corte && `, corte ${detail.impacto_max_corte}`}
          </p>
        </div>
      )}
      {pt !== null ? (
        <div className="dossier-figure">
          <dt>
            <span className="dossier-figure-label">Autos en punta</span> {mark("veh_h_pt", "veh_h_pm")}
          </dt>
          <dd>
            {integer.format(pt)} <small>veh/h</small>
          </dd>
          <p className="dossier-figure-caption">Punta tarde</p>
        </div>
      ) : (
        arcos !== null && (
          <div className="dossier-figure">
            <dt>
              <span className="dossier-figure-label">Arcos 85 %</span> {mark("arcos_no_cumplen", "saturacion")}
            </dt>
            <dd>{integer.format(arcos)}</dd>
            <p className="dossier-figure-caption">Sobre el 85 %</p>
          </div>
        )
      )}
    </dl>
  );
}

function Forecast({ detail }: { detail: ImivDetail }) {
  return (
    <>
      {detail.impacto.length > 0 && (
        <table className="imiv-table dossier-table">
          {isAssisted(detail.origen, "impacto") && (
            <caption className="assisted-caption">
              Tabla de impacto <AssistedMark />
            </caption>
          )}
          <colgroup>
            <col style={{ width: "15%" }} />
            <col style={{ width: "37%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "24%" }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Corte</th>
              <th scope="col">Período</th>
              <th scope="col">Impacto</th>
              <th scope="col">Cumple</th>
            </tr>
          </thead>
          <tbody>
            {detail.impacto.map((r) => (
              <tr key={`${r.corte}-${r.periodo}`}>
                <td>{r.corte ?? "—"}</td>
                <td>{impactPeriodLabel(r.periodo)}</td>
                <td className={r.cumple === false ? "bad" : undefined}>{signed.format(r.impacto_pct)} %</td>
                <td>
                  {r.cumple === null ? (
                    "—"
                  ) : (
                    <span className={r.cumple ? "dossier-ok" : "dossier-mal"}>{r.cumple ? "✓ Sí" : "✕ No"}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {detail.saturacion.length > 0 && (
        <>
          <h3 className="imiv-subhead">
            Arcos que no cumplen el 85 % {isAssisted(detail.origen, "saturacion") && <AssistedMark />}
          </h3>
          <ul className="imiv-list">
            {detail.saturacion.map((a) => (
              <li key={a.arco}>
                <span className="mono">{a.arco}</span> {a.interseccion}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Counts({ detail }: { detail: ImivDetail }) {
  return (
    <ul className="imiv-list">
      {detail.cruces.map((c) => (
        <li key={c.cruce} className="imiv-count">
          <span>
            {c.cruce}
            {c.lon === null && <small> Sin ubicar en el mapa</small>}
          </span>
          <span className="mono">
            {c.veh_h_punta === null ? "—" : `${integer.format(c.veh_h_punta)} veh/h`}
            {c.hora && <small> {c.hora}</small>}
          </span>
        </li>
      ))}
    </ul>
  );
}

const W = 300;
const H = 150;
const M = { top: 8, right: 8, bottom: 24, left: 40 };

function Scatter({ periods }: { periods: [string, ImivModelPeriod][] }) {
  const max = Math.max(1, ...periods.flatMap(([, p]) => p.filas.flatMap((r) => [r.observado, r.modelado])));
  const x = scaleLinear().domain([0, max]).nice().range([M.left, W - M.right]);
  const y = scaleLinear().domain(x.domain()).range([H - M.bottom, M.top]);
  const [d0, d1] = x.domain();
  return (
    <figure className="sweep imiv-scatter">
      <figcaption>Flujo modelado contra observado por giro, veh/h</figcaption>
      <ul className="sweep-legend">
        {periods.map(([name], k) => (
          <li key={name}>
            <span className="key" style={{ background: SERIES[k % SERIES.length] }} aria-hidden="true" />
            {MODEL_PERIOD_LABEL[name] ?? name}
          </li>
        ))}
      </ul>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Flujo modelado contra flujo observado en cada giro de la calibración">
        {y.ticks(3).map((t) => (
          <g key={t}>
            <line className="grid" x1={M.left} x2={W - M.right} y1={y(t)} y2={y(t)} />
            <text className="tick" x={M.left - 5} y={y(t)} textAnchor="end" dominantBaseline="middle">
              {integer.format(t)}
            </text>
          </g>
        ))}
        {x.ticks(3).map((t) => (
          <text key={t} className="tick" x={x(t)} y={H - M.bottom + 14} textAnchor="middle">
            {integer.format(t)}
          </text>
        ))}
        <line className="limit" x1={x(d0)} y1={y(d0)} x2={x(d1)} y2={y(d1)} />
        {periods.map(([name, p], k) =>
          p.filas.map((r, i) => (
            <circle key={`${name}-${i}`} cx={x(r.observado)} cy={y(r.modelado)} r={2} fill={SERIES[k % SERIES.length]} opacity={0.7} />
          )),
        )}
      </svg>
    </figure>
  );
}

function Model({ detail }: { detail: ImivDetail }) {
  const periods = Object.entries(detail.modelo);
  return (
    <>
      <table className="imiv-table dossier-table">
        <colgroup>
          <col style={{ width: "31%" }} />
          <col style={{ width: "18%" }} />
          <col style={{ width: "18%" }} />
          <col style={{ width: "16%" }} />
          <col style={{ width: "17%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Período</th>
            <th scope="col">Giros</th>
            <th scope="col">GEH &lt; 5</th>
            <th scope="col">Observado</th>
            <th scope="col">Modelado</th>
          </tr>
        </thead>
        <tbody>
          {periods.map(([name, p]) => (
            <tr key={name}>
              <td>{MODEL_PERIOD_LABEL[name] ?? name}</td>
              <td>{integer.format(p.movimientos)}</td>
              <td>{decimal.format(p.pct_geh_bajo_5)} %</td>
              <td>{integer.format(p.observado_total)}</td>
              <td>{integer.format(p.modelado_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Scatter periods={periods} />
    </>
  );
}

function Resolution({ detail }: { detail: ImivDetail }) {
  return (
    <>
      <p className="inspector-note">
        {detail.resolucion ? `Dictamen: ${detail.resolucion}` : "Dictamen sin leer"}
        {detail.resolucion_numero && `, resolución ${detail.resolucion_numero}`}
        {detail.resolucion_fecha && ` del ${detail.resolucion_fecha.split("-").reverse().join("-")}`}.{" "}
        {isAssisted(detail.origen, "resolucion", "resolucion_numero", "resolucion_fecha") && <AssistedMark />}
      </p>
      {detail.razones.length > 0 && isAssisted(detail.origen, "razones") && (
        <p className="assisted-caption">
          Razones del rechazo <AssistedMark />
        </p>
      )}
      {detail.razones.length > 0 && (
        <ol className="imiv-reasons">
          {detail.razones.map((r) => (
            <li key={r.n}>{r.texto}</li>
          ))}
        </ol>
      )}
    </>
  );
}

function Measures({ detail }: { detail: ImivDetail }) {
  const escenarios = [...new Set(detail.medidas.map((m) => m.escenario))];
  return (
    <>
      <p className="assisted-caption">
        Medidas que la resolución aprobatoria obliga a ejecutar <AssistedMark />
      </p>
      {escenarios.map((escenario) => (
        <div key={escenario ?? ""}>
          {escenario && <h3 className="imiv-subhead">{escenario}</h3>}
          <ol className="imiv-reasons">
            {detail.medidas
              .filter((m) => m.escenario === escenario)
              .map((m, i) => (
                <li key={`${m.n}-${i}`}>
                  <b>{MEASURE_TYPE_LABEL[m.tipo]}.</b> {m.descripcion}{" "}
                  <span className="imiv-meta">
                    {[m.ubicacion, m.etapa, m.plazo, m.pagina !== null ? `p. ${m.pagina}` : null].filter(Boolean).join(" · ")}
                    {m.aproximada && " · texto leído de una capa con letras cambiadas, verificado palabra a palabra"}
                  </span>
                </li>
              ))}
          </ol>
        </div>
      ))}
    </>
  );
}

const TAB_TO_VIEW: Record<Tab, (props: { detail: ImivDetail }) => React.ReactNode> = {
  pronostico: Forecast,
  conteos: Counts,
  modelo: Model,
  resolucion: Resolution,
  medidas: Measures,
};

/**
 * Ficha del estudio IMIV abierto en el mapa: encabezado con dictamen, cifras clave, pestañas de datos,
 * proyectos parecidos y documentos fuente.
 * Args: study (estudio seleccionado), versions (versiones del mismo grupo), detail (ficha leída, o null),
 * loading/failed (estado de carga), distanceM (distancia al terreno, o null), onOpenVersion (abrir otra versión),
 * onClose (cerrar la ficha).
 * Returns: la ficha como <aside>.
 */
export function ImivDossier({ study, versions, detail, loading, failed, distanceM, onOpenVersion, onClose }: Props) {
  const others = versions.filter((v) => v.id !== study.id);
  const tabs = detail ? tabsWithData(detail) : [];
  const [picked, setPicked] = useState<Tab | null>(null);
  const [showAllSimilar, setShowAllSimilar] = useState(false);
  const tab = picked && tabs.includes(picked) ? picked : tabs[0];
  const folder = safeFolderUrl(study.carpeta);
  const place = detail?.direccion ? `${detail.direccion}, ${study.comuna ?? ""}`.replace(/, $/, "") : study.comuna;
  const badgeLabel = study.resolucion ? RESOLUCION_BADGE[study.resolucion] : null;
  const TabView = tab ? TAB_TO_VIEW[tab] : null;
  const similarItems = detail?.similares ?? [];
  const similarVisible = showAllSimilar ? similarItems : similarItems.slice(0, SIMILARES_VISIBLE);
  const hasDocuments = Boolean(folder) || Boolean(detail && detail.fuentes.length > 0);
  return (
    <aside className="inspector dossier panel" aria-labelledby="dossier-title">
      <header>
        <h2 id="dossier-title" className="with-icon">
          <Icon name="imiv" className="inspector-icon" />
          {stripStatusSuffix(study.nombre)}
        </h2>
        <button type="button" className="close" onClick={onClose} aria-label="Cerrar ficha">
          ×
        </button>
      </header>
      <div className="dossier-badge-row">
        <span className={`status-tag dossier-badge dossier-badge-${study.resolucion ?? "desconocido"}`}>
          {badgeLabel ?? "Sin resolución leída"}
        </span>
        {isAssisted(study.origen, "resolucion") && <AssistedMark />}
      </div>
      <div className="dossier-meta">
        <p className="dossier-meta-line">
          {study.tipo} · {study.fecha.slice(0, 4)}
        </p>
        {study.consultora && <p className="dossier-meta-line">{study.consultora}</p>}
        {place && <p className="dossier-meta-line">{place}</p>}
        {distanceM !== null && <p className="dossier-meta-line">A {formatDistance(distanceM)} de tu terreno</p>}
      </div>
      {others.length > 0 && (
        <p className="imiv-meta dossier-versions">
          Otras versiones:{" "}
          {others.map((v, i) => (
            <span key={v.id}>
              {i > 0 && ", "}
              <button type="button" className="link" onClick={() => onOpenVersion(v.id)}>
                {versionSummary(v)}
              </button>
            </span>
          ))}
        </p>
      )}
      <KeyFigures study={study} versions={versions} detail={detail} />
      {loading && <p className="inspector-note">Cargando la ficha…</p>}
      {failed && <p className="scenario-error">No se pudo cargar la ficha de este informe.</p>}
      {!loading && !failed && !tabs.length && <p className="inspector-note">No se leyeron datos de este informe.</p>}
      {tabs.length > 0 && (
        <>
          <div className="dossier-tabs" role="tablist" aria-label="Secciones del informe">
            {TABS.filter((t) => tabs.includes(t.id)).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`dossier-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="dossier-panel"
                onClick={() => setPicked(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div id="dossier-panel" className="dossier-panel" role="tabpanel" aria-labelledby={`dossier-tab-${tab}`}>
            {TabView && detail && <TabView detail={detail} />}
          </div>
        </>
      )}
      {detail && (
        <section className="dossier-similar">
          <h3 className="dossier-similar-head">
            Proyectos parecidos {detail.similares.some((s) => s.por_que) && <AssistedMark />}
          </h3>
          <p className="dossier-hint">
            {detail.similares.length
              ? "Similares en base a sus características."
              : "Ni la ficha ni el nombre del informe dicen sus usos, así que no se puede comparar."}
          </p>
          {detail.similares.length > 0 && (
            <>
              <ul className="dossier-similar-list">
                {similarVisible.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="link imiv-similar" onClick={() => onOpenVersion(s.id)}>
                      {s.nombre ?? s.id}
                    </button>
                    {s.por_que && <span className="imiv-meta imiv-similar-reason">{s.por_que}</span>}
                  </li>
                ))}
              </ul>
              {detail.similares.length > SIMILARES_VISIBLE && (
                <button
                  type="button"
                  className="dossier-more"
                  aria-expanded={showAllSimilar}
                  onClick={() => setShowAllSimilar((v) => !v)}
                >
                  {showAllSimilar ? "Mostrar menos" : `Ver ${detail.similares.length - SIMILARES_VISIBLE} más`}
                </button>
              )}
            </>
          )}
        </section>
      )}
      {hasDocuments && (
        <footer className="dossier-documents">
          <h3 className="dossier-documents-head">Documentos</h3>
          {folder && (
            <p className="dossier-doc-link">
              <a className="link" href={folder} target="_blank" rel="noopener noreferrer">
                Abrir carpeta en la Biblioteca del MTT
              </a>
            </p>
          )}
          {detail && detail.fuentes.length > 0 && (
            <details className="dossier-sources">
              <summary>Archivos fuente ({detail.fuentes.length})</summary>
              <ul>
                {detail.fuentes.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </details>
          )}
        </footer>
      )}
    </aside>
  );
}
