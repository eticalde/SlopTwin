import { useEffect, useRef, useState } from "react";
import { StatusTag } from "../ui/status";

/** Reads the computed value of a CSS custom property, so the page can never drift from tokens.css. */
function useToken(name: string) {
  const ref = useRef<HTMLElement>(null);
  const [value, setValue] = useState("");
  useEffect(() => {
    if (ref.current) setValue(getComputedStyle(ref.current).getPropertyValue(name).trim());
  }, [name]);
  return { ref, value };
}

function Swatch({ token, use }: { token: string; use: string }) {
  const { ref, value } = useToken(token);
  return (
    <li className="ds-swatch">
      <span ref={ref} className="ds-swatch-color" style={{ background: `var(${token})` }} />
      <code>{token}</code>
      <span className="ds-value">{value}</span>
      <span className="ds-use">{use}</span>
    </li>
  );
}

function Mark({ line = "currentColor", square = "var(--marca)" }: { line?: string; square?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect x="36" y="18" width="20" height="20" rx="5" fill={square} />
      <path d="M8 12h13a8 8 0 0 1 8 8v18a8 8 0 0 0 8 8h19" fill="none" stroke={line} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const BRAND = [
  ["--marca", "Acción principal, enlaces, foco, proyecto en el mapa"],
  ["--marca-profunda", "Hover y texto sobre fondo suave"],
  ["--marca-suave", "Fondo de selección y de hover"],
  ["--marca-clara", "Marca sobre fondo oscuro"],
];
const NEUTRAL = [
  ["--tinta", "Texto, bordes de panel, botón seleccionado"],
  ["--grafito", "Texto secundario y etiquetas"],
  ["--linea-fuerte", "Bordes de campos"],
  ["--gris", "Marcas inactivas en el mapa, como un IMIV desistido"],
  ["--linea", "Separadores"],
  ["--plano", "Fondo del mapa"],
  ["--papel-fondo", "Fondo de la página"],
  ["--papel", "Superficie de paneles"],
];
const STATUS = [
  ["--ok", "Cumple: texto e íconos"],
  ["--ok-suave", "Cumple: fondo"],
  ["--alerta", "Parcial o por verificar: texto"],
  ["--alerta-fondo", "Parcial: barras y rellenos"],
  ["--alerta-suave", "Parcial: fondo"],
  ["--mal", "No cumple: texto e íconos"],
  ["--mal-suave", "No cumple: fondo"],
];
const SPEED = [
  ["--fluido", "Calle fluida"],
  ["--medio", "Calle lenta"],
  ["--lento", "Calle congestionada"],
];
const TYPE = [
  ["--t-xs", "Etiquetas, notas, ejes. Mínimo permitido."],
  ["--t-sm", "Texto de controles y de apoyo"],
  ["--t-md", "Texto base"],
  ["--t-lg", "Títulos de panel y de sección"],
  ["--t-xl", "Título de la evaluación"],
];
const TYPE_ROLES = [
  ["--type-title", "Título del panel o de la página", "Tránsito"],
  ["--type-subhead", "Título de una sección", "Proyectos parecidos"],
  ["--type-lead", "La frase que responde", "Cumple los dos criterios del DS 30"],
  ["--type-row", "Nombre de una fila o de un indicador", "Demora total en la zona"],
  ["--type-text", "Explicaciones y ayudas", "Cada cambio vuelve a simular."],
  ["--type-note", "Notas, rótulos de cifras, fuentes", "Fuente: DS 30/2017 MTT, art. 3.6.11"],
  ["--type-label", "Rótulos de campos, pestañas y grupos", "Veredicto por categoría"],
  ["--type-figure", "Cifra en una fila de cifras", "40.633"],
  ["--type-figure-big", "Cifra de un indicador", "+0,8"],
];
const SPACE = ["--s-1", "--s-2", "--s-3", "--s-4", "--s-5", "--s-6", "--s-7", "--s-8"];
const SECTIONS = [
  ["marca", "Marca"],
  ["color", "Color"],
  ["tipografia", "Tipografía"],
  ["espaciado", "Espaciado y forma"],
  ["componentes", "Componentes"],
  ["paneles", "Paneles"],
  ["reglas", "Reglas"],
];

function TypeRow({ token, use }: { token: string; use: string }) {
  const { ref, value } = useToken(token);
  return (
    <li>
      <span ref={ref} style={{ fontSize: `var(${token})` }}>Cuánto taco genera tu proyecto</span>
      <code>{token}</code>
      <span className="ds-value">{value}</span>
      <span className="ds-use">{use}</span>
    </li>
  );
}

function RoleRow({ token, use, sample }: { token: string; use: string; sample: string }) {
  return (
    <li>
      <span style={{ font: `var(${token})` }}>{sample}</span>
      <code>{token}</code>
      <span className="ds-use">{use}</span>
    </li>
  );
}

function SpaceRow({ token }: { token: string }) {
  const { ref, value } = useToken(token);
  return (
    <li>
      <span ref={ref} className="ds-space-bar" style={{ width: `var(${token})` }} />
      <code>{token}</code>
      <span className="ds-value">{value}</span>
    </li>
  );
}

export function DesignSystem() {
  const [promotor, setPromotor] = useState("privado");
  const [tab, setTab] = useState("pronostico");
  return (
    <div className="ds-page">
      <nav className="ds-nav" aria-label="Secciones">
        <a className="logo" href="/">
          <Mark />
          inercia
        </a>
        <p>Sistema de diseño</p>
        <ul>
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
        </ul>
      </nav>

      <main className="ds-main">
        <header>
          <h1>Sistema de diseño de Inercia</h1>
          <p className="ds-lead">
            Los valores de esta página se leen en vivo de <code>src/tokens.css</code> y los componentes usan las clases reales de la
            aplicación. Si algo cambia allá, cambia acá.
          </p>
        </header>

        <section id="marca">
          <h2>Marca</h2>
          <p>El símbolo es una línea que rodea un cuadro: el tránsito que se acomoda a un proyecto. El nombre va siempre en minúsculas.</p>
          <div className="ds-logos">
            <figure className="ds-logo-tile claro">
              <span className="logo"><Mark />inercia</span>
              <figcaption>Sobre claro: línea tinta, cuadro índigo</figcaption>
            </figure>
            <figure className="ds-logo-tile oscuro">
              <span className="logo"><Mark line="#fff" square="var(--marca-clara)" />inercia</span>
              <figcaption>Sobre tinta: línea blanca, cuadro índigo claro</figcaption>
            </figure>
            <figure className="ds-logo-tile indigo">
              <span className="logo"><Mark line="#fff" square="#cbc8f1" />inercia</span>
              <figcaption>Sobre índigo: línea blanca, cuadro pálido</figcaption>
            </figure>
          </div>
          <p className="ds-note">Archivos maestros en <code>docs/brand/</code>. Espacio libre mínimo alrededor: el ancho del cuadro.</p>
        </section>

        <section id="color">
          <h2>Color</h2>
          <h3>Marca</h3>
          <ul className="ds-swatches">{BRAND.map(([t, u]) => <Swatch key={t} token={t} use={u} />)}</ul>
          <h3>Neutros</h3>
          <ul className="ds-swatches">{NEUTRAL.map(([t, u]) => <Swatch key={t} token={t} use={u} />)}</ul>
          <h3>Estado (semáforo)</h3>
          <p>Verde, ámbar y rojo solo comunican estado. La marca nunca usa esos colores.</p>
          <ul className="ds-swatches">{STATUS.map(([t, u]) => <Swatch key={t} token={t} use={u} />)}</ul>
          <h3>Velocidad en el mapa</h3>
          <ul className="ds-swatches">{SPEED.map(([t, u]) => <Swatch key={t} token={t} use={u} />)}</ul>
        </section>

        <section id="tipografia">
          <h2>Tipografía</h2>
          <div className="ds-fonts">
            <div><span style={{ fontFamily: "var(--font-display)", fontWeight: 700 }}>Space Grotesk</span><code>--font-display</code><small>Títulos, cifras grandes, logotipo</small></div>
            <div><span style={{ fontFamily: "var(--font)" }}>Inter</span><code>--font</code><small>Texto y controles</small></div>
            <div><span style={{ fontFamily: "var(--font-mono)" }}>JetBrains Mono</span><code>--font-mono</code><small>Reloj, coordenadas, ejes</small></div>
          </div>
          <ul className="ds-type">{TYPE.map(([t, u]) => <TypeRow key={t} token={t} use={u} />)}</ul>
        </section>

        <section id="espaciado">
          <h2>Espaciado y forma</h2>
          <p>Todo margen, relleno y separación sale de esta escala.</p>
          <ul className="ds-space">{SPACE.map((t) => <SpaceRow key={t} token={t} />)}</ul>
          <ul className="ds-shape">
            <li><span className="ds-shape-box" style={{ height: "var(--control)" }} /><code>--control</code> Alto de botones y campos</li>
            <li><span className="ds-shape-box" style={{ borderRadius: "var(--radius)" }} /><code>--radius</code> Radio de controles; los paneles son rectos</li>
            <li><span className="ds-shape-box panel" /><code>--sombra</code> Sombra dura de paneles y tarjetas</li>
          </ul>
        </section>

        <section id="componentes">
          <h2>Componentes</h2>
          <div className="ds-components">
            <article>
              <h3>Botones</h3>
              <div className="scenarios ds-demo">
                <button type="button" className="primary">Simular</button>
                <button type="button" className="primary" disabled>Simular</button>
                <button type="button" className="example-link">Ver un ejemplo</button>
              </div>
              <p className="ds-note">Un solo botón primario por panel. Si está deshabilitado, el texto dice qué falta.</p>
            </article>
            <article>
              <h3>Selector de opciones</h3>
              <div className="ds-demo">
                <div className="segmented" role="radiogroup" aria-label="Quién lo promueve">
                  {["privado", "publico"].map((id) => (
                    <button key={id} type="button" role="radio" aria-checked={promotor === id} onClick={() => setPromotor(id)}>
                      {id === "privado" ? "Privado" : "Público"}
                    </button>
                  ))}
                </div>
              </div>
              <p className="ds-note">Para dos a cuatro opciones excluyentes. Con más, usar lista desplegable.</p>
            </article>
            <article>
              <h3>Campos</h3>
              <div className="scenarios ds-demo ds-demo-col">
                <label className="field">
                  <span>Qué es</span>
                  <select defaultValue="mall"><option value="mall">Mall o centro comercial</option><option>Edificio de viviendas</option></select>
                </label>
                <label className="field">
                  <span>Superficie construida</span>
                  <span className="field-input"><input type="number" defaultValue={19700} /><small>m²</small></span>
                </label>
              </div>
              <p className="ds-note">Etiqueta siempre visible arriba; la unidad va dentro del campo.</p>
            </article>
            <article>
              <h3>Veredictos</h3>
              <div className="ds-demo">
                <StatusTag verdict="cumple" />
                <StatusTag verdict="revisar" />
                <StatusTag verdict="falla" />
                <StatusTag verdict="sin_evaluar" />
              </div>
              <p className="ds-note">Un sello con la palabra; el color nunca va solo. Es la única forma de decir un estado.</p>
            </article>
            <article>
              <h3>Panel</h3>
              <div className="ds-demo">
                <div className="panel ds-panel-demo">Cada panel es un bloque separado, con un solo tema. No lleva barra de desplazamiento.</div>
              </div>
            </article>
          </div>
        </section>

        <section id="paneles">
          <h2>Paneles</h2>
          <p>
            La hoja, sus páginas y la ficha de lo elegido en el mapa hablan el mismo lenguaje: cada texto toma un papel y cada panel se arma
            con las mismas piezas. Adentro del panel la estructura va con líneas finas, sin tarjetas ni sombras.
          </p>
          <h3>Papeles de texto</h3>
          <ul className="ds-type ds-roles">{TYPE_ROLES.map(([t, u, sample]) => <RoleRow key={t} token={t} use={u} sample={sample} />)}</ul>
          <h3>Piezas</h3>
          <div className="ds-demo">
            <div className="panel inspector ds-panel-language">
              <header>
                <h2>IMIV Plaza Premium</h2>
              </header>
              <p className="panel-meta inspector-sub">IMIV · 2025 · a 510 m de tu terreno</p>
              <dl className="figures">
                <div className="figure">
                  <dt>Superficie</dt>
                  <dd>
                    40.633 <small>m²</small>
                  </dd>
                  <dd className="figure-caption">2023: 49.692 m²</dd>
                </div>
                <div className="figure">
                  <dt>Autos en punta</dt>
                  <dd>
                    963 <small>veh/h</small>
                  </dd>
                  <dd className="figure-caption">Punta tarde</dd>
                </div>
              </dl>
              <div className="tabs" role="tablist" aria-label="Secciones de ejemplo">
                {[
                  ["pronostico", "Pronóstico"],
                  ["modelo", "Modelo"],
                ].map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                    {label}
                  </button>
                ))}
              </div>
              <section className="panel-section">
                <h3 className="panel-subhead">Proyectos parecidos</h3>
                <p className="scenario-hint">Similares en base a sus características.</p>
                <ul className="panel-list">
                  <li>IMIV Campus Urbano Santa Lucía</li>
                  <li>IMIV Centro Comercial Outlet Meiggs</li>
                </ul>
              </section>
              <section className="panel-section">
                <details className="disclosure">
                  <summary>Archivos fuente (3)</summary>
                  <p className="scenario-hint">Lo que se abre en su lugar lleva la flecha a la derecha.</p>
                </details>
                <button type="button" className="link">
                  Ver el trámite ›
                </button>
              </section>
            </div>
          </div>
          <p className="ds-note">
            Clases: <code>panel-meta</code>, <code>figures</code>, <code>tabs</code>, <code>panel-section</code>, <code>panel-subhead</code>,{" "}
            <code>panel-list</code>, <code>disclosure</code> y <code>link</code>. Un panel nuevo las usa antes de escribir las suyas.
          </p>
        </section>

        <section id="reglas">
          <h2>Reglas</h2>
          <ol className="ds-rules">
            <li><b>Solo tokens.</b> Ningún color, tamaño de letra o espacio escrito a mano en un componente.</li>
            <li><b>Nada bajo 12 px.</b> Texto de lectura desde 14 px.</li>
            <li><b>El semáforo es de estado.</b> Verde, ámbar y rojo no decoran ni identifican la marca.</li>
            <li><b>Controles de 36 px</b> de alto como mínimo; 40 px sobre el mapa.</li>
            <li><b>Un panel, un tema.</b> Widgets separados, sin desplazamiento interno.</li>
            <li><b>Un solo lenguaje en los paneles.</b> Papeles de texto y piezas comunes; líneas finas en vez de tarjetas.</li>
            <li><b>Texto en castellano neutro</b>, frases cortas, la acción en el botón.</li>
          </ol>
        </section>
      </main>
    </div>
  );
}
