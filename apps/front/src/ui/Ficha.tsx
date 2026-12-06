import { useEffect, useRef, useState } from "react";
import { compararAccesos, type AccesoComparado, type ComparacionAccesos } from "../accesos";
import { SHORT_LABEL, type ProjectRequest, type ProjectResult } from "../project";
import { decimal, integer } from "./movilidad/format";
import { PERIOD_LABEL, signed } from "./ResultsPanel";
import { worstCostPeriod } from "./EvaluationPane";

// Cuántos supuestos del resultado entran a la ficha; los de la concesión se suman.
const MAX_SUPUESTOS = 5;

const claseToLabel: Record<AccesoComparado["veredicto"]["clase"], string> = {
  referencia: "Actual",
  igual: "Igual",
  alivia: "Alivia",
  traslada: "Traslada",
  empeora: "Empeora",
};

/** Nombre del acceso; las ramplas a la autopista se leen como tal. */
function accesoLabel(calle: string, esAutopista: boolean) {
  return esAutopista ? `Rampa nueva a ${calle}` : calle;
}

function colaTotal(acceso: AccesoComparado) {
  return Object.values(acceso.cola_m).reduce((sum, metros) => sum + metros, 0);
}

interface Props {
  result: ProjectResult;
  request: ProjectRequest;
  onClose: () => void;
}

/**
 * Ficha breve del proyecto: una página A4 para imprimir, sobre el mapa.
 *
 * Args:
 *   result: el resultado de la simulación, con las cifras del proyecto.
 *   request: el proyecto, como lo entiende el modelo, para comparar los accesos.
 *   onClose: cierra el diálogo.
 *
 * Returns:
 *   El diálogo con la ficha; se imprime solo la página con «Imprimir».
 */
export function Ficha({ result, request, onClose }: Props) {
  const [data, setData] = useState<ComparacionAccesos | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // La comparación se pide al montar; el diálogo vive solo mientras se imprime la ficha.
  useEffect(() => {
    const controller = new AbortController();
    compararAccesos(request, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) setData(d);
      })
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setError(err.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // Solo en el montaje; el proyecto no cambia mientras el diálogo está abierto.
  }, []);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const c = result.caracteristicas;
  const m = result.metricas;
  const criterios = result.criterios;
  const tope = Math.round(criterios.saturacion_max * 100);
  const worst = worstCostPeriod(result);
  const costValue = m.periodos[worst.name].costo_social_delta_pct;
  const [satName, satPeriod] = Object.entries(m.periodos).reduce((a, b) => (b[1].arcos_sobre_85.length > a[1].arcos_sobre_85.length ? b : a));
  const fallas = satPeriod.arcos_sobre_85;
  const nuevos = fallas.filter((f) => f.tipo === "nuevo").length;
  const yaSaturados = fallas.length - nuevos;
  const concesionAccess = data?.accesos.find((a) => a.concesion) ?? null;
  const concesion = concesionAccess?.concesion ?? null;
  const currentAccess = data?.accesos.find((a) => a.calle === c.acceso);
  const esRampa = currentAccess?.es_autopista ?? false;
  const queue = result.movilidad.colas.tramos[0];
  const localPct = result.movilidad.desvio_local.reparto_pct.local;
  const supuestos = [...result.supuestos.slice(0, MAX_SUPUESTOS), ...(concesion?.supuestos ?? [])];
  const fecha = new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });
  const verdict = result.promotor === "publico" ? (m.cumple ? "Suma" : "Resta") : m.cumple ? "Cumple" : "No cumple";

  return (
    <div className="ficha" role="dialog" aria-modal="true" aria-labelledby="ficha-title" ref={dialogRef} tabIndex={-1}>
      <div className="ficha-backdrop" aria-hidden="true" />
      <div className="ficha-page">
        <div className="ficha-actions">
          <button type="button" className="secondary" onClick={() => window.print()}>
            Imprimir
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            Cerrar
          </button>
        </div>

        <header className="ficha-head">
          <p className="ficha-kicker">Ficha breve</p>
          <h2 id="ficha-title">{result.nombre}</h2>
          <p className="ficha-meta">
            {SHORT_LABEL[result.tipo] ?? result.tipo} · {fecha}
          </p>
          <p className="ficha-disclaimer">Gemelo digital del tránsito · estimación de prefactibilidad, no reemplaza al IMIV firmado</p>
        </header>

        <section className="ficha-section" aria-label="Proyecto">
          <h3>Proyecto</h3>
          <dl className="ficha-grid">
            <div>
              <dt>Superficie construida</dt>
              <dd>{integer.format(c.superficie_m2)} m²</dd>
            </div>
            <div>
              <dt>Estacionamientos</dt>
              <dd>{integer.format(c.estacionamientos)}</dd>
            </div>
            <div>
              <dt>Acceso</dt>
              <dd>{accesoLabel(c.acceso, esRampa)}</dd>
            </div>
            <div>
              <dt>Autos en la hora punta</dt>
              <dd>{integer.format(m.viajes_auto_punta)} veh/h</dd>
            </div>
            <div>
              <dt>Categoría IMIV</dt>
              <dd>{m.categoria_imiv}</dd>
            </div>
          </dl>
        </section>

        <section className="ficha-section" aria-label="Veredicto">
          <h3>Veredicto</h3>
          <p className="ficha-verdict">
            <strong className={m.cumple ? "ficha-ok" : "ficha-fail"}>{verdict}</strong>
            <span>Criterios de tránsito DS 30</span>
          </p>
          <ul className="ficha-lines">
            <li>
              Costo social de la red: <strong>{signed.format(costValue)} %</strong> en la {worst.label}, contra un máximo de {criterios.costo_social_max_pct} %.
            </li>
            <li>
              Tramos sobre el {tope} %: <strong>{fallas.length}</strong> ({nuevos} nuevos, {yaSaturados} ya saturados)
              {fallas.length > 0 ? `, en la ${(PERIOD_LABEL[satName] ?? satName).toLowerCase()}` : ""}.
            </li>
          </ul>
        </section>

        <section className="ficha-section" aria-label="Comparación de accesos">
          <h3>¿Alivia la fila o la traslada?</h3>
          {loading && <p className="ficha-note">Comparando accesos…</p>}
          {error && (
            <p className="ficha-error" role="alert">
              {error}
            </p>
          )}
          {data && (
            <table className="ficha-table">
              <thead>
                <tr>
                  <th scope="col">Acceso</th>
                  <th scope="col">Veredicto</th>
                  <th scope="col">Costo social</th>
                  <th scope="col">Tramos sobre {tope} %</th>
                  <th scope="col">Cola extra</th>
                </tr>
              </thead>
              <tbody>
                {data.accesos.map((a) => (
                  <tr key={a.calle}>
                    <th scope="row">{accesoLabel(a.calle, a.es_autopista)}</th>
                    <td>
                      <span className={`access-compare-chip ${a.veredicto.clase}`}>{claseToLabel[a.veredicto.clase]}</span>
                      <small className="access-compare-texto">{a.veredicto.texto}</small>
                    </td>
                    <td>{signed.format(a.costo_social_max)} %</td>
                    <td>
                      {a.tramos_sobre_tope}
                      {a.tramos_nuevos > 0 && <small className="access-compare-sub">({a.tramos_nuevos} nuevos)</small>}
                    </td>
                    <td>{integer.format(colaTotal(a))} m</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {concesion && concesionAccess && (
          <section className="ficha-section" aria-label="Peajes de la concesión">
            <h3>Peajes de la concesión (estimación)</h3>
            <p className="ficha-note">{accesoLabel(concesionAccess.calle, concesionAccess.es_autopista)}</p>
            <ul className="ficha-lines">
              <li>
                Pasadas nuevas por día: <strong>{integer.format(concesion.pasadas_nuevas_dia)}</strong>
              </li>
              <li>
                UF por año: <strong>{integer.format(concesion.ingreso_uf_anio)} UF</strong>
              </li>
              <li>
                Hasta el fin de la concesión:{" "}
                <strong>
                  {integer.format(Math.max(0, concesion.fin_concesion - concesion.anio_apertura))} años · {integer.format(concesion.ingreso_uf_hasta_fin)} UF
                </strong>
              </li>
              <li>
                Rampa: <strong>{integer.format(concesion.rampa_uf[0])}–{integer.format(concesion.rampa_uf[1])} UF</strong>
              </li>
            </ul>
          </section>
        )}

        <section className="ficha-section" aria-label="Movilidad">
          <h3>Movilidad</h3>
          <ul className="ficha-lines">
            {queue && (
              <li>
                Cola más larga: <strong>{queue.nombre}</strong>, {integer.format(queue.cola_max_m)} m
              </li>
            )}
            <li>
              Autos del proyecto en calles locales: <strong>{decimal.format(localPct)} %</strong>
            </li>
          </ul>
        </section>

        {supuestos.length > 0 && (
          <section className="ficha-section" aria-label="Supuestos">
            <h3>Supuestos</h3>
            <ul className="ficha-supuestos">
              {supuestos.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
