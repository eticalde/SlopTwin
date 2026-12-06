import { useState } from "react";
import {
  explainOptimization,
  optimizeProject,
  type Candidate,
  type Explanation,
  type Optimization,
  type ProjectRequest,
} from "../project";
import { StatusTag } from "./status";

const integer = new Intl.NumberFormat("es-CL");
const seconds = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 1 });

interface Props {
  request: ProjectRequest;
  /** Lo que encontró la última búsqueda para este proyecto; null si no se ha buscado. */
  result: Optimization | null;
  /** La justificación de esas opciones; null si no se ha pedido. */
  explanation: Explanation | null;
  onResult: (result: Optimization) => void;
  onExplanation: (explanation: Explanation) => void;
  onApply: (option: Candidate) => void;
}

function Measures({ c }: { c: Candidate }) {
  if (!c.medidas.length) return <dd>Sin obras viales.</dd>;
  return (
    <>
      {c.medidas.map((m) => (
        <dd key={m.motivo + m.calles.join()}>
          {m.motivo} en {m.calles.join(", ")}: {integer.format(m.uf)} UF.
        </dd>
      ))}
      {c.requiere_uoct && <dd className="norma">Los semáforos los aprueba el Centro de control de semáforos; el desarrollador los propone y los paga.</dd>}
    </>
  );
}

// Texto simple: el resumen y una línea por medida, con el mismo estilo que el resto del panel.
function Explanation({ text }: { text: string }) {
  const lines = text.replace(/\*\*/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <dl className="summary-list">
      <div>
        <dt>Por qué estas opciones</dt>
        {lines.map((l, i) => (
          <dd key={i}>{l.replace(/^[-•]\s*/, "")}</dd>
        ))}
      </div>
    </dl>
  );
}

/**
 * Busca cómo hacer que el proyecto cumpla: prueba accesos, estacionamientos y obras, y deja usar una opción.
 *
 * Args:
 *   request: el proyecto que se optimiza.
 *   result: lo que encontró la última búsqueda.
 *   explanation: la justificación de esas opciones.
 *   onResult: guarda el resultado de una búsqueda.
 *   onExplanation: guarda la justificación.
 *   onApply: lleva una opción al proyecto.
 *
 * Returns:
 *   El botón de búsqueda o las opciones encontradas.
 */
export function Optimizer({ request, result, explanation, onResult, onExplanation, onApply }: Props) {
  const [busy, setBusy] = useState<"optimizar" | "explicar" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = <T,>(kind: "optimizar" | "explicar", call: () => Promise<T>, done: (value: T) => void) => {
    setBusy(kind);
    setError(null);
    call()
      .then(done)
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(null));
  };

  if (!result) {
    return (
      <>
        <p className="scenario-hint">
          Prueba los accesos cercanos, con y sin semáforo nuevo, desde los estacionamientos que quieres hasta el mínimo legal. A los que no cumplen
          les suma obras con su costo en UF, y muestra la opción más barata para cada nivel de estacionamientos.
        </p>
        <button type="button" className="secondary" disabled={busy !== null} onClick={() => run("optimizar", () => optimizeProject(request), onResult)}>
          {busy ? "Buscando…" : "Buscar cómo cumplir"}
        </button>
        {error && <p className="scenario-hint">{error}</p>}
      </>
    );
  }

  // Lo que el mapa está simulando: lo que eligió el usuario o, si no eligió, lo que usó el optimizador como partida.
  const enUso = {
    acceso: request.caracteristicas.acceso ?? result.actual.acceso,
    estacionamientos: request.caracteristicas.estacionamientos ?? result.estacionamientos_deseados,
  };
  return (
    <>
      <p className="scenario-hint">
        Probó {result.candidatos} combinaciones en {seconds.format(result.segundos)} s.{" "}
        {result.estacionamientos_minimo !== null &&
          `Mínimo legal: ${integer.format(result.estacionamientos_minimo)} estacionamientos (PRMS art. 7.1.2.9, 1 cada 75 m² útiles).`}{" "}
        Tu diseño, sin obras, {result.actual.cumple_sin_obras ? "ya cumple." : "no cumple."}
      </p>
      <dl className="summary-list">
        {result.frontera.map((c) => (
          <div key={c.estacionamientos}>
            <dt>
              {integer.format(c.estacionamientos)} estacionamientos, acceso por {c.acceso}
              {c.semaforo_nuevo && " con semáforo nuevo"}
              <StatusTag verdict={c.cumple ? "cumple" : "falla"} />
            </dt>
            <Measures c={c} />
            <dd className="norma">
              {integer.format(c.costo_uf)} UF en obras. Costo social +{c.costo_social_max} %
              {c.tramos_sobre_tope > 0 && `; ${c.tramos_sobre_tope} ${c.tramos_sobre_tope === 1 ? "tramo sigue" : "tramos siguen"} sobre el tope`}.
            </dd>
            <dd>
              {c.acceso === enUso.acceso && c.estacionamientos === enUso.estacionamientos && c.obras.length === (request.caracteristicas.obras?.length ?? 0) ? (
                <span className="panel-meta">En uso en el mapa</span>
              ) : (
                <button type="button" className="secondary" onClick={() => onApply(c)}>
                  Usar esta opción
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p className="scenario-hint">
        Al usar una opción, el proyecto toma su acceso, sus estacionamientos y sus obras, y el veredicto y el mapa se vuelven a simular. Si después
        cambias el acceso o los estacionamientos a mano, las obras se descartan.
      </p>

      {explanation ? (
        <div>
          <Explanation text={explanation.texto} />
          <details className="disclosure panel-section">
            <summary>Qué leyó el agente ({explanation.pasos.length} búsquedas)</summary>
            <ol>
              {explanation.pasos.map((p, i) => (
                <li key={i}>
                  {p.norma}: «{p.consulta}» → {p.encontrado.join("; ") || "nada"}
                </li>
              ))}
            </ol>
            {explanation.citas_descartadas > 0 && <p>{explanation.citas_descartadas} citas descartadas por no aparecer en la ley.</p>}
          </details>
        </div>
      ) : (
        <button
          type="button"
          className="secondary"
          disabled={busy !== null}
          onClick={() => run("explicar", () => explainOptimization(result), onExplanation)}
        >
          {busy === "explicar" ? "El agente está leyendo la normativa…" : "Explicar y justificar con la norma"}
        </button>
      )}
      {error && <p className="scenario-hint">{error}</p>}
    </>
  );
}
