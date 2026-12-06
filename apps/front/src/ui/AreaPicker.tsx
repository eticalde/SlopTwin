import { useEffect, useId, useRef, useState } from "react";
import type { AreaInfo } from "../data";

interface Props {
  areas: AreaInfo[];
  selected: string;
  pending: string | null;
  onSelect: (id: string) => void;
  /** Zona donde se pueden simular proyectos; las demás quedan solo para explorar. */
  projectArea: string;
  /** Línea punteada del mapa; aparece al pie de la lista cuando no es la zona principal. */
  boundaryLabel?: string;
}

/**
 * Selector de zona con su carga pendiente; cada opción dice si admite proyectos.
 *
 * Args:
 *   areas: zonas disponibles.
 *   selected: zona del mapa.
 *   pending: zona que se está cargando, o null.
 *   onSelect: pide cambiar de zona.
 *   projectArea: zona donde se pueden simular proyectos.
 *   boundaryLabel: línea punteada del mapa, o nada si no hay.
 *
 * Returns:
 *   El botón y su lista, o nada si hay una sola zona.
 */
export function AreaPicker({ areas, selected, pending, onSelect, projectArea, boundaryLabel }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const current = areas.find((a) => a.id === selected);
  const loading = pending === null ? undefined : areas.find((a) => a.id === pending);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    list.current?.focus();
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  if (areas.length < 2) return null;

  const show = () => {
    setActive(Math.max(0, areas.findIndex((a) => a.id === selected)));
    setOpen(true);
  };
  const choose = (index: number) => {
    setOpen(false);
    button.current?.focus();
    if (areas[index].id !== (pending ?? selected)) onSelect(areas[index].id);
  };
  const onKey = (event: React.KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive((i) => Math.min(areas.length - 1, i + 1)),
      ArrowUp: () => setActive((i) => Math.max(0, i - 1)),
      Home: () => setActive(0),
      End: () => setActive(areas.length - 1),
      Enter: () => choose(active),
      " ": () => choose(active),
      Escape: () => {
        setOpen(false);
        button.current?.focus();
      },
      Tab: () => setOpen(false),
    };
    const action = keys[event.key];
    if (!action) return;
    if (event.key !== "Tab") event.preventDefault();
    action();
  };

  return (
    <div className="area-picker" ref={root}>
      <button
        ref={button}
        type="button"
        className="area-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-busy={pending !== null}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show();
          }
        }}
      >
        <span className="visually-hidden">Zona: </span>
        <span className="area-name">{loading?.name ?? current?.name}</span>
        <span className="area-place">{pending === null ? current?.place : "Cargando…"}</span>
        <span className="area-chevron" aria-hidden="true" />
      </button>
      {open && (
        <ul
          ref={list}
          id={`${id}-list`}
          className="area-list panel"
          role="listbox"
          tabIndex={-1}
          aria-label="Zona del mapa"
          aria-activedescendant={`${id}-${active}`}
          onKeyDown={onKey}
        >
          {areas.map((area, i) => (
            <li
              key={area.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={area.id === selected}
              className={i === active ? "active" : undefined}
              onPointerEnter={() => setActive(i)}
              onClick={() => choose(i)}
            >
              <span className="area-name">{area.name}</span>
              <span className="area-place">{area.place}</span>
              <span className={area.id === projectArea ? "area-tag projects" : "area-tag"}>
                {area.id === projectArea ? "Proyectos" : "Solo exploración"}
              </span>
            </li>
          ))}
          {boundaryLabel ? (
            <li className="area-list-footer" role="presentation">
              Línea punteada: {boundaryLabel}
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}
