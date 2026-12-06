# Lectura asistida de informes

Dos scripts completan los informes que `informes.py` deja en `parcial` o `sin_datos`. No modifican los CSV de `data/imiv/`: escriben en `data/imiv/asistido/`. `apps/front/scripts/build_imiv.py` usa lo verificado para llenar los vacíos de la capa de informes; las reglas están en «Lectura asistida» de [README.md](README.md).

```bash
uv run python3 apps/imiv/ocr.py                            # paso 1: OCR local, todas las zonas con documentos
uv run python3 apps/imiv/ocr.py conchali                   # una sola zona
uv run python3 apps/imiv/informes_asistido.py              # paso 2: modelo, con verificación
uv run python3 apps/imiv/informes_asistido.py conchali
```

Requisitos: `pdftotext`, `pdftoppm` y `pdfseparate` de poppler, `tesseract` con el idioma `spa` (`brew install tesseract tesseract-lang`) y `ocrmypdf`. `ocr.py` corre `uvx --python 3.12 ocrmypdf` (`brew install uv`); la variable `OCRMYPDF` cambia ese comando. Si el comando no corre, `ocr.py` imprime cómo instalarlo y no reescribe los `ocr_<tabla>_<zona>.csv` de la zona con PDF sin OCR.

Sin clave, el paso 2 usa solo el caché: si a algún informe le falta una respuesta, imprime cuáles y deja intactos los CSV de esa zona.

## Configuración

Sin variables, el paso 2 llama a Inkling por la API Responses, lee las páginas escaneadas con Tesseract y confirma lo leído en ellas con el modelo de imagen.

| Variable | Valores | Por defecto | Qué cambia |
|---|---|---|---|
| `IMIV_PROVEEDOR` | `inkling`, `mistral` u otro nombre | `inkling` | Dirección, modelo y ruta por defecto. La clave sale de `<PROVEEDOR>_API_KEY` o, si no está en el entorno, de la línea `export <PROVEEDOR>_API_KEY=...` de `~/.config/<proveedor>/env` |
| `IMIV_API` | `responses`, `chat` | `responses` en Inkling, `chat` en Mistral | `POST <base>/responses` (OpenAI Responses) o `POST <base>/chat/completions` |
| `IMIV_BASE_URL` | URL | `INKLING_BASE_URL` o `https://inkling.velum.sh/v1`; `https://api.mistral.ai/v1` | Dirección del proveedor; obligatoria para un proveedor que no es Inkling ni Mistral |
| `IMIV_MODEL` | nombre del modelo | `INKLING_MODEL` o `inkling-2-mini`; `mistral-small-latest` | Modelo que lee las páginas y, con `IMIV_OCR=vision`, el que las transcribe |
| `IMIV_OCR` | `tesseract`, `vision`, `mistral` | `tesseract` | Quién lee las páginas escaneadas elegidas (ver «Motores de OCR») |
| `IMIV_SEGUNDA_LECTURA` | `imagen`, `tesseract`, `vision`, `mistral` | `imagen` con Tesseract; `tesseract` con otro motor | Quién confirma lo leído en texto de OCR (ver «Verificación») |
| `IMIV_OCR_MAX_PAGINAS` | entero | 8 | Páginas por informe que se mandan a `vision` o `mistral` |
| `IMIV_OCR_MISTRAL_MODEL` | nombre del modelo | `mistral-ocr-latest` | Modelo de `POST https://api.mistral.ai/v1/ocr` |
| `IMIV_SALIDA` | carpeta | `data/imiv/asistido/` | Dónde se escriben los CSV de los dos pasos, para probar otra configuración sin tocar los versionados |

Las dos rutas piden temperatura 0. Responses manda la imagen como `input_image` y chat como `image_url` con una URL `data:`. El OCR de Mistral usa la clave de `MISTRAL_API_KEY` o de `~/.config/mistral/env`.

## Motores de OCR

`ocr.py` siempre corre Tesseract sobre los PDF escaneados. Con `IMIV_OCR=vision` o `IMIV_OCR=mistral`, el paso 2 vuelve a leer algunas páginas con ese motor y usa su texto en lugar del de Tesseract:

- `vision`: renderiza la página a PNG con `pdftoppm` y le pide al modelo de `IMIV_MODEL` que la transcriba en markdown, sin interpretar.
- `mistral`: separa la página en un PDF de una hoja con `pdfseparate` y la manda a `POST https://api.mistral.ai/v1/ocr` como URL `data:`, sin otras opciones; guarda el markdown que devuelve.

Los dos motores cobran por página, así que solo leen páginas elegidas con el texto de Tesseract:

1. Para cada grupo de datos que la lectura determinista dejó vacío, se puntúan las páginas escaneadas con las mismas señales que eligen las páginas que se mandan al modelo: «edificada» y «superficie» para la ficha, «inducido» con filas de período para el flujo, los títulos de impacto y sus porcentajes, «grado de saturación» con filas de arcos, «GEH» con filas numéricas y las primeras páginas de la resolución.
2. Si Tesseract no leyó la palabra «edificada» en ninguna página escaneada, se elige la primera página de cada ficha escaneada.
3. Se toman por rondas la mejor página de cada grupo, después la segunda, hasta dos por grupo. Si el título del cuadro está en la mitad inferior de la página, se agrega la siguiente, porque el cuadro puede seguir ahí.
4. Se corta en `IMIV_OCR_MAX_PAGINAS` páginas por informe.

Cada página leída se guarda en `data/raw/imiv_ocr_paginas/<motor>/<modelo>/<hash del PDF>/<página>.json` con su uso. Volver a correr no paga de nuevo, y una página que se agrega después se pide sola. Por cada informe el paso 2 imprime las páginas enviadas sobre las escaneadas, cuántas vinieron del caché y lo que cobró la API (páginas en Mistral, tokens en `vision`), y al final de la zona el total.

El markdown se pasa a la forma del texto de `pdftotext -layout` antes de leerlo: las celdas de tabla quedan separadas por tres espacios y se quitan los separadores de tabla, el énfasis, los títulos con `#`, los `<br>` y las imágenes. Así `informes.py` y el paso 2 leen el texto de cualquier motor.

Los dos pasos procesan las zonas pedidas, o todas las de `ZONES`, y omiten la que no tiene `data/imiv/docs/<zona>/` o `informes_<zona>.csv`, como `informes.py`.

## Capa de texto corrupta

Algunas resoluciones firmadas de la Seremi de Transportes tienen capa de texto, pero una de sus fuentes trae un mapa de caracteres errado: `pdftotext` da «hecIa» por «fecha», «Miraíores» por «Miraflores», «O-cio» por «Oficio» y «f unidades» por «4 unidades». Tienen texto suficiente para no contar como escaneos, y los valores citados en ellas no pasan la verificación contra ese texto.

`ocr.py` puntúa cada página de los PDF relevantes con texto de los informes incompletos, más los que el encabezado marca como resolución, con cuatro señales. Cada señal suma su valor dividido por una referencia, con tope de 1 punto:

| Señal | Qué mide | Referencia |
|---|---|---|
| Tokens raros | Parte de las palabras distintas con una mayúscula entre minúsculas («hecIa», «realiQar») o con letras y dígitos juntos fuera de ordinales, unidades y códigos cortos («202f», «m2» no cuenta) | 5 % |
| Fallas de diccionario | Entre las palabras de cinco o más letras que son o casi son una de las palabras frecuentes de estos documentos, listadas en `ocr.py`, la parte que difiere en una letra, sin contar un cambio entre vocales («secretarga», «inhorme»). Vale cero con menos de 8 palabras | 10 % |
| Ligaduras cortadas | La ligadura «fi» leída como guion («O-cio», «certi-cado», «de-nido»), cada 100 palabras | 1 |
| Cantidades con letra | Una consonante o barra antes de «unidades», «metros», «estacionamientos» y otras palabras que piden una cantidad («f unidades»), salvo tras un número («5 m metros») | 1 |

Una página con menos de 40 palabras vale cero. Si alguna página de un PDF suma 1,5 puntos, se releen las páginas de ese PDF que suman 1 punto o más, porque las páginas de medidas suman menos puntos.

Calibración (2026-12-06): sobre las 14.186 páginas con 40 palabras o más de los 666 PDF con texto de todas las carpetas de las tres zonas, el umbral marca 55 PDF, todos con texto corrupto, y 352 de sus 402 páginas; las demás son sobre todo páginas de firmas con texto correcto. En la muestra limpia, los otros 611 PDF y sus 13.784 páginas, no marca ninguna página. El mayor puntaje de una página limpia es 1,24, en una lámina. Cuatro resoluciones de desistimiento con pocos caracteres cambiados llegan a 1,41 y no se releen.

Las páginas marcadas pasan por `ocrmypdf --force-ocr --pages` (Tesseract en español) y el texto de cada una queda en `data/raw/imiv_ocr_paginas/tesseract/spa/<hash del PDF>/<página>.json`. Desde ahí se tratan como páginas escaneadas: `informes.py` las vuelve a leer en el paso 1, con `IMIV_OCR=vision` o `mistral` el paso 2 puede mandarlas a ese motor con las mismas reglas de selección, y lo que el modelo lea en ellas necesita la segunda lectura.

## Flujo de datos

| Paso | Script | Entrada | Salida | Se versiona |
|---|---|---|---|---|
| OCR | `ocr.py` | `informes_<zona>.csv` para elegir los informes incompletos; sus PDF escaneados (fichas, resoluciones, oficios, informes) y las páginas con capa de texto corrupta | PDF con capa de texto en `data/raw/imiv_ocr/<zona>/<informe>/`; texto de las páginas releídas en `data/raw/imiv_ocr_paginas/tesseract/`; `asistido/ocr_<tabla>_<zona>.csv` | Solo `asistido/` |
| Modelo | `informes_asistido.py` | `informes_<zona>.csv`, `catalogo.csv`, los PDF de `docs/` y los del paso 1 | `asistido/modelo_<tabla>_<zona>.csv`, `verificacion_<zona>.csv`, `cambios_<zona>.csv`; respuestas en `data/raw/imiv_llm_cache/` y páginas de `vision` o `mistral` en `data/raw/imiv_ocr_paginas/` | Solo `asistido/` |

- `ocr_<tabla>_<zona>.csv` trae lo que lee `informes.py` en el texto de Tesseract, para las carpetas con al menos un PDF con OCR o una página releída. Tiene el esquema de cinco tablas de `informes.py` más la columna `metodo`. Nadie confirma esos valores: el paso 2 no los usa.
- `modelo_informes_<zona>.csv` trae la fila completa de cada informe con datos nuevos; las otras cuatro tablas, solo las filas nuevas.
- `modelo_medidas_<zona>.csv` trae las medidas de mitigación que comprometen las resoluciones aprobatorias, una fila por medida: tipo, descripción impresa, ubicación, código de paradero, etapa, plazo, punto (`lon`, `lat`) y cómo se ubicó, y si el texto se verificó `exacta` o `aproximada`. Este grupo corre también sobre los informes aprobados completos.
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
- Medidas: solo de resoluciones aprobatorias o de documentos de medidas que no son planos. El tipo es uno de la lista del prompt; la descripción aparece en la página citada o la siguiente, entera (principio, mitad y final) o, si la capa de texto trae letras cambiadas, con casi todas sus palabras en orden y parecidas a las impresas (`aproximada`); el código de paradero aparece impreso. El punto sale del paradero en `stops.json` o del cruce de las calles de la ubicación en la red del gemelo, el más cercano al proyecto (`ubicar.locate`).
- Resolución: el dictamen coincide con el que da el encabezado de la página con la regla de `informes.py`; el número y la fecha aparecen enteros en la página. Las razones se guardan solo si el dictamen es `rechazado`, y su principio, su mitad y su final deben aparecer en el documento.
- Segunda lectura: lo que viene de texto de OCR pasa además por un segundo lector, que debe dar los mismos números y el mismo dictamen en las páginas citadas. Si falta un número, el grupo entero queda fuera, salvo en las medidas: cada medida se confirma sola, con el número de la medida en su página, y solo la que falla queda fuera. Con `IMIV_SEGUNDA_LECTURA=imagen`, el modelo de imagen lee esas páginas. Con un motor de OCR, un número cuenta como confirmado si también está en el texto de ese motor, y el dictamen debe salir igual del encabezado. En las páginas que leyó el mismo motor configurado como segundo lector, lee el modelo de imagen. Los cuadros de flujo inducido e impacto pegados como imagen en un PDF con texto los lee el modelo de imagen, y Tesseract debe leer los mismos números en esa imagen.

## Columna `metodo`

| Valor | Origen |
|---|---|
| `ocr` | `informes.py` sobre el texto de Tesseract de un PDF escaneado, sin segunda lectura (solo en `ocr_*.csv`) |
| `reocr` | `informes.py` sobre el texto de Tesseract de las páginas con capa de texto corrupta, sin segunda lectura (solo en `ocr_*.csv`) |
| `modelo_texto` | Modelo sobre la capa de texto del PDF |
| `ocr+modelo` | Modelo sobre el texto de Tesseract, confirmado por el segundo lector |
| `ocr_mistral+modelo` | Modelo sobre el texto del OCR de Mistral, confirmado por el segundo lector |
| `ocr_vision+modelo` | Modelo sobre la transcripción del modelo de imagen, confirmado por el segundo lector |
| `reocr+modelo` | Modelo sobre el texto de Tesseract de una página con capa de texto corrupta, confirmado por el segundo lector |
| `modelo_imagen` | Modelo sobre la imagen de la página, confirmado por Tesseract |

En `modelo_informes_<zona>.csv`, `metodo` lista separados por coma los métodos de los datos nuevos. En `ocr_*.csv` lista los métodos usados en la carpeta (`ocr`, `reocr` o los dos) y se repite en todas sus filas, aunque una fila venga de páginas que no pasaron por OCR.

El paso 2 guarda cada respuesta del modelo en `data/raw/imiv_llm_cache/`, con una llave que junta la versión del prompt, el modelo, la ruta, la dirección, el prompt y las páginas enviadas. Las respuestas de Inkling por Responses en su dirección por defecto no llevan ruta ni dirección en la llave, para que sigan valiendo las guardadas antes de que existieran otras rutas. Con los mismos PDF, volver a correrlo no llama a la API y escribe los mismos CSV. Un cambio en el prompt, en su versión, en el modelo, en la ruta o en la dirección invalida esas respuestas.

La calibración asistida (`modelo_modelo_vs_observado_<zona>.csv`) se escribe como evidencia, pero el front no la usa: la mayoría de sus filas no pasa la comparación del GEH.

## Prueba de motores (2026-12-06)

Tres informes `sin_datos` con PDF escaneados: Ampliación Edificio Corporativo Sodimac y Edificio Independencia Huidobro (Conchalí) y Condominio Parque Quilicura (El Cortijo). El modelo fue `inkling-2-mini`, salvo en la última fila.

| Configuración | Páginas enviadas | Resultado frente a la configuración por defecto |
|---|---|---|
| Por defecto: Tesseract, segunda lectura `imagen` | 0 | Sodimac y Huidobro: dictamen y número de la resolución. Parque Quilicura: la superficie y los usos pasan en el texto, pero la imagen no da 110.567,89 y quedan fuera |
| `IMIV_OCR=vision`, segunda lectura `tesseract` | 9 de 44 escaneadas; 41.762 tokens | Parque Quilicura pasa a `parcial` con superficie 148.981,18 m² y dos usos, que Tesseract también lee. Huidobro pierde el número de la resolución: la transcripción omite el timbre «003152» que Tesseract lee. Sodimac queda igual |
| Tesseract, `IMIV_SEGUNDA_LECTURA=vision` | Las mismas páginas, del caché | Mismo resultado que la fila anterior |
| `IMIV_OCR=mistral` (`mistral-ocr-latest`), segunda lectura `tesseract` | 9 de 44 escaneadas; 9 páginas cobradas | Parque Quilicura pasa a `parcial` con superficie 148.981,18 m² y dos usos, que Tesseract también lee. Huidobro conserva el número de la resolución: el OCR de Mistral lee el timbre «003152». Sodimac queda igual. La fecha de las dos resoluciones falla como en la configuración por defecto |
| Tesseract, `IMIV_SEGUNDA_LECTURA=mistral` | Las mismas páginas, del caché | Mismo resultado que la fila anterior |
| `IMIV_API=chat` sobre un informe con texto (Edificio Av. España) | No aplica | Los mismos valores que por Responses: 10 verificaciones `ok`, ninguna falla |
| `IMIV_PROVEEDOR=mistral` (`mistral-small-latest` por chat) sobre Edificio Av. España | No aplica; 8.511 tokens | Pasa a `completo` con superficie, usos, inducido e impacto. 10 verificaciones `ok` y 7 fallas: el modelo redondea el inducido a un decimal, que no está impreso en la p. 34 pero sí en la p. 164. Da Vivienda 17.959,95 m² en vez de 20.080,30; los dos están impresos en la ficha |
