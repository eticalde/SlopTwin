import { type RefObject, useEffect, useRef, useState } from "react";
import { MAP_STEP_ATTR, type MapStep } from "./sheetMap";

// Altura de la línea de lectura, como fracción del alto visible de la hoja.
const READING_LINE = 0.3;
// Tras saltar a una sección, el desplazamiento suave no cambia la sección leída.
const JUMP_HOLD_MS = 900;
// Margen para considerar que la hoja llegó al final.
const END_SLACK_PX = 2;

interface Reading {
  step: MapStep | null;
  /** La sección cambió porque se desplazó la hoja, no porque cambió su contenido o hubo un salto. */
  scrolled: boolean;
}

/**
 * Sección de la hoja que se está leyendo: la última cuya parte de arriba pasó la línea al 30 % del alto
 * visible o, con la hoja al final, la última.
 *
 * Args:
 *   scroller: el elemento que desplaza el contenido de la hoja.
 *   contentKey: cambia cuando cambian las secciones; entonces se vuelve a medir sin contar como desplazamiento.
 *   enabled: si la hoja tiene secciones que seguir.
 *
 * Returns:
 *   La sección leída, si llegó desplazando, y `hold`, que la fija al saltar a una e ignora el desplazamiento del salto.
 */
export function useReadingStep(scroller: RefObject<HTMLElement | null>, contentKey: string, enabled: boolean) {
  const [reading, setReading] = useState<Reading>({ step: null, scrolled: false });
  const holdUntil = useRef(0);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !enabled) {
      setReading({ step: null, scrolled: false });
      return;
    }
    const measure = (): MapStep | null => {
      const sections = Array.from(el.querySelectorAll<HTMLElement>(`[${MAP_STEP_ATTR}]`));
      if (!sections.length) return null;
      const line = el.getBoundingClientRect().top + el.clientHeight * READING_LINE;
      const atEnd = el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - END_SLACK_PX;
      let current = sections[0];
      for (const section of sections) if (section.getBoundingClientRect().top <= line) current = section;
      if (atEnd) current = sections[sections.length - 1];
      return current.getAttribute(MAP_STEP_ATTR) as MapStep;
    };
    setReading({ step: measure(), scrolled: false });
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (performance.now() < holdUntil.current) return;
        const step = measure();
        setReading((prev) => (prev.step === step && prev.scrolled ? prev : { step, scrolled: true }));
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [scroller, contentKey, enabled]);

  const hold = (step: MapStep) => {
    holdUntil.current = performance.now() + JUMP_HOLD_MS;
    setReading({ step, scrolled: false });
  };
  return { reading: reading.step, scrolled: reading.scrolled, hold };
}
