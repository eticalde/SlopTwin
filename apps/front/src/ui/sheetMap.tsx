import { createContext, useContext } from "react";

/**
 * Estado del mapa que lleva cada sección de la hoja. «keep» marca las secciones que dejan el mapa como está.
 */
export type MapStep = "terreno" | "proyecto" | "base" | "veredicto" | "transito" | "movilidad" | "normas" | "tramite" | "calculo" | "keep";

/** Atributo con que una sección de la hoja declara su estado del mapa. */
export const MAP_STEP_ATTR = "data-map-step";

/**
 * Atributo que marca un elemento de la hoja como sección con estado del mapa.
 *
 * Args:
 *   step: estado del mapa de la sección.
 *
 * Returns:
 *   Las props que se esparcen en el elemento.
 */
export function mapStep(step: MapStep): Record<typeof MAP_STEP_ATTR, MapStep> {
  return { [MAP_STEP_ATTR]: step };
}

/** Lo que la hoja pide al mapa. */
export interface SheetMapLink {
  /** Pedido explícito: el mapa pasa al estado y vuelve a seguir la hoja. */
  show: (step: MapStep) => void;
  /** La hoja llegó a una sección con un clic en su índice: el mapa la sigue si no se soltó. */
  reach: (step: MapStep) => void;
}

const NO_LINK: SheetMapLink = { show: () => {}, reach: () => {} };

export const SheetMapContext = createContext<SheetMapLink>(NO_LINK);

/**
 * Acciones que llevan el mapa a una sección de la hoja.
 *
 * Returns:
 *   El enlace entre la hoja y el mapa que da la app.
 */
export function useSheetMap(): SheetMapLink {
  return useContext(SheetMapContext);
}

/**
 * Botón «Ver en el mapa» de una sección: pasa el mapa a su estado y lo vuelve a unir a la hoja.
 *
 * Args:
 *   step: estado del mapa de la sección.
 *   label: nombre de la sección, para lectores de pantalla.
 *
 * Returns:
 *   El botón.
 */
export function MapStepButton({ step, label }: { step: MapStep; label: string }) {
  const { show } = useSheetMap();
  return (
    <button type="button" className="map-step-show" onClick={() => show(step)}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 14.5s4.5-4.2 4.5-7.8a4.5 4.5 0 0 0-9 0c0 3.6 4.5 7.8 4.5 7.8z" />
        <circle cx="8" cy="6.6" r="1.6" />
      </svg>
      Ver en el mapa<span className="visually-hidden">: {label}</span>
    </button>
  );
}
