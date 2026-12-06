/// <reference types="node" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { recordedModel } from "./scripts/recordedModel.js";

const MODEL_URL = process.env.INERCIA_MODEL_URL ?? "http://127.0.0.1:8765";
// Con `vite --mode recorded`, /api responde con respuestas grabadas en fixtures/model/.
const RECORDED_MODE = "recorded";

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === RECORDED_MODE && recordedModel()],
  // Two pages: the app and the design system reference.
  build: { rollupOptions: { input: ["index.html", "design-system.html"] } },
  server: {
    port: 5173,
    host: true,
    proxy: mode === RECORDED_MODE ? undefined : { "/api": MODEL_URL },
  },
}));
