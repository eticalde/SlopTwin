import { useCallback, useState } from "react";
import { accessProblem, type AccessMarks, type AccessSide, NO_ACCESS } from "./access";
import type { TwinData } from "./data";
import { latToV, lonToU } from "./geo";

/**
 * Entrada y salida de autos del proyecto, marcadas en el mapa sobre el terreno.
 *
 * Args:
 *   data: el gemelo donde se marcan; null mientras carga.
 *   plot: vértices del terreno, `[lon, lat]`.
 *   initial: accesos con los que parte, como los pedidos en la URL.
 */
export function useAccess(data: TwinData | null, plot: [number, number][], initial: AccessMarks = NO_ACCESS) {
  const [marks, setMarks] = useState<AccessMarks>(initial);
  const [tool, setTool] = useState<AccessSide | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const choose = useCallback((next: AccessSide | null) => {
    setTool(next);
    setHint(null);
  }, []);

  const reset = useCallback(() => {
    setMarks(NO_ACCESS);
    choose(null);
  }, [choose]);

  /** Deja marcados estos accesos, como los de un proyecto ya armado. */
  const place = useCallback(
    (next: AccessMarks) => {
      setMarks(next);
      choose(null);
    },
    [choose],
  );

  const remove = useCallback((side: AccessSide) => {
    setMarks((m) => {
      const next = { ...m };
      delete next[side];
      return next.entrada || next.salida ? next : NO_ACCESS;
    });
  }, []);

  /** Marca el acceso de la herramienta activa en ese punto; devuelve si quedó marcado. */
  const pick = (lon: number, lat: number): boolean => {
    if (!data || !tool) return false;
    const mark = { u: lonToU(lon), v: latToV(lat) };
    const corners = plot.map(([x, y]) => ({ u: lonToU(x), v: latToV(y) }));
    const problem = accessProblem(data, corners, mark);
    if (problem) {
      setHint(problem);
      return false;
    }
    setMarks((m) => ({ ...m, [tool]: mark }));
    choose(null);
    return true;
  };

  return { marks, tool, hint, choose, reset, place, remove, pick };
}
