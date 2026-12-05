import { useEffect, useMemo, useState } from "react";
import { loadTwin, type TwinData } from "./data";
import { applyScenario, loadScenarioIndex, marksFor, type ScenarioIndex } from "./scenarios";
import { MapCanvas, type Selection } from "./map/MapCanvas";
import type { LayerVisibility } from "./map/render";
import { clock } from "./sim/clock";
import { Inspector } from "./ui/Inspector";
import { LayersPanel } from "./ui/LayersPanel";
import { ScenarioPanel } from "./ui/ScenarioPanel";
import { Legend } from "./ui/Legend";
import { Timeline } from "./ui/Timeline";

const DEFAULT_LAYERS: LayerVisibility = {
  speed: true,
  vehicles: true,
  buses: true,
  stops: true,
  buildings: true,
};

export function App() {
  const [data, setData] = useState<TwinData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [selection, setSelection] = useState<Selection>(null);
  const [index, setIndex] = useState<ScenarioIndex | null>(null);
  const [scenarioId, setScenarioId] = useState("base");
  const [diff, setDiff] = useState(false);
  const [version, setVersion] = useState(0);

  const scenario = index?.escenarios.find((s) => s.id === scenarioId) ?? null;
  const marks = useMemo(() => marksFor(index, scenario), [index, scenario]);
  const focus = useMemo(
    () => (index && scenario?.archivo ? { lon: index.sitio.lon, lat: index.sitio.lat, zoom: 15.6, key: "sitio" } : null),
    [index, scenario],
  );

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    applyScenario(data, scenario?.archivo ? scenario : null)
      .then(() => {
        if (!cancelled) setVersion((v) => v + 1);
      })
      .catch((err: Error) => setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [data, scenario]);

  const selectScenario = (id: string) => {
    setScenarioId(id);
    const next = index?.escenarios.find((s) => s.id === id);
    if (!next?.archivo) setDiff(false);
  };

  useEffect(() => {
    Promise.all([loadTwin(), loadScenarioIndex()])
      .then(([twin, scenarios]) => {
        setIndex(scenarios);
        setData(twin);
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) clock.play();
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, button, select, textarea, [role=slider]")) return;
      if (event.code === "Space") {
        event.preventDefault();
        clock.toggle();
      } else if (event.key === "ArrowRight") {
        clock.setTime(clock.get().t + 900);
      } else if (event.key === "ArrowLeft") {
        clock.setTime(clock.get().t - 900);
      } else if (event.key === "Escape") {
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error) {
    return (
      <main className="status">
        <h1>No se cargaron los datos</h1>
        <p>{error}</p>
        <p>
          Genera los datos con <code>npm run data</code> dentro de <code>apps/front</code> y recarga la página.
        </p>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="status" aria-busy="true">
        <p>Cargando la red vial…</p>
      </main>
    );
  }

  return (
    <main className="app">
      <MapCanvas
        data={data}
        layers={layers}
        selection={selection}
        onSelect={setSelection}
        mode={diff ? "diff" : "speed"}
        marks={marks}
        version={version}
        focus={focus}
      />
      <div className="overlay overlay-left">
        <header className="brand panel">
          <h1>Gemelo digital del tránsito</h1>
          <p>{data.meta.area}</p>
        </header>
        {index && (
          <ScenarioPanel index={index} selectedId={scenarioId} onSelect={selectScenario} diff={diff} onDiff={setDiff} />
        )}
        <LayersPanel layers={layers} onChange={setLayers} zoomHint />
      </div>
      <div className="overlay overlay-right">
        <Inspector data={data} selection={selection} onClose={() => setSelection(null)} />
      </div>
      <div className="overlay overlay-bottom">
        <Legend diff={diff} />
        <Timeline profile={data.meta.profile.ratio} meanSpeed={data.meta.profile.speed} binS={data.meta.bin_s} />
      </div>
    </main>
  );
}
