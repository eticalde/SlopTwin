/// <reference types="node" />
import { defineConfig } from "@playwright/test";

// Puerto propio, para no chocar con un `npm run dev` abierto.
const PORT = 5199;

export default defineConfig({
  testDir: "e2e",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // El Chrome instalado: los canvas del mapa necesitan GPU, y no hace falta bajar otro navegador.
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
    // Con movimiento reducido el reloj no parte solo y las capturas salen iguales.
    reducedMotion: "reduce",
    trace: "retain-on-failure",
  },
  // Las respuestas grabadas del modelo: las pruebas no necesitan Python.
  webServer: {
    command: `npm run dev:recorded -- --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
