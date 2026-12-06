import { useEffect, useState } from "react";

/**
 * Sigue si la pantalla cumple una media query.
 *
 * Args:
 *   query: la media query, por ejemplo "(max-width: 900px)".
 *
 * Returns:
 *   true mientras la pantalla la cumpla.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return matches;
}
