import type { MapStep } from "./sheetMap";

export const PAGES = ["transito", "barrio", "normas", "tramite", "aprobados", "ajustar", "calculo", "beneficio", "seleccion"] as const;

/** Página de la evaluación que se abre sobre el resumen; «seleccion» es lo que se eligió en el mapa. */
export type PageId = (typeof PAGES)[number];

/** Título de cada página y de la flecha que vuelve a ella. */
export const PAGE_TO_TITLE: Record<PageId, string> = {
  transito: "Tránsito",
  barrio: "Barrio",
  normas: "Normas y permisos",
  tramite: "Trámite IMIV",
  aprobados: "Proyectos aprobados cerca",
  ajustar: "Ajustar proyecto",
  calculo: "Cómo se calculó",
  beneficio: "Beneficio público",
  seleccion: "En el mapa",
};

export const ROOT_TITLE = "Resumen";

/** Estado del mapa con que se lee cada página. */
export const PAGE_TO_MAP_STEP: Record<PageId, MapStep> = {
  transito: "transito",
  barrio: "movilidad",
  normas: "normas",
  tramite: "tramite",
  aprobados: "base",
  ajustar: "proyecto",
  calculo: "calculo",
  beneficio: "proyecto",
  seleccion: "keep",
};

export const ROOT_MAP_STEP: MapStep = "veredicto";

// Pestañas de la versión anterior que todavía llegan por la URL.
const TAB_TO_PAGE: Record<string, PageId> = { imiv: "tramite", movilidad: "barrio", ajustar: "ajustar" };

// Páginas de segundo nivel: se abren desde otra, que queda debajo en la pila.
const PAGE_TO_PARENT: Partial<Record<PageId, PageId>> = { aprobados: "tramite" };

/**
 * Pila de páginas que pide la URL: `page=<página>` o, de antes, `tab=imiv|movilidad|ajustar`.
 *
 * Args:
 *   page: valor del parámetro `page`.
 *   tab: valor del parámetro `tab`.
 *
 * Returns:
 *   Las páginas abiertas sobre el resumen, de abajo hacia arriba; vacía para el resumen.
 */
export function stackFromUrl(page: string | null, tab: string | null): PageId[] {
  const asPage = PAGES.find((p) => p === page && p !== "seleccion") ?? (tab ? TAB_TO_PAGE[tab] : undefined);
  if (!asPage) return [];
  const parent = PAGE_TO_PARENT[asPage];
  return parent ? [parent, asPage] : [asPage];
}

/**
 * Estado del mapa de lo que está arriba de la pila.
 *
 * Args:
 *   stack: páginas abiertas sobre el resumen.
 *
 * Returns:
 *   El estado del mapa de la página de arriba, o el del resumen.
 */
export function stackMapStep(stack: PageId[]): MapStep {
  const top = stack.at(-1);
  return top ? PAGE_TO_MAP_STEP[top] : ROOT_MAP_STEP;
}
