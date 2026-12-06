import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { lastView } from "../agentHooks";
import { type Candidate, type DraftProse, draftProse, type ProjectResult } from "../project";
import { imivItems, STATUS } from "./ImivChecklist";
import { decimal, integer, MetricsTable, PERIOD_LABEL } from "./ResultsPanel";

// Pasado este plazo el borrador queda con el texto de plantilla: la demo no espera al agente.
const PLAZO_AGENTE_MS = 45_000;

const FALTA = "Por modelar: los períodos de fin de semana (PMd-F y PT-F), los peatones y los ciclistas.";

/** Lo que recibe el agente redactor: solo lo que necesita para escribir, con las cifras ya calculadas. */
function datosParaAgente(result: ProjectResult, opcion: Candidate | null) {
  const m = result.metricas;
  return {
    proyecto: {
      nombre: result.nombre,
      superficie_m2: result.caracteristicas.superficie_m2,
      estacionamientos: result.caracteristicas.estacionamientos,
      acceso: result.caracteristicas.acceso,
      viajes_auto_punta: m.viajes_auto_punta,
      categoria_imiv: m.categoria_imiv,
      cumple: m.cumple,
    },
    criterios: result.criterios,
    periodos: Object.fromEntries(
      Object.keys(result.periodos).map((p) => {
        const x = m.periodos[p];
        return [
          PERIOD_LABEL[p] ?? p,
          {
            costo_social_delta_pct: x.costo_social_delta_pct,
            saturacion_max_pct: Math.round(x.saturacion_max * 100),
            tramos_sobre_tope: x.arcos_sobre_85.map((a) => a.nombre),
            pct_autos_por_calles_locales: x.pct_local,
            velocidad_corredores_kmh: x.vel_corredores,
          },
        ];
      }),
    ),
    opcion_elegida: opcion && {
      acceso: opcion.acceso,
      estacionamientos: opcion.estacionamientos,
      semaforo_nuevo: opcion.semaforo_nuevo,
      medidas: opcion.medidas,
      costo_uf: opcion.costo_uf,
      cumple: opcion.cumple,
    },
    supuestos: result.supuestos,
    no_simulado: FALTA,
  };
}

/** El mismo texto, armado con plantillas: sale al instante y cuando el agente no responde. */
function plantilla(result: ProjectResult, opcion: Candidate | null): DraftProse {
  const { caracteristicas: c, metricas: m, criterios } = result;
  const tope = Math.round(criterios.saturacion_max * 100);
  const resumen =
    `${result.nombre} de ${integer.format(c.superficie_m2)} m², con ${integer.format(c.estacionamientos)} estacionamientos y acceso por ${c.acceso}. ` +
    `Induce ${integer.format(m.viajes_auto_punta)} autos por hora en su punta, por lo que le corresponde un IMIV ${m.categoria_imiv.toLowerCase()} (art. 1.2.6). ` +
    (m.cumple
      ? `Con el proyecto, la red cumple los criterios del art. 3.6.11: el costo social sube menos de ${criterios.costo_social_max_pct} % y ningún tramo pasa el ${tope} % de saturación.`
      : `Con el proyecto, la red no cumple los criterios del art. 3.6.11 (costo social hasta ${criterios.costo_social_max_pct} % y saturación hasta ${tope} %).`);
  const mitigacion = opcion
    ? (opcion.medidas.length
        ? `Con estas obras el proyecto ${opcion.cumple ? "cumple" : "sigue sin cumplir"} los criterios del art. 3.6.11.`
        : "La opción elegida cumple sin obras viales; bastan las medidas obligatorias del art. 1.3.2.") +
      (opcion.requiere_uoct ? " Los semáforos los aprueba la UOCT; el desarrollador los propone y los paga." : "")
    : m.cumple
      ? "" // La nota del capítulo ya dice que bastan las medidas obligatorias.
      :"Falta elegir medidas. En «Cómo hacer que cumpla» se buscan el acceso, los estacionamientos y las obras más baratas que cumplen.";
  const supuestos = `${result.supuestos.join(" ")} ${FALTA} Las mediciones de terreno las aporta el consultor (art. 3.2.4).`;
  return { resumen, mitigacion, supuestos };
}

// Medio ancho y medio alto de la foto del mapa, en metros alrededor del terreno.
const FOTO_M = { x: 700, y: 450 };
const M_POR_GRADO = 111_320;

/** Junta las capas del mapa en una imagen, recortada al entorno del terreno. */
function fotoDelMapa(sitio: { lon: number; lat: number }): string | null {
  const capas = [...document.querySelectorAll<HTMLCanvasElement>("canvas.map-layer")];
  const mapa = capas[0]?.parentElement?.getBoundingClientRect();
  if (!mapa || !capas[0].width) return null;
  // El recorte, en px de la página: toda la vista del mapa o el entorno del terreno.
  let [x0, y0, w, h] = [mapa.left, mapa.top, mapa.width, mapa.height];
  const vista = lastView();
  if (vista) {
    const c = vista.project(sitio.lon, sitio.lat);
    const [cx, cy] = [vista.left + c.x, vista.top + c.y];
    const metrosPorPx = M_POR_GRADO / (vista.project(sitio.lon, sitio.lat - 1).y - c.y);
    // El terreno queda al centro: si el cuadro choca con un borde de la vista, se achica parejo.
    const mx = Math.min(FOTO_M.x / metrosPorPx, cx - mapa.left, mapa.right - cx);
    const my = Math.min(FOTO_M.y / metrosPorPx, cy - mapa.top, mapa.bottom - cy);
    // Si el terreno quedó fuera de la vista o muy al borde, mejor el mapa entero que un recorte mínimo.
    if (mx > 50 && my > 40) [x0, y0, w, h] = [cx - mx, cy - my, 2 * mx, 2 * my];
  }
  const px = window.devicePixelRatio || 1;
  const foto = document.createElement("canvas");
  foto.width = Math.round(w * px);
  foto.height = Math.round(h * px);
  const ctx = foto.getContext("2d")!;
  for (const capa of capas) {
    // Cada capa tiene su margen y, si no se redibujó, un desplazamiento por CSS: su rectángulo en pantalla los incluye.
    const r = capa.getBoundingClientRect();
    const [sx, sy] = [capa.width / r.width, capa.height / r.height];
    ctx.drawImage(capa, (x0 - r.left) * sx, (y0 - r.top) * sy, w * sx, h * sy, 0, 0, foto.width, foto.height);
  }
  return foto.toDataURL("image/png");
}

function Parrafos({ texto }: { texto: string }) {
  return (
    <>
      {texto
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l, i) => (
          <p key={i}>{l}</p>
        ))}
    </>
  );
}

function Ficha({ result }: { result: ProjectResult }) {
  const c = result.caracteristicas;
  const filas: [string, string][] = [
    ["Tipo", result.nombre],
    ["Terreno", `${integer.format(result.terreno_m2)} m²`],
    ["Superficie construida", `${integer.format(c.superficie_m2)} m²`],
    ["Estacionamientos", integer.format(c.estacionamientos)],
    ["Acceso vehicular", c.acceso],
    ["Autos en la hora punta", `${integer.format(result.metricas.viajes_auto_punta)} veh/h`],
  ];
  return (
    <dl className="draft-ficha">
      {filas.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Opcion({ opcion }: { opcion: Candidate }) {
  return (
    <ul>
      <li>
        {integer.format(opcion.estacionamientos)} estacionamientos, acceso por {opcion.acceso}
        {opcion.semaforo_nuevo && " con semáforo nuevo"}.
      </li>
      {opcion.medidas.map((x) => (
        <li key={x.motivo + x.calles.join()}>
          {x.motivo} en {x.calles.join(", ")}: {integer.format(x.uf)} UF.
        </li>
      ))}
      <li>
        Total en obras: {integer.format(opcion.costo_uf)} UF. Costo social +{decimal.format(opcion.costo_social_max)} %.
      </li>
    </ul>
  );
}

interface Props {
  result: ProjectResult;
  /** La opción del optimizador que está en uso en el mapa, si la hay. */
  opcion: Candidate | null;
  /** «button» abre el borrador con un botón; «link» lo abre con un enlace discreto. */
  variant?: "button" | "link";
}

export function ImivDraft({ result, opcion, variant = "button" }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [prosa, setProsa] = useState<DraftProse | null>(null);
  const [redactando, setRedactando] = useState(false);

  const abrir = () => {
    setFoto(fotoDelMapa(result.sitio));
    setProsa(null);
    setRedactando(true);
    dialog.current?.showModal();
    draftProse(datosParaAgente(result, opcion), AbortSignal.timeout(PLAZO_AGENTE_MS))
      .then(setProsa)
      .catch(() => setProsa(null))
      .finally(() => setRedactando(false));
  };

  // Un diálogo modal vive en la capa superior y se imprime corrido; para imprimir se abre como no modal.
  const imprimir = () => {
    const d = dialog.current!;
    d.close();
    d.show();
    window.print();
    d.close();
    d.showModal();
  };

  const base = plantilla(result, opcion);
  // Lo que el agente no escribió queda con la plantilla.
  const texto: DraftProse = {
    resumen: prosa?.resumen || base.resumen,
    mitigacion: prosa?.mitigacion || base.mitigacion,
    supuestos: prosa?.supuestos || base.supuestos,
  };
  const items = imivItems(result);
  const fecha = new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" });

  const extra: Record<string, ReactNode> = {
    "Ficha resumen del proyecto": <Ficha result={result} />,
    "Definiciones iniciales": (
      <p>
        Períodos simulados: {Object.keys(result.periodos).map((p) => PERIOD_LABEL[p] ?? p).join(", ")}. {FALTA}
      </p>
    ),
    "Situación base": result.situacion_base?.proyectos.length ? (
      <p>Incluye los proyectos aprobados vecinos: {result.situacion_base.proyectos.map((p) => p.nombre).join("; ")}.</p>
    ) : null,
    "Situación con proyecto": (
      <div className="scenario-metrics">
        <MetricsTable periodos={result.periodos} criterios={result.criterios} metricas={result.metricas} />
      </div>
    ),
    "Situación con proyecto mitigado": (
      <>
        {opcion && <Opcion opcion={opcion} />}
        <Parrafos texto={texto.mitigacion} />
      </>
    ),
  };

  return (
    <>
      <button type="button" className={variant === "link" ? "imiv-draft-link" : "secondary"} onClick={abrir}>
        Generar borrador IMIV
      </button>
      {createPortal(
        <dialog ref={dialog} className="imiv-draft" aria-labelledby="draft-title">
          <div className="draft-toolbar">
            <span role="status">{redactando ? "El agente está redactando; mientras tanto, texto de plantilla…" : ""}</span>
            <button type="button" onClick={imprimir}>
              Guardar PDF
            </button>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Cerrar el borrador">
              ×
            </button>
          </div>

          <article className="draft-doc">
            <header>
              <p className="draft-kicker">Borrador de IMIV {result.metricas.categoria_imiv.toLowerCase()} · {fecha}</p>
              <h2 id="draft-title">{result.nombre} en Conchalí</h2>
              <p className="draft-disclaimer">
                Generado con Inercia a partir del gemelo digital. No reemplaza al consultor inscrito (art. 4.1.1) ni las mediciones de terreno
                (art. 3.2.4).
              </p>
            </header>

            <section>
              <h3>Resumen</h3>
              <Parrafos texto={texto.resumen} />
            </section>

            {foto && (
              <figure>
                <img src={foto} alt="Mapa del área del proyecto con la velocidad o la diferencia que simuló el gemelo" />
                <figcaption>El entorno del terreno, con la capa que mostraba el mapa al generar el borrador.</figcaption>
              </figure>
            )}

            {items.map((item) => (
              <section key={item.letra} className={`draft-chapter imiv-${item.estado}`}>
                <h3>
                  <span className="imiv-letter" aria-hidden="true">
                    {item.letra}
                  </span>
                  {item.nombre}
                  <span className="imiv-status">
                    <span className="imiv-mark" aria-hidden="true">
                      {STATUS[item.estado].mark}
                    </span>
                    {STATUS[item.estado].label}
                  </span>
                </h3>
                <p>{item.nota}</p>
                {extra[item.nombre]}
              </section>
            ))}

            <section>
              <h3>Supuestos y límites</h3>
              <Parrafos texto={texto.supuestos} />
            </section>

            <p className="imiv-source">
              Índice según el contenido mínimo del DS 30/2017 MTT, art. {result.metricas.categoria_imiv === "Básico" ? "2.1.2" : "3.1.2"}.
            </p>
          </article>
        </dialog>,
        document.body,
      )}
    </>
  );
}
