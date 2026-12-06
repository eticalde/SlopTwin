import { existsSync, readFileSync } from "node:fs";

const FIXTURES = new URL("../fixtures/model/", import.meta.url);
const FALLBACK_TIPO = "mall";

function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body));
  });
}

function fixtureFor(route, tipo, query) {
  if (route === "tipologias") return new URL("tipologias.json", FIXTURES);
  if (route === "base") {
    const own = new URL(`base-${new URLSearchParams(query).get("area")}.json`, FIXTURES);
    return existsSync(own) ? own : null;
  }
  if (route !== "proyecto" && route !== "barrido") return null;
  const own = new URL(`${route}-${tipo}.json`, FIXTURES);
  return existsSync(own) ? own : new URL(`${route}-${FALLBACK_TIPO}.json`, FIXTURES);
}

/** Plugin de Vite que responde /api con respuestas grabadas del modelo, para probar la app sin Python. */
export function recordedModel() {
  return {
    name: "recorded-model",
    configureServer(server) {
      server.middlewares.use("/api", async (req, res) => {
        const [route, query = ""] = (req.url ?? "").replace(/^\//, "").split("?");
        const body = req.method === "POST" ? await readBody(req) : "";
        const tipo = body ? JSON.parse(body).tipo : undefined;
        const file = fixtureFor(route, tipo, query);
        res.setHeader("X-Recorded-Model", "1");
        res.setHeader("Content-Type", "application/json");
        if (!file) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: `Sin respuesta grabada para /api/${route}` }));
          return;
        }
        res.end(readFileSync(file));
      });
    },
  };
}
