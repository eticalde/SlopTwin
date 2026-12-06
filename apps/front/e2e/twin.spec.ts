import { expect, test } from "@playwright/test";
import { openTwin, twinState, waitForTwin } from "./twin";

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
  await expect(page.locator(".verdict-hero .verdict")).toHaveText("Cumple");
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
