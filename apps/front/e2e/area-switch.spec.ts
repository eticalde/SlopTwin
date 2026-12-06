import { expect, test } from "@playwright/test";
import { openTwin, waitForTwin } from "./twin";

// Al cambiar de zona el mapa se desmonta; un cuadro pedido en ese momento no debe romper la página.
test("cambiar de Conchalí a Santa Lucía con el selector no deja errores y dibuja el mapa", async ({ page }) => {
  const errors = await openTwin(page, "/?paused");
  await page.getByRole("button", { name: /Conchalí/ }).click();
  await page.getByRole("option", { name: /Santa Lucía/ }).click();
  await waitForTwin(page, (s) => s.area === "santa-lucia" && s.drawn.streets > 0);
  await expect(page.getByRole("button", { name: /Santa Lucía/ })).toBeVisible();
  expect(errors).toEqual([]);
});
