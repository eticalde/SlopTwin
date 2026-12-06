// Escribe signal_plan.json junto al network.json de cada zona: el ciclo y el verde con que la simulación del mapa
// descarga cada tramo que termina en un semáforo, para que el modelo de escenarios use los mismos planes.
// Uso: node scripts/exportSignalPlans.mjs [zona ...]   (sin zonas, todas las de public/data/areas.json)
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "vite";

const PUBLIC_DATA = new URL("../public/data/", import.meta.url);
const ARCHIVO = "signal_plan.json";

// La simulación carga los datos con fetch: aquí se leen del disco.
globalThis.fetch = async (url) => {
  const path = String(url).replace(/^.*?data\//, "");
  try {
    return new Response(await readFile(new URL(path, PUBLIC_DATA)));
  } catch {
    return new Response(null, { status: 404 });
  }
};

const { areas } = JSON.parse(await readFile(new URL("areas.json", PUBLIC_DATA), "utf8"));
const pedidas = process.argv.slice(2);
const zonas = pedidas.length ? areas.filter((a) => pedidas.includes(a.id)) : areas;

const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
try {
  const { loadTwin } = await vite.ssrLoadModule("/src/data.ts");
  const { buildNet, CTRL_SIGNAL } = await vite.ssrLoadModule("/src/sim/network.ts");
  for (const zona of zonas) {
    const data = await loadTwin(zona.path);
    const net = buildNet(data);
    // El plan que cuenta es el del último enlace del tramo, el que llega a la línea de detención.
    const segToLast = new Map();
    for (let l = 0; l < net.nLinks; l++) {
      const last = segToLast.get(net.seg[l]);
      if (last === undefined || net.s0[l] > net.s0[last]) segToLast.set(net.seg[l], l);
    }
    const idToPlan = {};
    for (const [s, l] of segToLast) {
      if (net.ctrl[l] !== CTRL_SIGNAL) continue;
      const plan = net.signals[net.signal[l]];
      idToPlan[data.segments[s].id] = { ctrl: "signal", cycle: plan.cycle, green: plan.green[net.group[l]], signal: plan.id };
    }
    const destino = new URL(zona.path ? `${zona.path}/${ARCHIVO}` : ARCHIVO, PUBLIC_DATA);
    await writeFile(destino, JSON.stringify({ segments: idToPlan }));
    console.log(`${zona.id}: ${Object.keys(idToPlan).length} tramos con semáforo de ${data.segments.length}`);
  }
} finally {
  await vite.close();
}
