import type { ProjectResult } from "../project";
import { ITEM_TO_TASK, type Task, TaskTag, TASKS } from "./status";

export type ItemStatus = "listo" | "parcial" | "falla" | "pendiente" | "titular";

export interface Item {
  letra: string;
  nombre: string;
  nota: string;
  estado: ItemStatus;
}

export const STATUS: Record<ItemStatus, { label: string; mark: string }> = {
  listo: { label: "Lo cubre Inercia", mark: "✓" },
  parcial: { label: "En parte", mark: "◐" },
  falla: { label: "No cumple", mark: "✕" },
  pendiente: { label: "Por hacer", mark: "!" },
  titular: { label: "Lo aporta el titular", mark: "○" },
};

/** Autos por hora en la punta desde los que el proyecto requiere IMIV. */
export const IMIV_MIN_TRIPS = 20;

/** Períodos que exige analizar el art. 3.2.5 según la categoría. */
export const PERIODOS_EXIGIDOS: Record<string, number> = { Intermedio: 2, Mayor: 3 };

/** Ancla de quién hace y quién revisa el informe, y de la lista de lo que debe traer, dentro de la página del trámite. */
export const IMIV_FACTS_ID = "imiv-facts";
export const IMIV_CHECKLIST_ID = "imiv-title";

const MEDICIONES = "Los conteos de terreno son obligatorios: martes, miércoles o jueves con clases, entre marzo y noviembre.";

function intermedioMayor(result: ProjectResult, categoria: string): Item[] {
  const { metricas: m, caracteristicas: c } = result;
  const simulados = Object.keys(result.periodos).length;
  const exigidos = PERIODOS_EXIGIDOS[categoria] ?? 3;
  const faltanPeriodos = simulados < exigidos;
  return [
    {
      letra: "a",
      nombre: "Declaración del tipo de informe",
      nota: "IMIV de un único proyecto.",
      estado: "listo",
    },
    {
      letra: "b",
      nombre: "Ficha resumen del proyecto",
      nota: `${result.nombre}, ${c.superficie_m2.toLocaleString("es-CL")} m² y ${c.estacionamientos.toLocaleString("es-CL")} estacionamientos.`,
      estado: "listo",
    },
    {
      letra: "c",
      nombre: "Esquema del proyecto",
      nota: "Terreno y acceso ya están en el mapa. Faltan las vías internas, los estacionamientos y las distancias a los cruces, acotadas.",
      estado: "parcial",
    },
    {
      letra: "d",
      nombre: "Certificado de informaciones previas",
      nota: "Lo emite la Dirección de Obras Municipales.",
      estado: "titular",
    },
    {
      letra: "e",
      nombre: "Definiciones iniciales",
      nota: faltanPeriodos
        ? `Zona estudiada de ${m.tramos_area} cuadras y año de referencia listos. El IMIV ${categoria.toLowerCase()} analiza ${exigidos} períodos y Inercia simuló ${simulados}.`
        : `Zona estudiada de ${m.tramos_area} cuadras y ${simulados} períodos críticos.`,
      estado: faltanPeriodos ? "parcial" : "listo",
    },
    {
      letra: "f",
      nombre: "Situación actual",
      nota: `Modelo calibrado con conteos de estudios aprobados. ${MEDICIONES}`,
      estado: "parcial",
    },
    {
      letra: "g",
      nombre: "Situación base",
      nota: "Red sin el proyecto, con la demanda de cada período.",
      estado: "listo",
    },
    {
      letra: "h",
      nombre: "Situación con proyecto",
      nota: "Viajes del proyecto repartidos en la red y su efecto en cada tramo.",
      estado: "listo",
    },
    {
      letra: "i",
      nombre: "Cuantificación de impactos",
      nota: m.cumple
        ? "Autos: cumple la demora total en la zona y las cuadras al límite. Peatones, ciclistas y buses los revisa el consultor."
        : "Autos: no cumple la demora total en la zona o las cuadras al límite. Peatones, ciclistas y buses los revisa el consultor.",
      estado: m.cumple ? "parcial" : "falla",
    },
    {
      letra: "j",
      nombre: "Situación con proyecto mitigado",
      nota: m.cumple
        ? "Bastan las medidas obligatorias. Se dibujan en un plano 1:1.000."
        : "Hay que proponer medidas hasta cumplir y modelarlas. Prueba otro acceso o un tamaño menor en «Cuánto proyecto cabe».",
      estado: m.cumple ? "titular" : "pendiente",
    },
    {
      letra: "k",
      nombre: "Etapas con mitigaciones parciales",
      nota: "Solo si el proyecto se construye por etapas.",
      estado: "titular",
    },
    {
      letra: "l",
      nombre: "Garantía de las obras de mitigación",
      nota: "Solo si las obras se terminan después de la recepción.",
      estado: "titular",
    },
    {
      letra: "m",
      nombre: "Anexo digital",
      nota: "Los modelos de Inercia sirven de base. La planimetría y las mediciones las agrega el consultor.",
      estado: "parcial",
    },
  ];
}

function basico(result: ProjectResult): Item[] {
  const { caracteristicas: c } = result;
  return [
    { letra: "a", nombre: "Declaración del tipo de informe", nota: "IMIV de un único proyecto.", estado: "listo" },
    {
      letra: "b",
      nombre: "Ficha resumen del proyecto",
      nota: `${result.nombre}, ${c.superficie_m2.toLocaleString("es-CL")} m² y ${c.estacionamientos.toLocaleString("es-CL")} estacionamientos.`,
      estado: "listo",
    },
    {
      letra: "c",
      nombre: "Esquema del proyecto",
      nota: "Terreno y acceso ya están en el mapa. Faltan las vías internas y las distancias a los cruces, acotadas.",
      estado: "parcial",
    },
    { letra: "d", nombre: "Certificado de informaciones previas", nota: "Lo emite la Dirección de Obras Municipales.", estado: "titular" },
    { letra: "e", nombre: "Área de influencia", nota: `Zona estudiada: ${result.metricas.tramos_area} cuadras alrededor del proyecto.`, estado: "listo" },
    { letra: "f", nombre: "Situación actual", nota: "Calles, paraderos y tránsito del entorno, desde el modelo.", estado: "parcial" },
    {
      letra: "g",
      nombre: "Situación con proyecto mitigado",
      nota: "Con las medidas obligatorias que le aplican, dibujadas en planta.",
      estado: "titular",
    },
    { letra: "h", nombre: "Etapas con mitigaciones parciales", nota: "Solo si el proyecto se construye por etapas.", estado: "titular" },
    { letra: "i", nombre: "Garantía de las obras de mitigación", nota: "Solo si corresponde.", estado: "titular" },
    { letra: "j", nombre: "Anexo digital", nota: "Planimetría actual y con proyecto mitigado.", estado: "parcial" },
  ];
}

/**
 * Si el proyecto atrae suficientes autos en su punta para requerir IMIV.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   true si requiere IMIV.
 */
export function requiresImiv(result: ProjectResult): boolean {
  return result.metricas.viajes_auto_punta >= IMIV_MIN_TRIPS;
}

/** Los puntos del contenido mínimo (art. 3.1.2 o 2.1.2) con lo que aporta Inercia en cada uno. */
export function imivItems(result: ProjectResult): Item[] {
  const categoria = result.metricas.categoria_imiv;
  return categoria === "Básico" ? basico(result) : intermedioMayor(result, categoria);
}

/**
 * Quién hace y quién revisa el IMIV de una categoría.
 *
 * Args:
 *   categoria: categoría del IMIV que entrega el modelo.
 *
 * Returns:
 *   Quién lo elabora, quién lo evalúa, su plazo en palabras y en días, y dónde se ingresa.
 */
export function imivFacts(categoria: string) {
  const basic = categoria === "Básico";
  return {
    elabora: basic ? "El arquitecto del proyecto o un consultor inscrito" : "Un consultor inscrito en la Subsecretaría de Transportes",
    revisa: basic ? "el Director de Tránsito municipal" : "la SEREMI de Transportes",
    plazo: basic ? "45 días" : "60 días corridos",
    dias: basic ? 45 : 60,
    ingreso: "El sistema de ingreso del IMIV, con los flujos del proyecto",
  };
}

/**
 * Cuántos puntos del contenido mínimo hay en cada estado.
 *
 * Args:
 *   items: puntos del contenido mínimo.
 *
 * Returns:
 *   La cantidad por estado del trámite.
 */
export function taskCounts(items: Item[]): Record<Task, number> {
  const counts: Record<Task, number> = { falta: 0, parte: 0, listo: 0 };
  for (const item of items) counts[ITEM_TO_TASK[item.estado]]++;
  return counts;
}

function ItemRow({ item }: { item: Item }) {
  return (
    <li className={`imiv-item imiv-${item.estado}`}>
      <span className="imiv-letter" aria-hidden="true">
        {item.letra}
      </span>
      <div>
        <p className="imiv-name">{item.nombre}</p>
        <p className="imiv-note">
          {item.estado === "titular" && "Lo aporta el titular. "}
          {item.nota}
        </p>
      </div>
      <TaskTag task={ITEM_TO_TASK[item.estado]} />
    </li>
  );
}

/**
 * Lo que debe traer el IMIV: quién lo hace, lo que falta y lo que está en parte; lo listo queda plegado.
 *
 * Args:
 *   result: el resultado de la simulación.
 *
 * Returns:
 *   El trámite, o una línea si el proyecto no requiere IMIV.
 */
export function ImivChecklist({ result }: { result: ProjectResult }) {
  const m = result.metricas;
  if (!requiresImiv(result)) {
    return (
      <p className="scenario-hint">
        No requiere IMIV: genera menos de {IMIV_MIN_TRIPS} autos por hora en su punta. Tampoco debe pasar los 40 viajes por hora en otros modos, que
        Inercia no simula.
      </p>
    );
  }
  const categoria = m.categoria_imiv;
  const facts = imivFacts(categoria);
  const items = imivItems(result);
  const counts = taskCounts(items);
  const ofTask = (task: Task) => items.filter((i) => ITEM_TO_TASK[i.estado] === task);
  return (
    <section className="imiv" aria-labelledby={IMIV_CHECKLIST_ID}>
      <dl className="imiv-facts" id={IMIV_FACTS_ID} tabIndex={-1}>
        <div>
          <dt>Lo elabora</dt>
          <dd>{facts.elabora}</dd>
        </div>
        <div>
          <dt>Lo evalúa</dt>
          <dd>
            {facts.revisa[0].toUpperCase() + facts.revisa.slice(1)}, en {facts.plazo}
          </dd>
        </div>
        <div>
          <dt>Se ingresa en</dt>
          <dd>{facts.ingreso}</dd>
        </div>
      </dl>
      <h3 id={IMIV_CHECKLIST_ID} className="panel-subhead" tabIndex={-1}>
        Qué debe traer el IMIV {categoria.toLowerCase()}
      </h3>
      <div className="imiv-summary">
        <div className="imiv-bar" aria-hidden="true">
          {TASKS.map((t) => counts[t] > 0 && <span key={t} className={`imiv-bar-${t}`} style={{ flexGrow: counts[t] }} />)}
        </div>
        <p>
          De {items.length} puntos: <strong>{counts.listo} listos</strong>, {counts.parte} en parte y {counts.falta} faltan.
        </p>
      </div>
      <ol className="imiv-list">
        {[...ofTask("falta"), ...ofTask("parte")].map((item) => (
          <ItemRow key={item.letra} item={item} />
        ))}
      </ol>
      {counts.listo > 0 && (
        <details className="disclosure rule-group">
          <summary>
            <TaskTag task="listo" /> <span className="rule-group-plain">({counts.listo})</span>
          </summary>
          <ol className="imiv-list">
            {ofTask("listo").map((item) => (
              <ItemRow key={item.letra} item={item} />
            ))}
          </ol>
        </details>
      )}
      <p className="rule-source">Fuente: contenido mínimo del DS 30/2017 MTT, art. {categoria === "Básico" ? "2.1.2" : "3.1.2"}.</p>
    </section>
  );
}
