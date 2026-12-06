import { expect, test } from "@playwright/test";
import { openTwin, openWorks, twinState, waitForTwin } from "./twin";

// Terreno junto al Metro Conchalí, el mismo de las respuestas grabadas.
const MALL_PLOT = "-70.6960,-33.3665;-70.6944,-33.3665;-70.6944,-33.3675;-70.6960,-33.3675";
const PARK_PLOT = "-70.6727,-33.3925;-70.6713,-33.3925;-70.6713,-33.3937;-70.6727,-33.3937";

test("Conchalí abre a la hora pedida con las calles dibujadas", async ({ page }) => {
  const errors = await openTwin(page, "/?time=18:00&paused");
  const state = await twinState(page);
  expect(state.area).toBe("conchali");
  expect(state.drawn.streets).toBeGreaterThan(0);
  expect(state.clock).toEqual({ time: "18:00:00", playing: false });
  expect(errors).toEqual([]);
});

test("Santa Lucía muestra semáforos y autos cuando se acerca", async ({ page }) => {
  const errors = await openTwin(page, "/?area=santa-lucia&zoom=16.4&time=08:00&paused&layers=speed,vehicles,signals,stops");
  await waitForTwin(page, (s) => s.drawn.cars > 0);
  const state = await twinState(page);
  expect(state.area).toBe("santa-lucia");
  expect(state.drawn.lights).toBeGreaterThan(0);
  expect(state.drawn.stops).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test("un mall en Conchalí se simula y pide IMIV", async ({ page }) => {
  const errors = await openTwin(page, `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.evaluation.carTripsPeak !== null);
  const { evaluation } = await twinState(page);
  expect(evaluation?.carTripsPeak).toBeGreaterThan(0);
  expect(evaluation?.imivCategory).toBe("Mayor");
  // La fila de Tránsito (DS 30) dice «Cumple»; la franja general puede decir otra cosa por las normas.
  await expect(page.locator(".evaluation-root .verdict-list").getByRole("button", { name: /Tránsito/ })).toContainText("Cumple");
  expect(errors).toEqual([]);
});

test("un parque público se simula sin IMIV", async ({ page }) => {
  const errors = await openTwin(page, `/?plot=${PARK_PLOT}&tipo=parque&promotor=publico&simulate&paused`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.evaluation.tipo !== null);
  const { evaluation } = await twinState(page);
  expect(evaluation?.tipo).toBe("parque");
  expect(evaluation?.carTripsPeak).toBe(0);
  expect(errors).toEqual([]);
});

test("los trenes de Metro corren con el horario de día laboral", async ({ page }) => {
  const errors = await openTwin(page, "/?area=santa-lucia&zoom=15&time=08:00&paused&layers=metro");
  await waitForTwin(page, (s) => s.drawn.trains > 0);
  // A las 3 de la mañana el Metro está cerrado.
  const night = await openTwin(page, "/?area=santa-lucia&zoom=15&time=03:00&paused&layers=metro");
  expect((await twinState(page)).drawn.trains).toBe(0);
  expect([...errors, ...night]).toEqual([]);
});

test("un semáforo nuevo entra al proyecto y vuelve a pedir el informe", async ({ page }) => {
  // Cruce de Julio Parra Santos con Arturo Pérez Canto, sin semáforo hoy.
  const junction: [number, number] = [-70.693029, -33.367336];
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/proyecto")) sent.push(request.postDataJSON().obras_dibujadas ?? null);
  });
  const errors = await openTwin(page, `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused&zoom=17.5&lon=-70.694169&lat=-33.366696`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.evaluation.carTripsPeak !== null);
  await openWorks(page);
  await page.getByRole("button", { name: "Agregar semáforo" }).click();
  const spot = await page.evaluate(([lon, lat]) => window.__inercia!.toPage(lon, lat), junction);
  expect(spot?.covered).toBe(false);
  await page.mouse.click(spot!.x, spot!.y);
  await expect(page.locator(".works-list li")).toHaveText(/Semáforo en Julio Parra Santos con Arturo Pérez Canto/);
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[0]).toBeNull();
  expect(sent[1]).toMatchObject({ semaforos: [{ lon: expect.closeTo(junction[0], 4), lat: expect.closeTo(junction[1], 4) }], calles: [] });
  await waitForTwin(page, (s) => s.drawn.lights > 0);
  // El modelo grabado es anterior a las obras: el panel avisa que no las leyó.
  await expect(page.locator(".works-note")).toHaveText(/no reconoce las obras/);
  expect(errors).toEqual([]);
});

test("la entrada marcada en el terreno va en el pedido al modelo", async ({ page }) => {
  // Borde del terreno que da a Julio Parra Santos.
  const gate: [number, number] = [-70.6945, -33.3674];
  const sent: unknown[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/proyecto")) sent.push(request.postDataJSON().accesos_marcados ?? null);
  });
  const errors = await openTwin(page, `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused&zoom=17.5&lon=-70.694169&lat=-33.366696`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.evaluation.carTripsPeak !== null);
  await openWorks(page);
  await page.getByRole("button", { name: "Marcar entrada" }).click();
  const spot = await page.evaluate(([lon, lat]) => window.__inercia!.toPage(lon, lat), gate);
  expect(spot?.covered).toBe(false);
  await page.mouse.click(spot!.x, spot!.y);
  // Con un solo lado marcado, los autos entran y salen por ahí.
  await expect(page.locator(".works-list li")).toHaveText(/Entrada y salida por Julio Parra Santos/);
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[0]).toBeNull();
  expect(sent[1]).toEqual({ entrada: { lon: expect.closeTo(gate[0], 4), lat: expect.closeTo(gate[1], 4) } });
  expect((await twinState(page)).access).toEqual(sent[1]);
  // El modelo grabado es anterior a los accesos marcados: el panel avisa que no los leyó.
  await expect(page.locator(".works-note")).toHaveText(/no reconoce la entrada y la salida/);
  await page.getByRole("button", { name: /^Quitar: Entrada y salida/ }).click();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent[2]).toBeNull();
  expect(errors).toEqual([]);
});

test("el borrador del IMIV se abre con sus capítulos aunque el agente no responda", async ({ page }) => {
  const errors = await openTwin(page, `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.evaluation.carTripsPeak !== null);
  await page.getByRole("button", { name: "Generar borrador IMIV" }).click();
  const draft = page.getByRole("dialog", { name: /en Conchalí/ });
  await expect(draft).toBeVisible();
  // Las respuestas grabadas no traen /api/redactar: el borrador queda con la plantilla.
  await expect(draft.getByRole("status")).toHaveText("");
  await expect(draft.locator(".draft-chapter")).toHaveCount(13);
  await expect(draft).toContainText("le corresponde un IMIV mayor");
  await expect(draft.locator("figure img")).toHaveAttribute("src", /^data:image\/png/);
  await page.keyboard.press("Escape");
  await expect(draft).toBeHidden();
  expect(errors).toEqual([]);
});
