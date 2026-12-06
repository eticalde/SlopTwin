import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { recordedModel } from "./scripts/recordedModel.js";

const MODEL_URL = "http://127.0.0.1:8765";
// Con `vite --mode recorded`, /api responde con respuestas grabadas en fixtures/model/.
const RECORDED_MODE = "recorded";

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === RECORDED_MODE && recordedModel()],
  server: {
    port: 5173,
    host: true,
    proxy: mode === RECORDED_MODE ? undefined : { "/api": MODEL_URL },
  },
}));
