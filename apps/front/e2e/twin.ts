import { expect, type Page } from "@playwright/test";
import type { AgentState } from "../src/agentHooks";

/**
 * Abre una vista del gemelo y espera a que el mapa dibuje su primer cuadro.
 *
 * Args:
 *   page: la página de la prueba.
 *   path: ruta con los parámetros de la vista, por ejemplo `/?area=santa-lucia&paused`.
 *
 * Returns:
 *   Los errores no capturados de la página, que se van llenando mientras dura la prueba.
 */
export async function openTwin(page: Page, path: string): Promise<Error[]> {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto(path);
  await page.waitForFunction(() => window.__inercia?.isReady() === true);
  return errors;
}

/**
 * Lee el estado del gemelo.
 *
 * Args:
 *   page: la página de la prueba.
 *
 * Returns:
 *   El estado publicado en `window.__inercia`.
 */
export function twinState(page: Page): Promise<AgentState> {
  return page.evaluate(() => window.__inercia!.state());
}

/**
 * Espera hasta que el estado del gemelo cumpla una condición.
 *
 * Args:
 *   page: la página de la prueba.
 *   check: la condición sobre el estado. Si no se cumple a tiempo, el error trae el último estado.
 */
export async function waitForTwin(page: Page, check: (state: AgentState) => boolean) {
  let last: AgentState | null = null;
  try {
    await expect
      .poll(async () => {
        last = await twinState(page);
        return check(last);
      })
      .toBe(true);
  } catch (error) {
    throw new Error(`El gemelo no llegó al estado esperado. Último estado: ${JSON.stringify(last, null, 2)}`, { cause: error });
  }
}

/**
 * Abre el chip de "Accesos y obras" si las herramientas de obras no están visibles.
 *
 * Args:
 *   page: la página de la prueba.
 *
 * Returns:
 *   Nada.
 */
export async function openWorks(page: Page) {
  const tools = page.getByRole("button", { name: /^(Marcar entrada|Agregar semáforo)/ }).first();
  if (!(await tools.isVisible())) {
    await page.getByRole("button", { name: /^Accesos y obras/ }).click();
  }
}
