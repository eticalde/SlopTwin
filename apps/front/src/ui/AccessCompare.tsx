import { useEffect, useRef, useState } from "react";
import type { ProjectRequest } from "../project";
import { compararAccesos, type AccesoComparado, type ComparacionAccesos } from "../accesos";
import { decimal, integer } from "./movilidad/format";
import { signed } from "./ResultsPanel";

const claseToLabel: Record<AccesoComparado["veredicto"]["clase"], string> = {
  referencia: "Actual",
  igual: "Igual",
  alivia: "Alivia",
  traslada: "Traslada",
  empeora: "Empeora",
};

/** Nombre del acceso; las ramplas a la autopista se leen como tal. */
function accesoLabel(acceso: AccesoComparado) {
  return acceso.es_autopista ? `Rampa nueva a ${acceso.calle}` : acceso.calle;
}

function colaTotal(acceso: AccesoComparado) {
  return Object.values(acceso.cola_m).reduce((sum, metros) => sum + metros, 0);
}

interface Props {
  request: ProjectRequest;
  current: string | undefined;
  onPick: (acceso: string) => void;
}

/**
 * Compara el proyecto con cada acceso candidato: ¿alivia la fila o la traslada a otras calles?
 *
 * Args:
 *   request: el proyecto, como lo entiende el modelo.
 *   current: acceso que está en el mapa ahora.
 *   onPick: elige un acceso para el mapa.
 *
 * Returns:
 *   La comparación de accesos: botón, tabla y la estimación de peajes de la concesión.
 */
export function AccessCompare({ request, current, onPick }: Props) {
  const [data, setData] = useState<ComparacionAccesos | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);

  const run = () => {
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    setBusy(true);
    setError(null);
    compararAccesos(request, next.signal)
      .then((result) => {
        if (next.signal.aborted) return;
        setData(result);
      })
      .catch((err: Error) => {
        if (err.name === "AbortError") return;
        setError(err.message);
      })
      .finally(() => {
        if (!next.signal.aborted) setBusy(false);
      });
  };

  // La comparación arranca sola al abrir la pestaña; en StrictMode el efecto corre dos veces y la corrida anterior se cancela.
  useEffect(() => {
    run();
    // Solo en el montaje; el botón vuelve a correr la comparación a mano.
  }, []);

  const destaque = data?.accesos.find((a) => a.veredicto.clase !== "referencia" && (a.veredicto.clase === "traslada" || a.veredicto.clase === "alivia"));
  const concesion = data?.accesos.find((a) => a.concesion)?.concesion ?? null;
  const concesionAccess = data?.accesos.find((a) => a.concesion);

  return (
    <div className="access-compare">
      <p className="scenario-hint">Mismo proyecto y misma demanda con cada acceso: ¿alivia la fila o la traslada a otras calles?</p>
      <button type="button" className="secondary" disabled={busy} onClick={run}>
        {busy ? "Comparando…" : data ? "Volver a comparar" : "Comparar accesos"}
      </button>
      {error && (
        <p className="scenario-error" role="alert">
          {error}
        </p>
      )}
      {data && (
        <>
          <p className="scenario-hint">
            Probó {data.accesos.length} accesos en {data.segundos} s. Terreno de {integer.format(data.superficie_m2)} m²,{" "}
            {integer.format(data.viajes_auto_punta)} autos por hora en punta.
          </p>
          <div className="access-compare-table-wrap">
            <table className="access-compare-table">
              <thead>
                <tr>
                  <th scope="col">Acceso</th>
                  <th scope="col">Veredicto</th>
                  <th scope="col">Costo social</th>
                  <th scope="col">Tramos sobre 85 %</th>
                  <th scope="col">Autos en barrio</th>
                  <th scope="col">Cola extra</th>
                  <th scope="col"><span className="visually-hidden">Acción</span></th>
                </tr>
              </thead>
              <tbody>
                {data.accesos.map((a) => (
                  <tr key={a.calle}>
                    <th scope="row">{accesoLabel(a)}</th>
                    <td>
                      <span className={`access-compare-chip ${a.veredicto.clase}`}>{claseToLabel[a.veredicto.clase]}</span>
                      <small className="access-compare-texto">{a.veredicto.texto}</small>
                    </td>
                    <td>{signed.format(a.costo_social_max)} %</td>
                    <td>
                      {a.tramos_sobre_tope}
                      {a.tramos_nuevos > 0 && <small className="access-compare-sub">({a.tramos_nuevos} nuevos)</small>}
                    </td>
                    <td>{decimal.format(a.pct_local_max)} %</td>
                    <td>
                      {integer.format(colaTotal(a))} m
                      {a.cola_peor && <small className="access-compare-sub">{a.cola_peor.nombre}</small>}
                    </td>
                    <td>
                      {a.calle === current ? (
                        <button type="button" className="secondary" disabled>
                          En el mapa
                        </button>
                      ) : (
                        <button type="button" className="secondary" onClick={() => onPick(a.calle)}>
                          Usar en el mapa
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {destaque && (
            <p className="access-compare-headline">
              {destaque.es_autopista ? `Con la rampa nueva a ${destaque.calle}` : `Con el acceso por ${destaque.calle}`}: {destaque.veredicto.texto}
            </p>
          )}
          {concesion && concesionAccess && (
            <section className="access-compare-concesion" aria-label="Peajes de la concesión">
              <h4>Peajes de la concesión (estimación)</h4>
              <p className="access-compare-sub">{accesoLabel(concesionAccess)}</p>
              <dl className="access-compare-ledger">
                <div>
                  <dt>Pasadas nuevas por día</dt>
                  <dd>{integer.format(concesion.pasadas_nuevas_dia)}</dd>
                </div>
                <div>
                  <dt>UF por año</dt>
                  <dd>{integer.format(concesion.ingreso_uf_anio)} UF</dd>
                </div>
                <div>
                  <dt>Años de peaje hasta el fin de la concesión (desde {concesion.anio_apertura})</dt>
                  <dd>{integer.format(Math.max(0, concesion.fin_concesion - concesion.anio_apertura))}</dd>
                </div>
                <div>
                  <dt>UF hasta el fin</dt>
                  <dd>{integer.format(concesion.ingreso_uf_hasta_fin)} UF</dd>
                </div>
                <div>
                  <dt>Rampa</dt>
                  <dd>
                    {integer.format(concesion.rampa_uf[0])}–{integer.format(concesion.rampa_uf[1])} UF
                  </dd>
                </div>
              </dl>
              <p className="access-compare-sub">Estimación del modelo, no una medición ni una proyección oficial.</p>
              {concesion.supuestos.length > 0 && (
                <details className="access-compare-lists">
                  <summary>Supuestos</summary>
                  <ul>
                    {concesion.supuestos.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </details>
              )}
              {concesion.fuentes.length > 0 && (
                <details className="access-compare-lists">
                  <summary>Fuentes</summary>
                  <ul>
                    {concesion.fuentes.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
