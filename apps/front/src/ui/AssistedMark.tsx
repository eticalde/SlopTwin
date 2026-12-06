import { useId, type KeyboardEvent } from "react";

const EXPLANATION = "Leído con un modelo de lenguaje y verificado contra el texto del informe.";

interface Props {
  /** Texto del botón; el corto sirve en filas angostas. */
  label?: string;
  /** Abre la explicación hacia la izquierda, para marcas pegadas al borde derecho. */
  alignEnd?: boolean;
}

/** Marca de un valor de lectura asistida; al pasar el puntero o enfocarla explica de dónde viene. */
export function AssistedMark({ label = "Leído por el asistente, revisar", alignEnd = false }: Props) {
  const tipId = useId();
  const dismiss = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    e.currentTarget.blur();
  };
  return (
    <span className={alignEnd ? "assisted end" : "assisted"}>
      <button type="button" className="assisted-mark" aria-describedby={tipId} onKeyDown={dismiss}>
        {label}
      </button>
      <span id={tipId} role="tooltip" className="assisted-tip">
        {EXPLANATION}
      </span>
    </span>
  );
}
