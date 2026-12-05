import { useEffect, useState } from "react";
import { loadTwin, type TwinData } from "./data";
import { MapCanvas, type Selection } from "./map/MapCanvas";
import type { LayerVisibility } from "./map/render";
import { clock } from "./sim/clock";
import { Inspector } from "./ui/Inspector";
import { LayersPanel } from "./ui/LayersPanel";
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

  useEffect(() => {
    loadTwin()
      .then((twin) => {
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
        <p>Cargando la red de Las Condes y Providencia…</p>
      </main>
    );
  }

  return (
    <main className="app">
      <MapCanvas data={data} layers={layers} selection={selection} onSelect={setSelection} />
      <div className="overlay overlay-left">
        <header className="brand panel">
          <h1>SlopTwin</h1>
          <p>Gemelo digital del tránsito en Las Condes y Providencia</p>
        </header>
        <LayersPanel layers={layers} onChange={setLayers} zoomHint />
      </div>
      <div className="overlay overlay-right">
        <Inspector data={data} selection={selection} onClose={() => setSelection(null)} />
      </div>
      <div className="overlay overlay-bottom">
        <Legend />
        <Timeline profile={data.meta.profile.ratio} meanSpeed={data.meta.profile.speed} binS={data.meta.bin_s} />
      </div>
    </main>
  );
}
