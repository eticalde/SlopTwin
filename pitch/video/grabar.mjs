
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FRONT = path.resolve(AQUI, "../../apps/front");
const require = createRequire(path.join(FRONT, "package.json"));
const { chromium } = require("playwright");
const { expect } = require("@playwright/test");

const URL_FRONT = process.env.INERCIA_FRONT ?? "http://localhost:5180";
const BUILD = path.join(AQUI, "build");
const FUENTES = path.join(FRONT, "src/assets/fonts");
const FPS = 30;
const ANCHO = 1920;
const ALTO = 1080;
// Variante 4:5: contenido arriba y franja de subtítulo abajo.
const V45 = { ancho: 1080, alto: 1350, franja: 200 };
V45.contenido = V45.alto - V45.franja;
const CALIDAD_JPEG = 92;
// Borde superior del recuadro de subtítulo 16:9 con dos líneas (bottom 64 px + 190 px de alto).
const TOPE_SUBTITULO_16x9 = ALTO - 64 - 190;
const ESPERA_ELEMENTO = 15_000;
const ESPERA_SIMULACION = 60_000;
const ESPERA_BORRADOR = 180_000;
const COLORES = { fondo: "#F4F4F9", tinta: "#151833", marca: "#4338CA", grafito: "#4B4F66" };

const guion = JSON.parse(fs.readFileSync(path.join(AQUI, "guion.json"), "utf8"));
const soloTomas = process.env.TOMAS ? new Set(process.env.TOMAS.split(",").map((s) => s.trim())) : null;
const avisos = [];

class FallaToma extends Error {}
/** La app ya no muestra una cifra del subtítulo: se arregla en guion.json, no en grabar.mjs. */
class FallaCifra extends FallaToma {}

function aviso(toma, texto) {
  const linea = `[${toma}] AVISO: ${texto}`;
  avisos.push(linea);
  console.warn(linea);
}

function primeraLinea(error) {
  return String(error?.message ?? error)
    .split("\n")
    .filter((l) => l.trim())
    .slice(0, 3)
    .join("\n    ");
}

/** Corre un paso; si falla, el error dice la toma y qué buscaba, para saber qué actualizar. */
async function paso(toma, que, fn) {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof FallaToma) throw error;
    throw new FallaToma(`[${toma}] Falló: ${que}\n    ${primeraLinea(error)}`);
  }
}

const esperar = (s) => new Promise((r) => setTimeout(r, s * 1000));

// ---------------------------------------------------------------------------------------------
// Pasos comunes, con los mismos localizadores que apps/front/e2e

async function visible(t, loc, timeout = ESPERA_ELEMENTO) {
  await paso(t.id, `esperar que se vea ${loc}`, () => expect(loc).toBeVisible({ timeout }));
}

async function clic(t, loc, timeout = ESPERA_ELEMENTO) {
  await visible(t, loc, timeout);
  await paso(t.id, `clic en ${loc}`, () => loc.click({ timeout }));
}

async function estado(t, que, predicado, arg, timeout = ESPERA_SIMULACION) {
  await paso(t.id, `esperar ${que}`, () => t.page.waitForFunction(predicado, arg, { timeout, polling: 100 }));
}

async function abrir(t, consulta) {
  await paso(t.id, `abrir ${URL_FRONT}/${consulta}`, () => t.page.goto(`${URL_FRONT}/${consulta}`));
  await estado(t, "window.__inercia.isReady()", () => window.__inercia?.isReady() === true);
}

/** Espera que el mapa deje de moverse: zoom y centro iguales durante medio segundo. */
async function mapaQuieto(t) {
  await estado(
    t,
    "que el mapa termine de moverse",
    () => {
      const v = window.__inercia?.state().view;
      if (!v) return false;
      const ahora = `${v.zoom.toFixed(3)} ${v.lon.toFixed(5)} ${v.lat.toFixed(5)}`;
      const w = window;
      if (w.__vistaPrevia !== ahora) {
        w.__vistaPrevia = ahora;
        w.__vistaDesde = performance.now();
        return false;
      }
      return performance.now() - w.__vistaDesde > 500;
    },
    null,
    20_000,
  );
}

const sello = (page) => page.locator(".verdict-hero .verdict");
const panelEvaluacion = (page) => page.getByRole("complementary");
const pestana = (page, nombre) => page.getByRole("tab", { name: nombre, exact: true });

async function evaluacionLista(t) {
  await estado(t, "que termine la simulación (evaluation.loading false y carTripsPeak)", () => {
    const e = window.__inercia.state().evaluation;
    return Boolean(e && e.loading === false && e.carTripsPeak !== null);
  });
  await visible(t, sello(t.page));
  await paso(t.id, "que la evaluación deje de estar ocupada (aria-busy)", () =>
    expect(panelEvaluacion(t.page)).toHaveAttribute("aria-busy", "false", { timeout: ESPERA_SIMULACION }),
  );
}

async function cargarEjemplo(t) {
  await clic(t, t.page.getByRole("button", { name: "Ver un ejemplo" }));
  await evaluacionLista(t);
  const texto = (await sello(t.page).textContent())?.trim();
  if (texto !== "No cumple") aviso(t.id, `el ejemplo da «${texto}» y el guion espera «No cumple»; revisa los subtítulos.`);
}

/** Lleva al comienzo los contenedores con barra de desplazamiento que envuelven al elemento. */
async function alInicio(t, loc) {
  await paso(t.id, `desplazar al inicio lo que contiene ${loc}`, () =>
    loc.evaluate((el) => {
      for (let n = el.parentElement; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1) n.scrollTop = 0;
    }),
  );
}

async function enPantalla(t, loc) {
  await paso(t.id, `que ${loc} quede en pantalla sin desplazar`, () => expect(loc).toBeInViewport({ timeout: ESPERA_ELEMENTO }));
}

async function buscarComoCumplir(t) {
  await clic(t, t.page.getByRole("button", { name: "Buscar cómo cumplir" }));
  await visible(t, t.page.getByRole("button", { name: "Usar esta opción" }).first(), ESPERA_SIMULACION);
}

function primeraOpcion(page) {
  return page.getByRole("button", { name: "Usar esta opción" }).first();
}

async function revisarPrimeraOpcion(t) {
  const texto = await paso(t.id, "leer la primera opción de «Cómo hacer que cumpla»", () =>
    primeraOpcion(t.page).evaluate((b) => b.closest("div")?.textContent ?? ""),
  );
  if (/Filibusteros/.test(texto)) throw new FallaToma(`[${t.id}] La primera opción entra por Filibusteros y el guion prohíbe usarla: «${texto.slice(0, 120)}…»`);
}

/** Ejemplo cargado, pestaña Ajustar con las opciones a la vista y el sello «No cumple» arriba. */
async function prepararOpciones(t) {
  await abrir(t, "?time=18:30");
  await cargarEjemplo(t);
  await clic(t, pestana(t.page, "Ajustar"));
  await buscarComoCumplir(t);
  await alInicio(t, sello(t.page));
  await enPantalla(t, sello(t.page));
  await enPantalla(t, primeraOpcion(t.page));
  await revisarPrimeraOpcion(t);
  await sobreElSubtitulo(t, primeraOpcion(t.page));
  await enPantalla(t, sello(t.page));
  await mapaQuieto(t);
  t.botonOpcion = await caja(t, primeraOpcion(t.page));
}

/** Desplaza el panel lo justo para que el elemento quede sobre el recuadro del subtítulo 16:9. */
async function sobreElSubtitulo(t, loc) {
  const b = await caja(t, loc);
  const sobra = b.y + b.height + 16 - TOPE_SUBTITULO_16x9;
  if (sobra <= 0) return;
  await paso(t.id, `subir ${loc} sobre el subtítulo`, () =>
    loc.evaluate((el, d) => {
      for (let n = el.parentElement; n; n = n.parentElement) if (n.scrollHeight > n.clientHeight + 1) return n.scrollBy(0, d);
    }, sobra),
  );
  const despues = await caja(t, loc);
  if (despues.y + despues.height > TOPE_SUBTITULO_16x9)
    throw new FallaToma(`[${t.id}] ${loc} queda bajo el subtítulo 16:9 aun después de desplazar el panel`);
}

async function aplicarPrimeraOpcion(t) {
  await revisarPrimeraOpcion(t);
  await clic(t, primeraOpcion(t.page));
  await estado(t, "evaluation.meetsCriteria true", () => window.__inercia.state().evaluation?.meetsCriteria === true);
  await paso(t.id, `que ${sello(t.page)} diga «Cumple»`, () => expect(sello(t.page)).toHaveText("Cumple", { timeout: ESPERA_SIMULACION }));
}

// ---------------------------------------------------------------------------------------------
// Cifras del subtítulo: `debe_mostrar` y `debe_contar` de guion.json se comprueban en pantalla

/** Regex que encuentra el texto sin importar los espacios (normales o duros) ni que la cifra sea parte de otra. */
function regexCifra(texto) {
  const cuerpo = texto
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("[\\s\\u00a0\\u202f]*");
  const antes = /^\d/.test(texto.trim()) ? "(?<![\\d.,])" : "";
  const despues = /\d$/.test(texto.trim()) ? "(?![\\d])" : "";
  return new RegExp(antes + cuerpo + despues);
}

/** Cajas en la página de los elementos con ese texto que se ven sin desplazar (no tapados por un contenedor con scroll). */
async function cajasALaVista(page, texto) {
  return page.getByText(regexCifra(texto)).evaluateAll((els) =>
    els
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => {
        let r = el.getBoundingClientRect();
        let x0 = r.left, y0 = r.top, x1 = r.right, y1 = r.bottom;
        for (let n = el.parentElement; n; n = n.parentElement) {
          const o = getComputedStyle(n);
          if (/(auto|scroll|hidden|clip)/.test(o.overflow + o.overflowX + o.overflowY)) {
            const c = n.getBoundingClientRect();
            x0 = Math.max(x0, c.left); y0 = Math.max(y0, c.top); x1 = Math.min(x1, c.right); y1 = Math.min(y1, c.bottom);
          }
        }
        x0 = Math.max(x0, 0); y0 = Math.max(y0, 0); x1 = Math.min(x1, innerWidth); y1 = Math.min(y1, innerHeight);
        return x1 - x0 > 1 && y1 - y0 > 1 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
      })
      .filter(Boolean),
  );
}

const corregir = (toma) => `Si la app cambió la cifra, corrige el subtítulo «${toma.caption}» y su debe_mostrar/debe_contar en guion.json.`;

/** Revisa en el último cuadro de la toma que la pantalla muestre las cifras del subtítulo. Devuelve lo encontrado. */
async function comprobarCifras(t) {
  const encontradas = [];
  for (const texto of t.toma.debe_mostrar ?? []) {
    let cajas = [];
    try {
      await expect.poll(async () => (cajas = await cajasALaVista(t.page, texto)).length, { timeout: 5_000 }).toBeGreaterThan(0);
    } catch {
      const enOtraParte = await t.page.getByText(regexCifra(texto)).count().catch(() => 0);
      throw new FallaCifra(
        `[${t.id}] La pantalla no muestra «${texto}» al final de la toma (getByText(${regexCifra(texto)})${enOtraParte ? `: está en la página, pero fuera de cuadro` : ""}).\n    ${corregir(t.toma)}`,
      );
    }
    encontradas.push({ texto, cajas });
  }
  for (const c of t.toma.debe_contar ?? []) {
    const raiz = t.page.getByRole("dialog").filter({ visible: true });
    const dentro = (await raiz.count()) ? raiz.first() : t.page;
    const loc = dentro.getByRole(c.rol, { name: new RegExp(c.nombre) });
    const n = await loc.count();
    if (n !== c.cantidad)
      throw new FallaCifra(`[${t.id}] Esperaba ${c.cantidad} ${c.que ?? c.rol} y hay ${n} (getByRole('${c.rol}', { name: /${c.nombre}/ })).\n    ${corregir(t.toma)}`);
  }
  return encontradas;
}

/** Avisa si alguna cifra comprobada no cae dentro de las bandas de la versión 4:5. */
function cifrasEn45(t, encontradas, bandas) {
  for (const { texto, cajas } of encontradas) {
    const dentro = cajas.some((c) => bandas.some((b) => c.x >= b.x - 2 && c.y >= b.y - 2 && c.x + c.w <= b.x + b.w + 2 && c.y + c.h <= b.y + b.h + 2));
    if (!dentro) aviso(t.id, `«${texto}» se ve en 16:9 pero queda fuera del encuadre 4:5; ajusta ENCUADRES.`);
  }
}

/** Avisa de cifras del subtítulo que ninguna comprobación cubre (no cuenta el nombre de la norma, «DS 30»). */
function cifrasSinComprobar(toma) {
  const cubiertas = [...(toma.debe_mostrar ?? []), ...(toma.debe_contar ?? []).map((c) => String(c.cantidad))].join(" ");
  const cifras = toma.caption.replace(/DS\s*\d+/g, "").match(/\d[\d.,]*\d|\d/g) ?? [];
  return cifras.filter((c) => !cubiertas.includes(c));
}

// ---------------------------------------------------------------------------------------------
// Encuadre de la variante 4:5, medido en la página al final de cada toma

async function caja(t, loc) {
  await visible(t, loc);
  const b = await paso(t.id, `medir ${loc}`, () => loc.boundingBox());
  if (!b) throw new FallaToma(`[${t.id}] ${loc} no tiene tamaño en pantalla`);
  return b;
}

/** Centro del terreno en la página, o el centro del mapa si no hay terreno. */
async function centroTerreno(t) {
  const punto = await t.page.evaluate(() => {
    const s = window.__inercia.state();
    if (!s.plot?.length) return null;
    const lon = s.plot.reduce((a, p) => a + p[0], 0) / s.plot.length;
    const lat = s.plot.reduce((a, p) => a + p[1], 0) / s.plot.length;
    return window.__inercia.toPage(lon, lat);
  });
  return punto ?? { x: ANCHO / 4, y: ALTO / 2 };
}

const limitar = (v, min, max) => Math.min(Math.max(v, min), Math.max(min, max));

/**
 * Bandas apiladas del mismo ancho: el mapa alrededor del terreno arriba y trozos del panel debajo.
 * `trozos` son rangos verticales del panel [y0, y1]; el mapa se queda con el alto que sobra.
 */
async function apilado(t, trozos) {
  const heroe = await caja(t, t.page.locator(".verdict-hero"));
  const panel = await caja(t, panelEvaluacion(t.page));
  const x = Math.round(heroe.x - 16);
  const w = Math.round(heroe.width + 32);
  const escala = V45.ancho / w;
  const altoTotal = V45.contenido / escala;
  const bandas = trozos.map(([y0, y1]) => ({ x, y: Math.round(limitar(y0, 0, ALTO)), w, h: Math.round(limitar(y1, 0, ALTO) - limitar(y0, 0, ALTO)) }));
  const altoMapa = Math.round(altoTotal - bandas.reduce((a, b) => a + b.h, 0));
  if (altoMapa < 120) throw new FallaToma(`[${t.id}] El panel no deja alto para el mapa en 4:5 (${altoMapa} px); acorta los trozos del encuadre.`);
  const c = await centroTerreno(t);
  const mapa = {
    x: Math.round(limitar(c.x - w / 2, 0, panel.x - w)),
    y: Math.round(limitar(c.y - altoMapa / 2, 0, ALTO - altoMapa)),
    w,
    h: altoMapa,
  };
  return [mapa, ...bandas];
}

const ESCALA_FRANJA_PANEL = 2.2;
const redondear = (b) => ({ ...b, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });

/**
 * Rectángulo en la página que encierra el límite de la comuna (meta.boundary: tramos [lon, lat, lon, lat, …]),
 * o el marco simulado (meta.bbox) si no trae límite. null si no se cargó meta.json.
 */
async function marcoZona(t) {
  if (!t.meta?.bbox) {
    aviso(t.id, "no vi meta.json con bbox; el mapa 4:5 queda centrado en la pantalla.");
    return null;
  }
  const coords = (t.meta.boundary ?? []).flat();
  const lons = coords.filter((_, i) => i % 2 === 0);
  const lats = coords.filter((_, i) => i % 2 === 1);
  const [o, s, e, n] = lons.length ? [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)] : t.meta.bbox;
  const [a, b] = await t.page.evaluate(([o, s, e, n]) => [window.__inercia.toPage(o, n), window.__inercia.toPage(e, s)], [o, s, e, n]);
  if (!a || !b) return null;
  return { x0: a.x, y0: a.y, x1: b.x, y1: b.y };
}

/**
 * Recorte del mapa con la proporción 1080 x altoSalida, centrado en la comuna y con ella entera si cabe,
 * sin pasar a la izquierda de `xMin` para no repetir los paneles.
 */
function encuadrarMapa(marco, altoSalida, xMin) {
  const proporcion = V45.ancho / altoSalida;
  const m = marco ?? { x0: xMin, y0: 0, x1: ANCHO, y1: ALTO };
  const arriba = 24;
  const abajo = 24;
  const lado = 24;
  let h = Math.max(m.y1 - m.y0 + arriba + abajo, (m.x1 - m.x0 + 2 * lado) / proporcion);
  h = Math.min(h, ALTO);
  let w = h * proporcion;
  if (w > ANCHO - xMin) {
    w = ANCHO - xMin;
    h = w / proporcion;
  }
  const cx = (m.x0 + m.x1) / 2;
  const x = limitar(cx - w / 2, xMin, ANCHO - w);
  const y = limitar(m.y0 - arriba - (h - (m.y1 - m.y0 + arriba + abajo)) / 2, 0, ALTO - h);
  return { x, y, w, h };
}

const ENCUADRES = {
  dondeCabe: async (t) => {
    // Arriba, la franja del panel con el deslizador y el porcentaje; abajo, el mapa centrado en la comuna.
    const region = t.page.getByRole("region", { name: "¿Dónde cabe?" });
    const panel = await caja(t, region);
    const etiqueta = await caja(t, region.getByText("Superficie construida", { exact: true }));
    const leyenda = await caja(t, region.getByRole("list"));
    const franja = { x: panel.x, y: etiqueta.y - 12, w: panel.width, h: leyenda.y + leyenda.height + 14 - (etiqueta.y - 12) };
    franja.escala = Math.min(ESCALA_FRANJA_PANEL, (V45.ancho - 96) / franja.w);
    const altoMapa = V45.contenido - Math.round(franja.h * franja.escala);
    const marco = await marcoZona(t);
    const mapa = encuadrarMapa(marco, altoMapa, panel.x + panel.width + 8);
    return [franja, mapa].map(redondear);
  },
  veredicto: async (t) => {
    const cab = await caja(t, panelEvaluacion(t.page).locator("header").first());
    const tarjetas = await caja(t, t.page.getByRole("tabpanel").first().locator(":scope > *").first());
    return apilado(t, [[cab.y - 4, tarjetas.y + tarjetas.height + 14]]);
  },
  movilidad: async (t) => {
    const pestanas = await caja(t, t.page.getByRole("tablist", { name: "Partes de la evaluación" }));
    const boton = await caja(t, t.page.getByRole("button", { name: /^Ver tiempo perdido/ }));
    const tarjeta = await paso(t.id, "medir la tarjeta del tiempo perdido", () =>
      t.page.getByRole("button", { name: /^Ver tiempo perdido/ }).evaluate((b) => b.parentElement.getBoundingClientRect().toJSON()),
    );
    return apilado(t, [[pestanas.y - 8, Math.max(boton.y + boton.height, tarjeta.bottom) + 14]]);
  },
  ajustar: async (t) => {
    const cab = await caja(t, panelEvaluacion(t.page).locator("header").first());
    const heroe = await caja(t, t.page.locator(".verdict-hero"));
    const titulo = await caja(t, t.page.getByRole("heading", { name: "Cómo hacer que cumpla" }));
    const usar = t.page.getByRole("button", { name: "Usar esta opción" }).first();
    const enUso = t.page.getByText("En uso en el mapa").first();
    const fin = (await enUso.isVisible()) ? await caja(t, enUso) : await caja(t, usar);
    // Si la toma partió con el botón «Usar esta opción», que quepa entero aunque al final ya no esté.
    const abajo = Math.max(fin.y + fin.height, t.botonOpcion ? t.botonOpcion.y + t.botonOpcion.height : 0);
    return apilado(t, [
      [cab.y - 4, heroe.y + heroe.height + 12],
      [titulo.y - 12, abajo + 14],
    ]);
  },
  borrador: async (t) => {
    const d = await caja(t, t.page.getByRole("dialog"));
    const alto = Math.round((d.width * V45.contenido) / V45.ancho);
    return [{ x: Math.round(d.x), y: Math.round(limitar(d.y, 0, ALTO - alto)), w: Math.round(d.width), h: Math.min(alto, ALTO) }];
  },
};

// ---------------------------------------------------------------------------------------------
// Cámara: cuadros de Page.startScreencast (JPEG nítido) con su hora

class Camara {
  constructor(page, dir) {
    this.page = page;
    this.dir = dir;
    this.cuadros = [];
    this.escrituras = [];
    this.marcas = {};
  }

  async encender() {
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      this.cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
      const archivo = path.join(this.dir, `${String(this.cuadros.length).padStart(5, "0")}.jpg`);
      this.cuadros.push({ archivo, t: metadata.timestamp, recibido: Date.now() / 1000, ancho: metadata.deviceWidth, alto: metadata.deviceHeight });
      this.escrituras.push(fs.promises.writeFile(archivo, Buffer.from(data, "base64")));
    });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: CALIDAD_JPEG, maxWidth: ANCHO, maxHeight: ALTO, everyNthFrame: 1 });
    const desde = Date.now();
    while (this.cuadros.length === 0) {
      if (Date.now() - desde > 10_000) throw new Error("la cámara no recibió cuadros en 10 s");
      await esperar(0.05);
    }
  }

  marcar(nombre) {
    this.marcas[nombre] = Date.now() / 1000;
  }

  async apagar() {
    this.marcar("fin");
    await this.cdp.send("Page.stopScreencast");
    await Promise.all(this.escrituras);
    // La hora del cuadro viene del navegador; si no calza con el reloj de Node, usar la hora de llegada.
    const desfases = this.cuadros.map((c) => c.recibido - c.t).sort((a, b) => a - b);
    const mediana = desfases[Math.floor(desfases.length / 2)] ?? 0;
    const usarLlegada = !Number.isFinite(mediana) || Math.abs(mediana) > 1;
    return this.cuadros.map((c) => ({ archivo: c.archivo, t: usarLlegada ? c.recibido : c.t, ancho: c.ancho, alto: c.alto }));
  }
}

/** Sostiene la toma hasta completar su duración; nunca menos que `minimo`. */
async function sostenerHastaElFinal(t, minimo = 0) {
  const transcurrido = Date.now() / 1000 - t.cam.marcas.inicio;
  await esperar(Math.max(t.toma.seconds - transcurrido, minimo));
}

// ---------------------------------------------------------------------------------------------
// Las tomas: `preparar` va fuera de cámara, `filmar` es lo que queda en el video

const TOMAS = {
  "01-gancho": {
    encuadre: ENCUADRES.ajustar,
    preparar: prepararOpciones,
    async filmar(t) {
      await esperar(t.p.antes ?? 0.4);
      await aplicarPrimeraOpcion(t);
      await sostenerHastaElFinal(t);
    },
  },

  "02-donde-cabe": {
    encuadre: ENCUADRES.dondeCabe,
    async preparar(t) {
      await abrir(t, "?time=18:30");
      await clic(t, t.page.getByRole("button", { name: "Buscar dónde cabe" }));
      const panel = t.page.getByRole("region", { name: "¿Dónde cabe?" });
      await visible(t, panel);
      await paso(t.id, `que ${panel} termine de calcular (aria-busy)`, () =>
        expect(panel).toHaveAttribute("aria-busy", "false", { timeout: ESPERA_SIMULACION }),
      );
      const deslizador = t.page.getByRole("slider", { name: "Superficie construida" });
      await visible(t, deslizador, ESPERA_SIMULACION);
      await mapaQuieto(t);
      await paso(t.id, `llevar ${deslizador} al mínimo`, async () => {
        await deslizador.focus();
        await t.page.keyboard.press("Home");
        await expect(deslizador).toHaveJSProperty("value", "0");
      });
      t.deslizador = deslizador;
    },
    async filmar(t) {
      await esperar(t.p.antes ?? 1);
      const max = await t.deslizador.getAttribute("max");
      for (let i = 0; i < 50 && (await t.deslizador.inputValue()) !== max; i++) {
        await t.page.keyboard.press("ArrowRight");
        await esperar(t.p.entre_teclas ?? 0.5);
      }
      if ((await t.deslizador.inputValue()) !== max) throw new FallaToma(`[${t.id}] ${t.deslizador} no llegó al máximo con ArrowRight`);
      await sostenerHastaElFinal(t);
    },
  },

  "03-ejemplo": {
    encuadre: ENCUADRES.veredicto,
    async preparar(t) {
      await abrir(t, "?time=18:30");
      await visible(t, t.page.getByRole("button", { name: "Ver un ejemplo" }));
      await mapaQuieto(t);
    },
    async filmar(t) {
      await esperar(t.p.antes ?? 0);
      await cargarEjemplo(t);
      const diferencia = t.page.getByRole("radio", { name: "Diferencia" });
      if (!(await diferencia.isChecked().catch(() => false))) aviso(t.id, `${diferencia} no está marcado; el mapa no muestra la diferencia.`);
      await sostenerHastaElFinal(t);
    },
  },

  "04-veredicto": {
    encuadre: ENCUADRES.veredicto,
    async preparar(t) {
      await abrir(t, "?time=18:30");
      await cargarEjemplo(t);
      const imiv = pestana(t.page, "IMIV");
      await paso(t.id, `que ${imiv} esté abierta`, () => expect(imiv).toHaveAttribute("aria-selected", "true"));
      await alInicio(t, sello(t.page));
      await mapaQuieto(t);
    },
    async filmar(t) {
      await sostenerHastaElFinal(t);
    },
  },

  "05-movilidad": {
    encuadre: ENCUADRES.movilidad,
    async preparar(t) {
      await abrir(t, "?time=18:30");
      await cargarEjemplo(t);
      await alInicio(t, sello(t.page));
      await mapaQuieto(t);
    },
    async filmar(t) {
      const inicio = Date.now() / 1000;
      await clic(t, pestana(t.page, "Movilidad"));
      const boton = t.page.getByRole("button", { name: "Ver tiempo perdido en el mapa y en detalle" });
      await visible(t, boton);
      await esperar(Math.max(0, (t.p.tarjetas ?? 1.5) - (Date.now() / 1000 - inicio)));
      await clic(t, boton);
      await paso(t.id, `que ${boton} quede presionado`, () => expect(boton).toHaveAttribute("aria-pressed", "true"));
      await sostenerHastaElFinal(t);
    },
  },

  "06-buscar": {
    encuadre: ENCUADRES.ajustar,
    async preparar(t) {
      await abrir(t, "?time=18:30");
      await cargarEjemplo(t);
      await clic(t, pestana(t.page, "Ajustar"));
      await alInicio(t, sello(t.page));
      await enPantalla(t, sello(t.page));
      await enPantalla(t, t.page.getByRole("button", { name: "Buscar cómo cumplir" }));
      await mapaQuieto(t);
    },
    async filmar(t) {
      await esperar(t.p.antes ?? 0);
      t.cam.marcar("esperaDesde");
      await buscarComoCumplir(t);
      t.cam.marcar("esperaHasta");
      await sostenerHastaElFinal(t, t.p.final_minimo ?? 1);
    },
  },

  "07-cumple": {
    encuadre: ENCUADRES.ajustar,
    preparar: prepararOpciones,
    async filmar(t) {
      await esperar(t.p.antes ?? 0.5);
      await aplicarPrimeraOpcion(t);
      await sostenerHastaElFinal(t);
    },
  },

  "08-borrador": {
    encuadre: ENCUADRES.borrador,
    async preparar(t) {
      await abrir(t, "?time=18:30");
      await cargarEjemplo(t);
      await clic(t, pestana(t.page, "Ajustar"));
      await buscarComoCumplir(t);
      await aplicarPrimeraOpcion(t);
      await clic(t, pestana(t.page, "IMIV"));
      const generar = t.page.getByRole("button", { name: "Generar borrador IMIV" });
      await paso(t.id, `desplazar hasta ${generar}`, () => generar.scrollIntoViewIfNeeded({ timeout: ESPERA_ELEMENTO }));
      await clic(t, generar);
      const dialogo = t.page.getByRole("dialog", { name: /en Conchalí/ });
      await visible(t, dialogo);
      // El aviso del agente aparece tras el clic; si el agente ya terminó, no alcanza a verse.
      await expect(dialogo.getByRole("status")).not.toHaveText("", { timeout: 3_000 }).catch(() => {});
      await paso(t.id, `que el agente termine el borrador (${dialogo.getByRole("status")} vacío)`, () =>
        expect(dialogo.getByRole("status")).toHaveText("", { timeout: ESPERA_BORRADOR }),
      );
      await paso(t.id, `llevar ${dialogo} al comienzo`, () => dialogo.evaluate((d) => (d.scrollTop = 0)));
      await visible(t, dialogo.getByText(/Borrador de IMIV/));
      await visible(t, dialogo.getByRole("heading", { name: "Resumen", exact: true }));
      t.dialogo = dialogo;
    },
    async filmar(t) {
      await esperar(t.p.antes ?? 2.5);
      const capitulo = t.dialogo.getByRole("heading", { name: /Declaración del tipo de informe/ });
      const guardar = t.dialogo.getByRole("button", { name: "Guardar PDF" });
      await visible(t, guardar);
      await paso(t.id, `desplazar el borrador hasta ${capitulo}`, async () => {
        await expect(capitulo).toHaveCount(1);
        const barra = await guardar.evaluate((b) => b.parentElement.getBoundingClientRect().bottom);
        await capitulo.evaluate(
          (h, { barra, ms }) =>
            new Promise((listo) => {
              let caja = h.parentElement;
              while (caja && !(caja.scrollHeight > caja.clientHeight + 1)) caja = caja.parentElement;
              if (!caja) return listo();
              const desde = caja.scrollTop;
              const delta = h.getBoundingClientRect().top - barra - 12;
              const t0 = performance.now();
              const suave = (x) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
              const cuadro = (ahora) => {
                const x = Math.min(1, (ahora - t0) / ms);
                caja.scrollTop = desde + delta * suave(x);
                if (x < 1) requestAnimationFrame(cuadro);
                else listo();
              };
              requestAnimationFrame(cuadro);
            }),
          { barra, ms: (t.p.desplazamiento ?? 1) * 1000 },
        );
      });
      const supuestos = t.dialogo.getByRole("heading", { name: "Supuestos y límites" });
      if (await supuestos.isVisible()) {
        const dentro = await supuestos.evaluate((h) => h.getBoundingClientRect().top < window.innerHeight);
        if (dentro) aviso(t.id, "«Supuestos y límites» quedó en cuadro; el guion pide no mostrarlo.");
      }
      await sostenerHastaElFinal(t);
    },
  },

  "09-cierre": { cierre: true },
};

// ---------------------------------------------------------------------------------------------
// Grabación de una toma

async function grabarToma(browser, toma) {
  const def = TOMAS[toma.id];
  const dir = path.join(BUILD, "cuadros", toma.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: ANCHO, height: ALTO }, deviceScaleFactor: 1, reducedMotion: "no-preference", locale: "es-CL" });
  const page = await context.newPage();
  const t = { id: toma.id, toma, page, p: toma.pausas ?? {} };
  page.on("pageerror", (e) => aviso(toma.id, `error en la página: ${e.message}`));
  page.on("response", async (r) => {
    if (!new URL(r.url()).pathname.endsWith("/meta.json")) return;
    const json = await r.json().catch(() => null);
    if (json?.bbox) t.meta = json;
  });
  try {
    const inicioPrep = Date.now();
    await def.preparar(t);
    console.log(`  preparada en ${((Date.now() - inicioPrep) / 1000).toFixed(1)} s`);
    t.cam = new Camara(page, dir);
    await paso(toma.id, "encender la cámara (Page.startScreencast)", () => t.cam.encender());
    t.cam.marcar("inicio");
    await def.filmar(t);
    t.cam.marcar("filmado");
    const cifras = await comprobarCifras(t);
    const bandas = await def.encuadre(t);
    cifrasEn45(t, cifras, bandas);
    const cuadros = await t.cam.apagar();
    const tam = cuadros.at(-1);
    if (tam.ancho !== ANCHO || tam.alto !== ALTO) aviso(toma.id, `los cuadros miden ${tam.ancho}x${tam.alto}, no ${ANCHO}x${ALTO}`);
    return { id: toma.id, cuadros, marcas: t.cam.marcas, bandas };
  } finally {
    await context.close();
  }
}

/**
 * Arma la secuencia a FPS fijo con enlaces a los cuadros grabados. Si lo filmado dura más que la toma,
 * corta el medio de la espera marcada; si no hay espera marcada, acelera parejo. Nunca corta el final.
 */
function secuencia(toma, grabada) {
  const dir = path.join(BUILD, "secuencias", toma.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const { inicio, filmado, esperaDesde, esperaHasta } = grabada.marcas;
  const cuadros = grabada.cuadros.map((c) => ({ ...c, t: c.t - inicio })).sort((a, b) => a.t - b.t);
  const largo = filmado - inicio;
  const meta = toma.seconds;
  let aFuente = (s) => s;
  let nota = "";
  const exceso = largo - meta;
  if (exceso > 1 / FPS) {
    const espera = esperaDesde !== undefined ? [esperaDesde - inicio, esperaHasta - inicio] : null;
    if (espera && espera[1] - espera[0] > exceso + 0.4) {
      const medio = (espera[0] + espera[1]) / 2;
      const corteDesde = medio - exceso / 2;
      aFuente = (s) => (s < corteDesde ? s : s + exceso);
      nota = `corté ${exceso.toFixed(2)} s del medio de la espera`;
    } else {
      aFuente = (s) => (s * largo) / meta;
      nota = `aceleré ×${(largo / meta).toFixed(2)} para caber en ${meta} s`;
      aviso(toma.id, `lo filmado dura ${largo.toFixed(2)} s y la toma ${meta} s: ${nota}`);
    }
  }
  const n = Math.round(meta * FPS);
  let j = 0;
  for (let k = 0; k < n; k++) {
    const s = aFuente(k / FPS);
    while (j + 1 < cuadros.length && cuadros[j + 1].t <= s) j++;
    fs.linkSync(cuadros[j].archivo, path.join(dir, `${String(k).padStart(5, "0")}.jpg`));
  }
  console.log(`  ${cuadros.length} cuadros en ${largo.toFixed(2)} s filmados → ${n} cuadros a ${FPS} fps${nota ? `; ${nota}` : ""}`);
  return { dir, cuadros: n };
}

// ---------------------------------------------------------------------------------------------
// Subtítulos y tarjeta de cierre, dibujados con HTML y las fuentes de la app

function fuenteBase64(archivo) {
  return `data:font/ttf;base64,${fs.readFileSync(path.join(FUENTES, archivo)).toString("base64")}`;
}

const escapar = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function css() {
  return `
    @font-face { font-family: Inter; font-weight: 400; src: url(${fuenteBase64("Inter-Regular.ttf")}); }
    @font-face { font-family: Inter; font-weight: 600; src: url(${fuenteBase64("Inter-SemiBold.ttf")}); }
    @font-face { font-family: Grotesk; font-weight: 700; src: url(${fuenteBase64("SpaceGrotesk-Bold.ttf")}); }
    * { margin: 0; box-sizing: border-box; }
    html, body { background: transparent; }
    .sub { font-family: Inter; font-weight: 600; color: #fff; text-align: center; text-wrap: balance; letter-spacing: -0.005em; }
    .cierre { display: flex; flex-direction: column; align-items: center; justify-content: center; width: 100vw; height: 100vh; background: ${COLORES.fondo}; text-align: center; }
    .cierre h1 { font-family: Grotesk; font-weight: 700; color: ${COLORES.tinta}; line-height: 1; letter-spacing: -0.02em; }
    .cierre .raya { background: ${COLORES.marca}; }
    .cierre p { font-family: Inter; font-weight: 400; color: ${COLORES.grafito}; text-wrap: balance; }`;
}

async function dibujar(page, ancho, alto, cuerpo, archivo, transparente) {
  await page.setViewportSize({ width: ancho, height: alto });
  await page.setContent(`<!doctype html><html lang="es"><head><meta charset="utf-8"><style>${css()}</style></head><body>${cuerpo}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: archivo, omitBackground: transparente });
}

async function dibujarGraficas(browser) {
  const dir = path.join(BUILD, "graficas");
  fs.mkdirSync(dir, { recursive: true });
  const page = await browser.newPage();
  for (const toma of guion.shots) {
    const texto = escapar(toma.caption);
    // 16:9: recuadro tinta abajo al centro, dentro del margen seguro.
    await dibujar(
      page,
      ANCHO,
      ALTO,
      `<div style="position:absolute;left:0;right:0;bottom:64px;display:flex;justify-content:center">
         <div class="sub" style="max-width:1320px;background:${COLORES.tinta};padding:22px 44px 26px;border-radius:14px;font-size:58px;line-height:1.18">${texto}</div>
       </div>`,
      path.join(dir, `sub-16x9-${toma.id}.png`),
      true,
    );
    // 4:5: franja tinta a todo el ancho bajo el contenido.
    await dibujar(
      page,
      V45.ancho,
      V45.franja,
      `<div style="width:100vw;height:100vh;background:${COLORES.tinta};display:flex;align-items:center;justify-content:center;padding:0 56px">
         <div class="sub" style="font-size:54px;line-height:1.16">${texto}</div>
       </div>`,
      path.join(dir, `sub-4x5-${toma.id}.png`),
      false,
    );
  }
  const cierre = guion.shots.find((s) => s.id === "09-cierre") ?? {};
  const tarjeta = (titulo, raya, sub, ancho) =>
    `<div class="cierre">
       <h1 style="font-size:${titulo}px">${escapar(cierre.titulo ?? "Inercia")}</h1>
       <div class="raya" style="width:${raya}px;height:${Math.round(raya / 12)}px;margin:${Math.round(titulo * 0.16)}px 0 ${Math.round(titulo * 0.3)}px"></div>
       <p style="font-size:${sub}px;line-height:1.25;max-width:${ancho}px">${escapar(cierre.bajada ?? "")}</p>
     </div>`;
  await dibujar(page, ANCHO, ALTO, tarjeta(180, 168, 48, 1500), path.join(dir, "cierre-16x9.png"), false);
  await dibujar(page, V45.ancho, V45.contenido, tarjeta(170, 150, 46, 860), path.join(dir, "cierre-4x5.png"), false);
  await page.close();
  return dir;
}

// ---------------------------------------------------------------------------------------------
// Pasos de ffmpeg: build/montaje.sh, que corre grabar.sh

const q = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/**
 * Cada banda se recorta y se escala a 1080 de ancho, o a `escala` si la trae (y se centra sobre `fondo`).
 * La última banda absorbe los pocos píxeles que falten para completar el alto.
 */
function filtro45(bandas) {
  const escalas = bandas.map((b) => b.escala ?? V45.ancho / b.w);
  const anchos = bandas.map((b, i) => Math.min(V45.ancho, 2 * Math.round((b.w * escalas[i]) / 2)));
  const altos = bandas.map((b, i) => 2 * Math.round((b.h * escalas[i]) / 2));
  altos[altos.length - 1] += V45.contenido - altos.reduce((a, b) => a + b, 0);
  const n = bandas.length;
  const partes = [];
  const entradas = n === 1 ? ["[0:v]"] : bandas.map((_, i) => `[c${i}]`);
  if (n > 1) partes.push(`[0:v]split=${n}${entradas.join("")}`);
  bandas.forEach((b, i) => {
    const relleno = anchos[i] < V45.ancho ? `,pad=${V45.ancho}:${altos[i]}:(ow-iw)/2:0:color=${(b.fondo ?? COLORES.fondo).replace("#", "0x")}` : "";
    partes.push(`${entradas[i]}crop=${b.w}:${b.h}:${b.x}:${b.y},scale=${anchos[i]}:${altos[i]}:flags=lanczos${relleno},setsar=1[b${i}]`);
  });
  partes.push(`${bandas.map((_, i) => `[b${i}]`).join("")}[1:v]vstack=inputs=${n + 1}:shortest=1,scale=out_range=tv,format=yuv420p[v]`);
  return partes.join(";");
}

function montaje(grabadas, graficas) {
  const L = ["#!/usr/bin/env bash", "# Generado por grabar.mjs: no editar a mano.", "set -euo pipefail", `cd ${q(BUILD)}`, "mkdir -p clips/16x9 clips/4x5", ""];
  const ff = "ffmpeg -hide_banner -loglevel error -y";
  const intermedio = `-c:v libx264 -preset veryfast -crf 12 -pix_fmt yuv420p -color_range tv -r ${FPS} -an`;
  const cadena = { "16x9": [], "4x5": [] };
  for (const toma of guion.shots) {
    const def = TOMAS[toma.id];
    const fundido = toma.pausas?.fundido ?? 0;
    const largo = toma.seconds + fundido;
    const sub16 = path.join(graficas, `sub-16x9-${toma.id}.png`);
    const sub45 = path.join(graficas, `sub-4x5-${toma.id}.png`);
    const c16 = `clips/16x9/${toma.id}.mp4`;
    const c45 = `clips/4x5/${toma.id}.mp4`;
    const n = Math.round(largo * FPS);
    L.push(`echo ${q(`  ${toma.id}`)}`);
    if (def.cierre) {
      const img16 = path.join(graficas, "cierre-16x9.png");
      const img45 = path.join(graficas, "cierre-4x5.png");
      L.push(`${ff} -loop 1 -framerate ${FPS} -i ${q(img16)} -loop 1 -framerate ${FPS} -i ${q(sub16)} -filter_complex "[0:v][1:v]overlay=0:0,scale=out_range=tv,format=yuv420p[v]" -map "[v]" -frames:v ${n} ${intermedio} ${c16}`);
      L.push(`${ff} -loop 1 -framerate ${FPS} -i ${q(img45)} -loop 1 -framerate ${FPS} -i ${q(sub45)} -filter_complex "[0:v][1:v]vstack=inputs=2,scale=out_range=tv,format=yuv420p[v]" -map "[v]" -frames:v ${n} ${intermedio} ${c45}`);
    } else {
      const g = grabadas[toma.id];
      const entrada = `-framerate ${FPS} -i ${q(path.join(g.secuencia, "%05d.jpg"))}`;
      const relleno = fundido ? `,tpad=stop_mode=clone:stop_duration=${fundido}` : "";
      L.push(`${ff} ${entrada} -loop 1 -framerate ${FPS} -i ${q(sub16)} -filter_complex "[0:v][1:v]overlay=0:0:shortest=1${relleno},scale=out_range=tv,format=yuv420p[v]" -map "[v]" -frames:v ${n} ${intermedio} ${c16}`);
      L.push(`${ff} ${entrada} -loop 1 -framerate ${FPS} -i ${q(sub45)} -filter_complex "${filtro45(g.bandas)}${relleno ? `;[v]${relleno.slice(1)}[v2]` : ""}" -map "[${relleno ? "v2" : "v"}]" -frames:v ${n} ${intermedio} ${c45}`);
    }
    for (const v of Object.keys(cadena)) cadena[v].push({ archivo: `clips/${v}/${toma.id}.mp4`, segundos: toma.seconds, fundido });
  }
  for (const [v, clips] of Object.entries(cadena)) {
    const entradas = clips.map((c) => `-i ${c.archivo}`).join(" ");
    const pasos = clips.map((_, i) => `[${i}:v]setpts=PTS-STARTPTS,fps=${FPS},settb=1/${FPS}[e${i}]`);
    let actual = "[e0]";
    let acumulado = clips[0].segundos;
    clips.slice(1).forEach((c, i) => {
      const sale = `[x${i + 1}]`;
      if (c.fundido > 0) pasos.push(`${actual}[e${i + 1}]xfade=transition=fade:duration=${c.fundido}:offset=${(acumulado - c.fundido).toFixed(3)}${sale}`);
      else pasos.push(`${actual}[e${i + 1}]concat=n=2:v=1:a=0,settb=1/${FPS}${sale}`);
      actual = sale;
      acumulado += c.segundos;
    });
    pasos.push(`${actual}scale=out_range=tv,format=yuv420p[v]`);
    const salida = path.join(AQUI, `inercia-demo-${v}.mp4`);
    L.push(`echo ${q(`  exportando ${path.basename(salida)}`)}`);
    L.push(
      `${ff} ${entradas} -filter_complex ${q(pasos.join(";"))} -map "[v]" -c:v libx264 -preset slow -crf 20 -maxrate 4M -bufsize 8M -profile:v high -pix_fmt yuv420p -color_range tv -r ${FPS} -movflags +faststart -an ${q(salida)}`,
    );
  }
  const archivo = path.join(BUILD, "montaje.sh");
  fs.writeFileSync(archivo, L.join("\n") + "\n", { mode: 0o755 });
  return archivo;
}

// ---------------------------------------------------------------------------------------------

async function main() {
  const ids = guion.shots.map((s) => s.id);
  const sinFuncion = ids.filter((id) => !TOMAS[id]);
  if (sinFuncion.length) throw new FallaToma(`guion.json trae tomas que grabar.mjs no sabe filmar: ${sinFuncion.join(", ")}. Agrégalas en TOMAS.`);
  for (const toma of guion.shots) {
    const sueltas = cifrasSinComprobar(toma);
    if (sueltas.length) aviso(toma.id, `el subtítulo trae ${sueltas.map((c) => `«${c}»`).join(", ")} y ni debe_mostrar ni debe_contar lo comprueban.`);
  }
  const total = guion.shots.reduce((a, s) => a + s.seconds, 0);
  if (Math.abs(total - guion.total_seconds) > 0.01) console.warn(`AVISO: las tomas suman ${total} s y total_seconds dice ${guion.total_seconds} s.`);

  fs.mkdirSync(BUILD, { recursive: true });
  const registro = path.join(BUILD, "grabadas.json");
  const previas = fs.existsSync(registro) ? JSON.parse(fs.readFileSync(registro, "utf8")) : {};
  const grabadas = soloTomas ? previas : {};

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const toma of guion.shots) {
      if (TOMAS[toma.id].cierre) continue;
      if (soloTomas && !soloTomas.has(toma.id)) {
        if (!grabadas[toma.id]) throw new FallaToma(`[${toma.id}] no hay grabación previa en build/; graba sin TOMAS.`);
        continue;
      }
      console.log(`Toma ${toma.id} (${toma.seconds} s)`);
      const g = await grabarToma(browser, toma);
      const s = secuencia(toma, g);
      grabadas[toma.id] = { secuencia: s.dir, bandas: g.bandas };
      fs.writeFileSync(registro, JSON.stringify(grabadas, null, 1));
    }
    console.log("Subtítulos y cierre");
    const graficas = await dibujarGraficas(browser);
    const archivo = montaje(grabadas, graficas);
    console.log(`Listo: ${path.relative(AQUI, archivo)}`);
  } finally {
    await browser.close();
  }
  if (avisos.length) console.warn(`\n${avisos.length} aviso(s):\n${avisos.join("\n")}`);
}

main().catch((error) => {
  console.error(`\n${error instanceof FallaToma ? error.message : error.stack}`);
  if (!(error instanceof FallaCifra))
    console.error("\nSi cambió la interfaz, actualiza el paso de esa toma en TOMAS (grabar.mjs) y vuelve a correr ./grabar.sh.");
  process.exit(1);
});
