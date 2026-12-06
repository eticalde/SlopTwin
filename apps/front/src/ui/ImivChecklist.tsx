import type { ProjectResult } from "../project";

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

/** Períodos que exige analizar el art. 3.2.5 según la categoría. */
const PERIODOS_EXIGIDOS: Record<string, number> = { Intermedio: 2, Mayor: 3 };

const MEDICIONES =
  "Los conteos de terreno son obligatorios: martes, miércoles o jueves con clases, entre marzo y noviembre (art. 3.2.4).";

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
        ? `Área de influencia de ${m.tramos_area} tramos y corte temporal listos. El IMIV ${categoria.toLowerCase()} analiza ${exigidos} períodos y Inercia simuló ${simulados}.`
        : `Área de influencia de ${m.tramos_area} tramos y ${simulados} períodos críticos.`,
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
        ? "Autos: cumple el costo social y la saturación (art. 3.6.11). Peatones, ciclistas y buses los revisa el consultor."
        : "Autos: no cumple el costo social o la saturación (art. 3.6.11). Peatones, ciclistas y buses los revisa el consultor.",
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
    { letra: "e", nombre: "Área de influencia", nota: `${result.metricas.tramos_area} tramos alrededor del proyecto.`, estado: "listo" },
    { letra: "f", nombre: "Situación actual", nota: "Calles, paraderos y tránsito del entorno, desde el modelo.", estado: "parcial" },
    {
      letra: "g",
      nombre: "Situación con proyecto mitigado",
      nota: "Con las medidas obligatorias que le aplican (art. 1.3.2), dibujadas en planta.",
      estado: "titular",
    },
    { letra: "h", nombre: "Etapas con mitigaciones parciales", nota: "Solo si el proyecto se construye por etapas.", estado: "titular" },
    { letra: "i", nombre: "Garantía de las obras de mitigación", nota: "Solo si corresponde.", estado: "titular" },
    { letra: "j", nombre: "Anexo digital", nota: "Planimetría actual y con proyecto mitigado.", estado: "parcial" },
  ];
}

/** Los puntos del contenido mínimo (art. 3.1.2 o 2.1.2) con lo que aporta Inercia en cada uno. */
export function imivItems(result: ProjectResult): Item[] {
  const categoria = result.metricas.categoria_imiv;
  return categoria === "Básico" ? basico(result) : intermedioMayor(result, categoria);
}

function Summary({ items }: { items: Item[] }) {
  const count = (estados: ItemStatus[]) => items.filter((i) => estados.includes(i.estado)).length;
  const groups = [
    { key: "listo", n: count(["listo"]), label: "los cubre Inercia" },
    { key: "parcial", n: count(["parcial"]), label: "en parte" },
    { key: "resto", n: count(["falla", "pendiente", "titular"]), label: "faltan" },
  ];
  return (
    <div className="imiv-summary">
      <div className="imiv-bar" aria-hidden="true">
        {groups.map((g) => g.n > 0 && <span key={g.key} className={`imiv-bar-${g.key}`} style={{ flexGrow: g.n }} />)}
      </div>
      <p>
        De los {items.length} puntos que exige el reglamento, <strong>{groups[0].n} los cubre Inercia</strong>, {groups[1].n} en
        parte y {groups[2].n} faltan.
      </p>
    </div>
  );
}

export function ImivChecklist({ result }: { result: ProjectResult }) {
  const m = result.metricas;
  if (m.viajes_auto_punta < 20) {
    return (
      <section className="evaluation-section imiv">
        <h3>No requiere IMIV</h3>
        <p className="scenario-hint">
          Genera menos de 20 autos por hora en su punta. Tampoco debe pasar los 40 viajes por hora en otros modos, que Inercia no
          simula (art. 1.2.6).
        </p>
      </section>
    );
  }
  const categoria = m.categoria_imiv;
  const esBasico = categoria === "Básico";
  const items = imivItems(result);
  return (
    <section className="evaluation-section imiv" aria-labelledby="imiv-title">
      <h3 id="imiv-title">Qué debe traer el IMIV {categoria.toLowerCase()}</h3>
      <dl className="imiv-facts">
        <div>
          <dt>Lo elabora</dt>
          <dd>{esBasico ? "El arquitecto del proyecto o un consultor inscrito" : "Un consultor inscrito en la Subsecretaría de Transportes"}</dd>
        </div>
        <div>
          <dt>Lo evalúa</dt>
          <dd>{esBasico ? "El Director de Tránsito municipal, en 45 días" : "La SEREMITT, en 60 días corridos"}</dd>
        </div>
        <div>
          <dt>Se ingresa en</dt>
          <dd>El SEIM, con los flujos del proyecto</dd>
        </div>
      </dl>
      <Summary items={items} />
      <ol className="imiv-list">
        {items.map((item) => (
          <li key={item.letra} className={`imiv-item imiv-${item.estado}`}>
            <span className="imiv-letter" aria-hidden="true">
              {item.letra}
            </span>
            <div>
              <p className="imiv-name">{item.nombre}</p>
              <p className="imiv-note">{item.nota}</p>
            </div>
            <span className="imiv-status">
              <span className="imiv-mark" aria-hidden="true">
                {STATUS[item.estado].mark}
              </span>
              {STATUS[item.estado].label}
            </span>
          </li>
        ))}
      </ol>
      <p className="imiv-source">
        Contenido mínimo del DS 30/2017 MTT, art. {esBasico ? "2.1.2" : "3.1.2"}.
      </p>
    </section>
  );
}
