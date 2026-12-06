import { test } from "@playwright/test";
import { openTwin } from "./twin";

// Punto de partida de los agentes de Playwright: el gemelo abierto y listo, con el modelo grabado.
// El mapa es un canvas que el árbol de accesibilidad no ve. Para llegar a una vista usa los parámetros
// de URL (zona, zoom, hora, capas, terreno; ver README de apps/front), y para revisar el mapa lee
// window.__inercia con los ayudantes de e2e/twin.ts. Antes de hacer clic en un punto del mapa, revisa
// que window.__inercia.toPage(lon, lat) no venga con covered: true.
test("seed", async ({ page }) => {
  await openTwin(page, "/?paused");
});
