import { useCallback, useEffect, useMemo, useState } from "react";
import type { TwinData } from "./data";
import { latToV, lonToU } from "./geo";
import { forgetStreets } from "./map/render";
import { resetSim } from "./sim/micro";
import {
  applyWorks,
  firstCrossing,
  MIN_STREET_M,
  NO_WORKS,
  pathMeters,
  signalSpot,
  type Snap,
  snapToStreet,
  type WorkMarks,
  type Works,
  type WorkTool,
} from "./works";

/**
 * Obras del proyecto: los semáforos y calles que se marcan en el mapa y entran a la red simulada.
 *
 * Args:
 *   data: el gemelo sobre el que se aplican; null mientras carga.
 *   enabled: si en esta área se pueden agregar obras.
 *   onChange: se llama cuando la red cambió y hay que redibujar.
 *   shown: si la red del mapa lleva las obras; en el escenario de hoy, sin proyecto, no van.
 */
export function useWorks(data: TwinData | null, enabled: boolean, onChange: () => void, shown = true) {
  const [works, setWorks] = useState<Works>(NO_WORKS);
  const [tool, setTool] = useState<WorkTool | null>(null);
  const [draft, setDraft] = useState<Snap[]>([]);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!data || !applyWorks(data, enabled && shown ? works : NO_WORKS)) return;
    resetSim(data);
    forgetStreets(data);
    onChange();
  }, [data, enabled, shown, works, onChange]);

  const choose = useCallback((next: WorkTool | null) => {
    setTool(next);
    setDraft([]);
    setHint(null);
  }, []);

  const reset = useCallback(() => {
    setWorks(NO_WORKS);
    choose(null);
  }, [choose]);

  const remove = useCallback((id: string) => {
    setWorks((w) => {
      const next = { signals: w.signals.filter((s) => s.id !== id), streets: w.streets.filter((s) => s.id !== id) };
      return next.signals.length || next.streets.length ? next : NO_WORKS;
    });
  }, []);

  const pick = (lon: number, lat: number) => {
    if (!data || !tool) return;
    const u = lonToU(lon);
    const v = latToV(lat);
    if (tool === "signal") {
      const spot = signalSpot(data, u, v);
      if (!spot) return setHint("Ahí no hay calle. Haz clic sobre un cruce o sobre una calle.");
      if (spot.taken) return setHint("Ese cruce ya tiene semáforo. Elige otro.");
      setWorks((w) => ({ ...w, signals: [...w.signals, { id: `obra-semaforo-${Date.now()}`, u: spot.u, v: spot.v, label: spot.label }] }));
      return choose(null);
    }
    const snap = snapToStreet(data, u, v);
    if (!draft.length) {
      if (!snap) return setHint("La calle nueva parte desde una calle que ya existe. Haz clic sobre una.");
      setHint(null);
      return setDraft([snap]);
    }
    if (!snap) return setDraft((d) => [...d, { u, v, name: "", meters: 0 }]);
    // Si el trazo cruza otra calle antes de llegar, la calle nueva empalma en esa.
    const cross = firstCrossing(data, [...draft, snap]);
    const end = cross ? (snapToStreet(data, cross.u, cross.v, 3) ?? cross) : snap;
    const points = [...draft.slice(0, cross ? cross.edge + 1 : draft.length), end].map((p) => ({ u: p.u, v: p.v }));
    const meters = pathMeters(points, data.mpu);
    if (meters < MIN_STREET_M) return setHint("Queda muy corta. Termínala en otra calle.");
    const label = `Calle nueva de ${Math.round(meters / 5) * 5} m entre ${draft[0].name} y ${end.name}`;
    setWorks((w) => ({ ...w, streets: [...w.streets, { id: `obra-calle-${Date.now()}`, points, label, meters }] }));
    choose(null);
  };

  const marks = useMemo<WorkMarks>(
    () => ({ semaforos: enabled && shown ? works.signals : [], trazo: draft }),
    [enabled, shown, works, draft],
  );

  return { works: enabled ? works : NO_WORKS, tool, draft, hint, marks, choose, reset, remove, pick };
}
