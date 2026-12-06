# Lectura asistida de informes

Dos scripts completan los informes que `informes.py` deja en `parcial` o `sin_datos`. No modifican los CSV de `data/imiv/`: escriben en `data/imiv/asistido/`. `apps/front/scripts/build_imiv.py` usa lo verificado para llenar los vacíos de la capa de informes; las reglas están en «Lectura asistida» de [README.md](README.md).

```bash
uv run python3 apps/imiv/ocr.py                            # paso 1: OCR local, todas las zonas con documentos
uv run python3 apps/imiv/ocr.py conchali                   # una sola zona
uv run python3 apps/imiv/informes_asistido.py              # paso 2: modelo, con verificación
uv run python3 apps/imiv/informes_asistido.py conchali
```

Requisitos: `pdftotext` y `pdftoppm` de poppler, `tesseract` con el idioma `spa` (`brew install tesseract tesseract-lang`) y `ocrmypdf`. `ocr.py` corre `uvx --python 3.12 ocrmypdf` (`brew install uv`); la variable `OCRMYPDF` cambia ese comando. Si el comando no corre, `ocr.py` imprime cómo instalarlo y no reescribe los `ocr_<tabla>_<zona>.csv` de la zona con PDF sin OCR.

El paso 2 usa `INKLING_BASE_URL` e `INKLING_MODEL`, como `apps/agent`, y la clave de `INKLING_API_KEY` o, si no está en el entorno, de la línea `export INKLING_API_KEY=...` de `~/.config/inkling/env`. Sin clave usa solo el caché: si a algún informe le falta una respuesta, imprime cuáles y deja intactos los CSV de esa zona.

Los dos pasos procesan las zonas pedidas, o todas las de `ZONES`, y omiten la que no tiene `data/imiv/docs/<zona>/` o `informes_<zona>.csv`, como `informes.py`.

## Flujo de datos

| Paso | Script | Entrada | Salida | Se versiona |
|---|---|---|---|---|
| OCR | `ocr.py` | `informes_<zona>.csv` para elegir los informes incompletos; sus PDF escaneados (fichas, resoluciones, oficios, informes) | PDF con capa de texto en `data/raw/imiv_ocr/<zona>/<informe>/`; `asistido/ocr_<tabla>_<zona>.csv` | Solo `asistido/` |
| Modelo | `informes_asistido.py` | `informes_<zona>.csv`, `catalogo.csv`, los PDF de `docs/` y los del paso 1 | `asistido/modelo_<tabla>_<zona>.csv`, `verificacion_<zona>.csv`, `cambios_<zona>.csv`; respuestas en `data/raw/imiv_llm_cache/` | Solo `asistido/` |

- `ocr_<tabla>_<zona>.csv` trae lo que lee `informes.py` en el texto de Tesseract, para las carpetas con al menos un PDF con OCR. Tiene el esquema de cinco tablas de `informes.py` más la columna `metodo`. Nadie confirma esos valores: el paso 2 no los usa.
- `modelo_informes_<zona>.csv` trae la fila completa de cada informe con datos nuevos; las otras cuatro tablas, solo las filas nuevas.
- `verificacion_<zona>.csv` trae cada valor que propuso el modelo, con `ok` o `falla` y el motivo.
- `cambios_<zona>.csv` trae, por informe incompleto, el estado original, el estado con OCR, el estado final, los métodos y grupos de datos nuevos y la distancia al nudo de El Cortijo.
- El paso 2 imprime los cambios de estado por método, las verificaciones por resultado y cuántos informes con datos nuevos quedan a 1,5 y 3 km de El Cortijo.

## Verificación

El paso 2 completa solo los datos que faltan y nunca reemplaza un valor que `informes.py` ya leyó. Cada valor del modelo pasa estas reglas o queda fuera:

- Números: cada número es uno de los impresos en la página citada, con separadores de miles o decimales.
- Superficie: la página citada habla de superficie edificada; la suma de los usos no supera en más de 1 % la superficie total.
- Flujo inducido: el período está en la página y tiene columna; si el cuadro trae entrada, salida y total, el total es la suma (± 1 veh/h); si no trae total, la columna es la suma de entrada y salida. Las filas de total del proyecto van antes que las filas por uso.
- Impacto: la fila tiene año de corte, porcentaje y los dos costos; costo con proyecto menos costo base da la diferencia impresa (± una unidad de su última cifra) y la diferencia sobre la base da el porcentaje (± 0,1 puntos). Una fila con solo el porcentaje no se puede comprobar y queda fuera. `cumple` sale del umbral de 5 % del DS 30.
- Saturación: el código del arco aparece entero en la página citada.
- Calibración: el GEH recalculado coincide con el impreso (± 0,1).
- Resolución: el dictamen coincide con el que da el encabezado de la página con la regla de `informes.py`; el número y la fecha aparecen enteros en la página. Las razones se guardan solo si el dictamen es `rechazado`, y su principio, su mitad y su final deben aparecer en el documento.
- Segunda lectura: lo que viene de texto de OCR pasa además por el modelo de imagen, que lee las mismas páginas y debe dar los mismos números y el mismo dictamen. Los cuadros de flujo inducido e impacto pegados como imagen en un PDF con texto los lee el modelo de imagen, y Tesseract debe leer los mismos números en esa imagen.

## Columna `metodo`

| Valor | Origen |
|---|---|
| `ocr` | `informes.py` sobre el texto de Tesseract, sin segunda lectura (solo en `ocr_*.csv`) |
| `modelo_texto` | Modelo sobre la capa de texto del PDF |
| `ocr+modelo` | Modelo sobre el texto de Tesseract, confirmado por el modelo de imagen |
| `modelo_imagen` | Modelo sobre la imagen de la página, confirmado por Tesseract |

En `modelo_informes_<zona>.csv`, `metodo` lista separados por coma los métodos de los datos nuevos.

El paso 2 guarda cada respuesta del modelo en `data/raw/imiv_llm_cache/`, con una llave que junta la versión del prompt, el modelo, el prompt y las páginas enviadas. Con los mismos PDF, volver a correrlo no llama a la API y escribe los mismos CSV. Un cambio en el prompt, en su versión o en el modelo invalida esas respuestas.

La calibración asistida (`modelo_modelo_vs_observado_<zona>.csv`) se escribe como evidencia, pero el front no la usa: la mayoría de sus filas no pasa la comparación del GEH.
