import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { colasPorAumento, type Movilidad } from "../src/movilidad";
import { openTwin, twinState, waitForTwin } from "./twin";

const RECORDED_MALL: { movilidad: Movilidad } = JSON.parse(readFileSync(new URL("../fixtures/model/proyecto-mall.json", import.meta.url), "utf8"));

const MALL_PLOT = "-70.6960,-33.3665;-70.6944,-33.3665;-70.6944,-33.3675;-70.6960,-33.3675";
// La tarjeta y el mapa cuentan la misma cola con esta diferencia como máximo.
const QUEUE_TOLERANCE = 0.1;
// Un ciclo de semáforo, en pasos de 2 s: la cola del modelo es la más larga que alcanza el ciclo.
const CYCLE_S = 90;
const SAMPLE_STEP_S = 2;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;

function clockText(t: number) {
  const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
  return `${pad(t / SECONDS_PER_HOUR)}:${pad((t % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)}:${pad(t % SECONDS_PER_MINUTE)}`;
}

test("los autos salen del modelo y la cola del mapa calza con la tarjeta", async ({ page }) => {
  const errors = await openTwin(page, `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused&page=barrio`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.evaluation.carTripsPeak !== null);

  const card = page.locator(".kpi-select", { hasText: "La cola que más crece" });
  const text = await card.innerText();
  const onBlock = Number(/(\d+) en su cuadra/.exec(text)?.[1]);
  expect(onBlock).toBeGreaterThan(0);
  await card.getByRole("button", { name: "Ver colas en el mapa y en detalle" }).click();
  await waitForTwin(page, (s) => s.cars === "model" && s.drawn.modelCars > 0 && (s.view?.zoom ?? 0) >= 15);

  // El tramo de la tarjeta, elegido como lo elige la tarjeta, de la respuesta grabada que la llenó.
  const segmentId = colasPorAumento(RECORDED_MALL.movilidad.colas.tramos)[0].id;
  const cardTime = (await twinState(page)).clock.time;
  const [h, m, s] = cardTime.split(":").map(Number);
  const start = h * SECONDS_PER_HOUR + m * SECONDS_PER_MINUTE + s;
  let longest = 0;
  for (let dt = 0; dt < CYCLE_S; dt += SAMPLE_STEP_S) {
    const t = start + dt;
    await page.evaluate((time) => window.__inercia!.setTime(time), clockText(t));
    const drawn = await page.waitForFunction(
      ([id, time]) => {
        const queue = window.__inercia!.queueOn(id as string);
        return queue && queue.t === time ? queue.cars : null;
      },
      [segmentId, t] as const,
    );
    longest = Math.max(longest, (await drawn.jsonValue()) as number);
  }
  test.info().annotations.push({ type: "cola", description: `${segmentId}: tarjeta ${onBlock} autos, mapa ${longest}` });
  expect(Math.abs(longest - onBlock) / onBlock).toBeLessThanOrEqual(QUEUE_TOLERANCE);
  expect(errors).toEqual([]);
});

test("con render=engine los autos son los agentes del motor", async ({ page }) => {
  const errors = await openTwin(page, `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused&render=engine&zoom=17&lon=-70.6952&lat=-33.3670&time=18:00`);
  await waitForTwin(page, (s) => s.evaluation?.loading === false && s.drawn.cars > 0);
  const state = await twinState(page);
  expect(state.cars).toBe("engine");
  expect(state.layers?.agents).toBe(true);
  expect(state.drawn.modelCars).toBe(0);
  expect(errors).toEqual([]);
});
