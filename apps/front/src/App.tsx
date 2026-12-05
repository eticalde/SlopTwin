import { useEffect, useMemo, useState } from "react";
import { loadAreas, loadTwin, type AreaInfo, type TwinData } from "./data";
import { latToV, lonToU } from "./geo";
import {
  loadCatalog,
  polygonArea,
  SHORT_LABEL,
  simulateProject,
  sweepProject,
  type Catalog,
  type Features,
  type ProjectResult,
  type Sweep,
} from "./project";
import { applyOverlay, applyScenario, loadScenarioIndex, marksFor, NO_MARKS, type MapMarks, type ScenarioIndex } from "./scenarios";
import { MapCanvas, type Selection } from "./map/MapCanvas";
import type { LayerVisibility } from "./map/render";
import { clock } from "./sim/clock";
import { AreaPicker } from "./ui/AreaPicker";
import { Inspector } from "./ui/Inspector";
import { LayersPanel } from "./ui/LayersPanel";
import { ProjectPanel, Requirements } from "./ui/ProjectPanel";
import { integer, ResultsPanel } from "./ui/ResultsPanel";
import { Measures, ScenarioPanel } from "./ui/ScenarioPanel";
import { SweepChart } from "./ui/SweepChart";
import { Legend } from "./ui/Legend";
import { Timeline } from "./ui/Timeline";

const DEFAULT_LAYERS: LayerVisibility = {
  speed: true,
  vehicles: true,
  buses: true,
  stops: true,
  buildings: true,
};

const HOME_AREA = "conchali";

export function App() {
  const [data, setData] = useState<TwinData | null>(null);
  const [areas, setAreas] = useState<AreaInfo[]>([]);
  const [areaId, setAreaId] = useState(HOME_AREA);
  const [error, setError] = useState<string | null>(null);
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  const [selection, setSelection] = useState<Selection>(null);
  const [index, setIndex] = useState<ScenarioIndex | null>(null);
  const [scenarioId, setScenarioId] = useState("base");
  const [diff, setDiff] = useState(false);
  const [version, setVersion] = useState(0);
  const [mode, setMode] = useState<"cortijo" | "nuevo">("cortijo");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [polygon, setPolygon] = useState<[number, number][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [closed, setClosed] = useState(false);
  const [tipo, setTipo] = useState("mall");
  const [features, setFeatures] = useState<Features>({});
  const [requested, setRequested] = useState(false);
  const [result, setResult] = useState<ProjectResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [sweep, setSweep] = useState<Sweep | null>(null);
  const [sweeping, setSweeping] = useState(false);

  const isHome = areaId === HOME_AREA;
  const scenario = index?.escenarios.find((s) => s.id === scenarioId) ?? null;
  const marks = useMemo<MapMarks>(() => {
    if (!isHome) return NO_MARKS;
    if (mode === "cortijo") return marksFor(index, scenario);
    const at = (p: { lon: number; lat: number }) => ({ u: lonToU(p.lon), v: latToV(p.lat) });
    return {
      ...NO_MARKS,
      terreno: polygon.map(([lon, lat]) => at({ lon, lat })),
      terrenoAbierto: drawing,
      sitio: result ? at(result.sitio) : null,
      etiqueta: result ? (SHORT_LABEL[result.tipo] ?? result.nombre) : "",
      accesos: result ? result.accesos.map(at) : [],
    };
  }, [isHome, mode, index, scenario, polygon, drawing, result]);
  const focus = useMemo(
    () =>
      isHome && mode === "cortijo" && index && scenario?.archivo
        ? { lon: index.sitio.lon, lat: index.sitio.lat, zoom: 15.6, key: "sitio" }
        : null,
    [isHome, mode, index, scenario],
  );
  const areaM2 = useMemo(() => polygonArea(polygon), [polygon]);
  const hasResults = isHome && (mode === "cortijo" ? Boolean(index && scenario?.archivo) : Boolean(result));

  useEffect(() => {
    if (!data || !isHome) return;
    let cancelled = false;
    const run =
      mode === "nuevo"
        ? Promise.resolve(applyOverlay(data, result?.overlay ?? null))
        : applyScenario(data, scenario?.archivo ? scenario : null);
    run
      .then(() => {
        if (!cancelled) setVersion((v) => v + 1);
      })
      .catch((err: Error) => setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [data, isHome, mode, scenario, result]);

  useEffect(() => {
    if (!requested || !closed || polygon.length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        setLoading(true);
        setSimError(null);
        simulateProject({ tipo, poligono: polygon, caracteristicas: features }, controller.signal)
          .then((r) => {
            setResult(r);
            setLoading(false);
          })
          .catch((err: Error) => {
            if (err.name === "AbortError") return;
            setSimError(err.message);
            setLoading(false);
          });
      },
      result ? 400 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // Vuelve a simular cuando cambia el proyecto, no cuando llega el resultado.
  }, [requested, closed, polygon, tipo, features]);

  useEffect(() => {
    setSweep(null);
  }, [polygon, tipo, features.estacionamientos]);

  const runSweep = () => {
    setSweeping(true);
    setSimError(null);
    sweepProject({ tipo, poligono: polygon, caracteristicas: features })
      .then(setSweep)
      .catch((err: Error) => setSimError(err.message))
      .finally(() => setSweeping(false));
  };
  const pickCombination = (superficie: number, acceso: string) =>
    setFeatures((f) => ({ ...f, superficie_m2: superficie, acceso }));

  const startDraw = () => {
    setSelection(null);
    setPolygon([]);
    setFeatures({});
    setResult(null);
    setRequested(false);
    setSimError(null);
    setClosed(false);
    setDrawing(true);
    setDiff(false);
  };
  const addPoint = (lon: number, lat: number) =>
    setPolygon((pts) => {
      const last = pts.at(-1);
      if (last && Math.abs(last[0] - lon) < 2e-5 && Math.abs(last[1] - lat) < 2e-5) return pts;
      return [...pts, [lon, lat]];
    });
  const closeDraw = () => {
    if (polygon.length < 3) return;
    setDrawing(false);
    setClosed(true);
  };
  const cancelDraw = () => {
    setDrawing(false);
    setPolygon([]);
    setClosed(false);
  };
  const chooseTipo = (next: string) => {
    setTipo(next);
    setFeatures((f) => ({ acceso: f.acceso }));
  };
  const simulate = () => {
    setRequested(true);
    setDiff(true);
  };
  const switchMode = (next: "cortijo" | "nuevo") => {
    setMode(next);
    setSelection(null);
    if (next === "nuevo") setDiff(Boolean(result));
    else {
      setDrawing(false);
      setDiff(Boolean(scenario?.archivo) && diff);
    }
  };

  const selectScenario = (id: string) => {
    setScenarioId(id);
    const next = index?.escenarios.find((s) => s.id === id);
    if (!next?.archivo) setDiff(false);
  };

  const switchArea = (id: string) => {
    const area = areas.find((a) => a.id === id);
    if (!area) return;
    setSelection(null);
    setDrawing(false);
    setDiff(false);
    setAreaId(id);
    loadTwin(area.path)
      .then(setData)
      .catch((err: Error) => setError(err.message));
  };

  useEffect(() => {
    loadCatalog().then(setCatalog);
    loadAreas().then(setAreas);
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
        if (drawing) {
          setDrawing(false);
          setPolygon([]);
        }
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawing]);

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
    <main className={hasResults ? "app has-results" : "app"}>
      <MapCanvas
        key={areaId}
        data={data}
        layers={layers}
        selection={selection}
        onSelect={setSelection}
        mode={diff ? "diff" : "speed"}
        marks={marks}
        version={version}
        focus={focus}
        drawing={drawing}
        onDrawPoint={addPoint}
        onDrawClose={closeDraw}
      />
      <div className="overlay overlay-left">
        <header className="brand panel">
          <h1>Gemelo digital del tránsito</h1>
          {areas.length > 1 ? (
            <AreaPicker areas={areas} selected={areaId} onSelect={switchArea} />
          ) : (
            <p>{data.meta.area}</p>
          )}
          {!isHome && data.meta.boundary_label && <p className="area-note">Línea punteada: {data.meta.boundary_label}</p>}
        </header>
        {isHome && (
        <div className="mode-tabs panel" role="tablist" aria-label="Qué analizar">
          <button type="button" role="tab" aria-selected={mode === "cortijo"} onClick={() => switchMode("cortijo")}>
            El Cortijo
          </button>
          <button type="button" role="tab" aria-selected={mode === "nuevo"} onClick={() => switchMode("nuevo")}>
            Proyecto nuevo
          </button>
        </div>
        )}
        {isHome && mode === "cortijo" && index && (
          <ScenarioPanel index={index} selectedId={scenarioId} onSelect={selectScenario} diff={diff} onDiff={setDiff} />
        )}
        {isHome && mode === "nuevo" && (
          <ProjectPanel
            catalog={catalog}
            points={polygon.length}
            areaM2={areaM2}
            drawing={drawing}
            closed={closed}
            onStartDraw={startDraw}
            onCloseDraw={closeDraw}
            onCancelDraw={cancelDraw}
            tipo={tipo}
            onTipo={chooseTipo}
            features={features}
            onFeatures={setFeatures}
            onSimulate={simulate}
            result={result}
            loading={loading}
            error={simError}
            diff={diff}
            onDiff={setDiff}
          />
        )}
        <LayersPanel layers={layers} onChange={setLayers} zoomHint transitSource={data.meta.sources.transit} />
      </div>
      <div className="overlay overlay-right">
        {isHome && mode === "cortijo" && index && scenario?.archivo && (
          <ResultsPanel
            heading={scenario.nombre}
            periodos={index.periodos}
            criterios={index.criterios}
            metricas={scenario.metricas}
            supuestos={index.supuestos}
          >
            <Measures scenario={scenario} />
          </ResultsPanel>
        )}
        {isHome && mode === "nuevo" && result && (
          <ResultsPanel
            heading={`${result.nombre}, ${integer.format(result.caracteristicas.superficie_m2)} m²`}
            periodos={result.periodos}
            criterios={result.criterios}
            metricas={result.metricas}
            supuestos={result.supuestos}
            loading={loading}
          >
            <details className="results-section" open>
              <summary>Cuánto proyecto cabe</summary>
              {sweep ? (
                <SweepChart sweep={sweep} current={result.caracteristicas.superficie_m2} onPick={pickCombination} />
              ) : (
                <>
                  <p className="scenario-hint">
                    Prueba seis tamaños con las tres calles de acceso más cercanas y mira con cuál cabe más proyecto.
                  </p>
                  <button type="button" className="secondary" disabled={sweeping} onClick={runSweep}>
                    {sweeping ? "Probando combinaciones…" : "Probar tamaños y accesos"}
                  </button>
                </>
              )}
            </details>
            <Requirements result={result} />
          </ResultsPanel>
        )}
        <Inspector
          data={data}
          selection={selection}
          onClose={() => setSelection(null)}
          compact={hasResults}
          compareLabel={mode === "cortijo" ? "Sin mall" : "Sin proyecto"}
        />
      </div>
      <div className="overlay overlay-bottom">
        <Legend diff={diff} diffLabel={mode === "cortijo" ? "el mall" : "el proyecto"} />
        <Timeline profile={data.meta.profile.ratio} meanSpeed={data.meta.profile.speed} binS={data.meta.bin_s} />
      </div>
    </main>
  );
}
