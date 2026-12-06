import type { Plugin } from "vite";

/** Plugin de Vite que responde /api con respuestas grabadas del modelo, para probar la app sin Python. */
export function recordedModel(): Plugin;
