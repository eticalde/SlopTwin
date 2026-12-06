// Prueba de humo del gemelo: abre vistas por URL en Chrome sin ventana y revisa lo que publica
// window.__inercia. Uso: npm run smoke -- [--url http://localhost:5173] [--out carpeta]
// Necesita el servidor de desarrollo de Vite (window.__inercia solo existe ahí).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const READY_TIMEOUT_MS = 20_000;
const RESULT_TIMEOUT_MS = 20_000;
const POLL_MS = 250;
// Terreno de prueba junto al Metro Conchalí, el mismo de las respuestas grabadas.
const MALL_PLOT = "-70.6960,-33.3665;-70.6944,-33.3665;-70.6944,-33.3675;-70.6960,-33.3675";

const CHECKS = [
  {
    name: "conchali",
    path: "/?time=18:00&paused",
    verify: (s) => [
      [s.area === "conchali", `zona ${s.area}`],
      [s.drawn.streets > 0, `${s.drawn.streets} calles dibujadas`],
      [s.clock.time === "18:00:00" && !s.clock.playing, `reloj ${s.clock.time}, ${s.clock.playing ? "corriendo" : "pausado"}`],
    ],
  },
  {
    name: "santa-lucia-semaforos",
    path: "/?area=santa-lucia&zoom=16.4&layers=speed,signals,stops&paused",
    verify: (s) => [
      [s.area === "santa-lucia", `zona ${s.area}`],
      [s.drawn.lights > 0, `${s.drawn.lights} luces de semáforo dibujadas`],
      [s.drawn.stops > 0, `${s.drawn.stops} paraderos dibujados`],
      [s.drawn.cars === 0, `${s.drawn.cars} autos (capa apagada)`],
    ],
  },
  {
    name: "proyecto-mall",
    path: `/?plot=${MALL_PLOT}&tipo=mall&simulate&paused`,
    needsModel: true,
    verify: (s) => [
      [s.evaluation?.carTripsPeak > 0, `${s.evaluation?.carTripsPeak} autos/h en punta`],
      [Boolean(s.evaluation?.imivCategory), `IMIV ${s.evaluation?.imivCategory}`],
      [s.evaluation?.error === null, `error del modelo: ${s.evaluation?.error}`],
    ],
  },
];

function parseArgs(argv) {
  const args = { url: "http://localhost:5173", out: join(tmpdir(), "inercia-smoke") };
  for (let i = 0; i < argv.length; i += 2) args[argv[i].replace(/^--/, "")] = argv[i + 1];
  return args;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function launchChrome(profile) {
  const chrome = process.env.CHROME_PATH ?? (existsSync(MAC_CHROME) ? MAC_CHROME : "google-chrome");
  // Sin --disable-gpu: con él, los canvas del mapa salen en blanco.
  const proc = spawn(chrome, [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--force-prefers-reduced-motion",
    "--window-size=1440,900",
    "--no-first-run",
    "--no-default-browser-check",
    "about:blank",
  ]);
  const portFile = join(profile, "DevToolsActivePort");
  for (let waited = 0; waited < READY_TIMEOUT_MS; waited += POLL_MS) {
    if (existsSync(portFile)) return { proc, port: readFileSync(portFile, "utf8").split("\n")[0] };
    await sleep(POLL_MS);
  }
  proc.kill();
  throw new Error(`Chrome no abrió el puerto de depuración (${chrome})`);
}

async function connect(port) {
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener("open", resolve));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      pending.set(++id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.result?.value;
  return { ws, send, evaluate };
}

async function waitFor(evaluate, expression, timeoutMs) {
  for (let waited = 0; waited < timeoutMs; waited += POLL_MS) {
    if (await evaluate(expression)) return true;
    await sleep(POLL_MS);
  }
  return false;
}

async function runCheck(page, args, check) {
  await page.send("Page.navigate", { url: args.url + check.path });
  const ready = await waitFor(page.evaluate, "window.__inercia?.isReady() === true", READY_TIMEOUT_MS);
  if (!ready) {
    const hooked = await page.evaluate("Boolean(window.__inercia)");
    return { status: "FAIL", lines: [hooked ? "el mapa no terminó de cargar" : "no hay window.__inercia: ¿es el servidor de desarrollo?"] };
  }
  if (check.needsModel) {
    if ((await page.evaluate("window.__inercia.state().catalog")) === "loading") {
      await waitFor(page.evaluate, "window.__inercia.state().catalog !== 'loading'", READY_TIMEOUT_MS);
    }
    if ((await page.evaluate("window.__inercia.state().catalog")) === "down") {
      return { status: "SKIP", lines: ["modelo apagado: levanta apps/model/servidor.py o usa npm run dev:recorded"] };
    }
    await waitFor(page.evaluate, "(e => e && !e.loading && (e.carTripsPeak !== null || e.error))(window.__inercia.state().evaluation)", RESULT_TIMEOUT_MS);
  }
  const state = await page.evaluate("window.__inercia.state()");
  const errors = await page.evaluate("window.__inercia.errors()");
  const shot = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(args.out, `${check.name}.png`), Buffer.from(shot.result.data, "base64"));
  const results = [...check.verify(state), [errors.length === 0, `${errors.length} errores${errors.length ? `: ${errors[0].message}` : ""}`]];
  return {
    status: results.every(([ok]) => ok) ? "PASS" : "FAIL",
    lines: results.map(([ok, text]) => `${ok ? "ok " : "NO "} ${text}`),
  };
}

const args = parseArgs(process.argv.slice(2));
mkdirSync(args.out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), "inercia-chrome-"));
const { proc, port } = await launchChrome(profile);
let failed = false;
try {
  const page = await connect(port);
  await page.send("Page.enable");
  await page.send("Runtime.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  for (const check of CHECKS) {
    const { status, lines } = await runCheck(page, args, check);
    failed ||= status === "FAIL";
    console.log(`${status}  ${check.name}  (${check.path})`);
    for (const line of lines) console.log(`      ${line}`);
  }
  page.ws.close();
} finally {
  const exited = new Promise((resolve) => proc.once("exit", resolve));
  proc.kill();
  await exited;
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
console.log(`Capturas en ${args.out}`);
process.exit(failed ? 1 : 0);
