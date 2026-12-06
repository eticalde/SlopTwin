# apps/imiv

Catálogo de los IMIV, EISTU e IVB aprobados en Chile y descarga de sus documentos para las zonas del gemelo.

La fuente es el [mapa de estudios aprobados de Consultores ITM](https://www.consultoresitm.cl/mapa.html), que enlaza cada informe a su carpeta pública en la Biblioteca Digital de Transportes del MTT.

```bash
python3 apps/imiv/fetch.py                     # catálogo + descarga de todas las zonas
python3 apps/imiv/fetch.py --no-download       # solo catálogo y listas de archivos
python3 apps/imiv/fetch.py --zones el-cortijo
python3 apps/imiv/publish_docs.py              # copia lo útil a data/imiv/docs/ para versionarlo
python3 apps/imiv/publish_docs.py --src data/raw/imiv/el-cortijo --dst data/imiv/docs/el-cortijo   # una sola zona
```

## Flujo de datos

Los informes de mitigación y sus resoluciones finales son públicos: el art. 174 de la LGUC y los arts. 4.2.8 y 4.3.8 del DS 30 obligan a mantenerlos a disposición del público en los sitios del MTT y de los municipios. El índice parte del mapa de Consultores ITM, que enlaza cada estudio a su carpeta en la Biblioteca Digital de Transportes del MTT. Las etapas se corren en el orden de la tabla; todos los CSV quedan en `data/imiv/`.

| Etapa | Script | Entrada | Salida | Se versiona |
|---|---|---|---|---|
| Índice | `fetch.py --no-download` | Mapa de Consultores ITM | `catalogo.csv`, `archivos_<zona>.csv` | Sí |
| Descarga | `fetch.py`, `publish_docs.py` | Carpetas de Drive de la Biblioteca Digital | `data/raw/imiv/<zona>/` y su copia liviana `data/imiv/docs/<zona>/` | Solo `docs/` |
| Conteos | `conteos.py` | Planillas de mediciones de `docs/` y `convenciones_acceso.csv` | `conteos_<zona>.csv`, `conteos_pendientes.csv` | Sí |
| Ubicación | `ubicar.py` | `conteos_<zona>.csv`, `catalogo.csv`, calles OSM de `data/raw/<área>/` y `network.json` del área del gemelo que cubre la zona | `cruces_<zona>.csv`, `accesos_<zona>.csv` | Sí |
| Informes | `informes.py` | PDF de `docs/`, `catalogo.csv`, `archivos_<zona>.csv` | `informes_`, `impacto_`, `razones_`, `saturacion_` y `modelo_vs_observado_<zona>.csv` | Sí |
| OCR | `ocr.py` | PDF escaneados y páginas con capa de texto corrupta de los informes que `informes.py` dejó en `parcial` o `sin_datos` | PDF con capa de texto en `data/raw/imiv_ocr/`; texto de las páginas releídas en `data/raw/imiv_ocr_paginas/tesseract/`; `asistido/ocr_<tabla>_<zona>.csv` | Solo `asistido/` |
| Lectura asistida | `informes_asistido.py` | Los mismos informes incompletos, los aprobados (para sus medidas), sus PDF y los del paso OCR; con `IMIV_OCR=vision` o `mistral`, algunas páginas escaneadas leídas por ese motor | `asistido/modelo_<tabla>_<zona>.csv`, `asistido/modelo_medidas_<zona>.csv`, `verificacion_<zona>.csv`, `cambios_<zona>.csv`; respuestas del modelo en `data/raw/imiv_llm_cache/` y páginas de los otros motores en `data/raw/imiv_ocr_paginas/` | Solo `asistido/` |
| Datos del front | `apps/front/scripts/build_demo_data.py`, `apps/front/scripts/build_imiv.py` | CSV de `data/imiv/` y de `data/imiv/asistido/` | Tránsito medido en `network.json` y `meta.json` de cada zona; capa de informes en `apps/front/public/data/imiv/` | Sí |

Los lectores de conteos, informes y ubicación son deterministas: con los mismos documentos escriben los mismos CSV. No adivinan valores. Una planilla o un informe que no se puede leer queda marcado (en `conteos_pendientes.csv`, o con `estado` y campos vacíos en `informes_<zona>.csv`) y nunca se estima. La lectura asistida usa un modelo de lenguaje solo para completar esos vacíos, verifica cada valor contra el texto del informe y guarda cada respuesta del modelo, así que volver a correrla con el mismo caché escribe los mismos CSV (ver «Lectura asistida»).

Algunas resoluciones firmadas tienen capa de texto con caracteres cambiados («hecIa» por «fecha», «O-cio» por «Oficio»). `ocr.py` las detecta por página con cuatro señales: palabras con mayúsculas o dígitos fuera de lugar, palabras a una letra de una lista de palabras frecuentes, la ligadura «fi» leída como guion y cantidades escritas con una letra («f unidades»). Cada señal suma hasta 1 punto según su valor de referencia. Si alguna página de un PDF suma 1,5 puntos, se releen las páginas de ese PDF que suman 1 punto o más. Esas páginas pasan por Tesseract y siguen como páginas escaneadas (ver «Capa de texto corrupta» en [ASISTIDO.md](ASISTIDO.md)).

La lectura asistida se configura con variables de entorno; sin ellas usa Inkling por la API Responses y Tesseract:

- `IMIV_PROVEEDOR`, `IMIV_API` (`responses` o `chat`), `IMIV_BASE_URL` e `IMIV_MODEL` eligen el modelo. La clave sale de `<PROVEEDOR>_API_KEY` o de `~/.config/<proveedor>/env`.
- `IMIV_OCR` elige quién lee las páginas escaneadas: `tesseract`, `vision` (el modelo transcribe la imagen de la página) o `mistral` (el OCR de Mistral, con `MISTRAL_API_KEY`). Los dos últimos cobran por página y solo leen las páginas que el texto de Tesseract señala para los datos que faltan, hasta `IMIV_OCR_MAX_PAGINAS` por informe.
- `IMIV_SEGUNDA_LECTURA` elige quién confirma lo leído en texto de OCR: el modelo sobre la imagen o el texto de otro motor.
- `IMIV_SALIDA` escribe los CSV asistidos en otra carpeta, para probar una configuración sin tocar los versionados.

El detalle está en [ASISTIDO.md](ASISTIDO.md).

## Proyectos parecidos

`build_imiv.py` agrega a cada archivo de detalle los cinco estudios más parecidos, por similitud coseno de su mezcla de usos, superficie y autos en punta tarde. `similares_asistido.py` le pide al modelo de lenguaje una frase por par que explica el parecido, con la misma configuración de la lectura asistida, y la guarda en `asistido/modelo_similares.csv`. Como lee los pares del build, se corre entre dos builds:

```bash
cd apps/front && npm run data:imiv && cd ../..
python3 apps/imiv/similares_asistido.py
cd apps/front && npm run data:imiv
```

## Agregar una zona o informes nuevos

Primero se agrega la zona a `ZONES` en `fetch.py`, si no existe. Después:

```bash
python3 apps/imiv/actualizar.py el-cortijo                 # todos los pasos, de la descarga a los datos del front
python3 apps/imiv/actualizar.py el-cortijo --sin-descarga  # con los documentos ya en data/imiv/docs/<zona>/
```

`actualizar.py` corre estos comandos en orden y se detiene en el primero que falla:

```bash
python3 apps/imiv/fetch.py --zones <zona>
python3 apps/imiv/publish_docs.py --src data/raw/imiv/<zona> --dst data/imiv/docs/<zona>
python3 apps/imiv/conteos.py <zona>             # necesita openpyxl y xlrd
python3 apps/imiv/ubicar.py <zona>
python3 apps/imiv/informes.py <zona>
python3 apps/imiv/ocr.py <zona>
python3 apps/imiv/informes_asistido.py <zona>
cd apps/front && npm run data:imiv
```

`conteos.py` lee planillas Excel: corre `actualizar.py` con `uv run --with openpyxl --with xlrd python3`. Los informes nuevos que `informes.py` deja en `parcial` o `sin_datos` pasan solos por el OCR y la lectura asistida; los `completo` no.

## Qué produce

| Archivo | Se versiona | Qué trae |
|---|---|---|
| `data/imiv/catalogo.csv` | Sí | Todos los informes del país: nombre, tipo, comuna, dirección, titular, consultora, fecha, carpeta, coordenadas |
| `data/imiv/archivos_<zona>.csv` | Sí | Cada archivo de los informes de la zona, con su id de Drive, estado de descarga y tamaño |
| `data/raw/imiv/<zona>/` | No (pesa más de 1 GB) | Todo lo descargado, incluidos los archivos de modelación (SATURN, Transyt) y los planos CAD |
| `data/imiv/docs/<zona>/` | Sí | Solo los PDF, Excel y Word de menos de 45 MB: informes, oficios, láminas y mediciones. Lo copia `publish_docs.py` |

Las zonas están en `ZONES` dentro de `fetch.py`: Conchalí usa el mismo recuadro que el mapa, Santa Lucía un radio de 1 km alrededor del cerro y El Cortijo un radio de 3 km alrededor del nudo de Panamericana con Américo Vespucio, que suma los estudios de Quilicura y Huechuraba. Cada informe pertenece a la primera zona de `ZONES` que lo contiene, así que uno que cae en dos zonas se baja y se lee una sola vez: los del recuadro de Conchalí que también están a menos de 3 km de El Cortijo quedan en `conchali`. `conteos.py`, `informes.py` y `ubicar.py` procesan todas las zonas de `ZONES` cuando no se les pasa ninguna. Omiten, sin tocar sus CSV, la zona que no tiene documentos en `data/imiv/docs/<zona>/` (los de El Cortijo no se versionan) o, en `ubicar.py`, calles OSM en `data/raw/<área>/`, e imprimen cómo bajarlos. Los `.rar`, `.zip` y `.7z` (en general archivos de modelación) se listan pero no se bajan.

Lo más útil para el gemelo son las carpetas de **mediciones**: conteos de flujo por movimiento en cruces reales, hechos por consultoras para cada informe.

## Conteos de flujo

```bash
uv run --with openpyxl --with xlrd python3 apps/imiv/conteos.py   # todas las zonas
```

Lee las planillas de mediciones de `data/imiv/docs/<zona>/` y escribe `data/imiv/conteos_<zona>.csv`, con una fila por cruce, movimiento e intervalo. Reconoce dos formatos:

- **Tabla larga:** una fila por intervalo y movimiento, con columnas como `PC`, `INTERSECCION` o `LUGAR`, `FECHA`, `HORA` (o `Cuarto`, o un intervalo `07:00 - 07:15`), `MOV` y una columna por tipo de vehículo.
- **Láminas por movimiento:** un bloque de columnas por cada `MOVIMIENTO: 20` / `SENTIDO: S - N`, con la intersección y la fecha en el encabezado.

Criterios:

- `veh` suma los vehículos motorizados y deja fuera las bicicletas. Las columnas de clase se leen de izquierda a derecha y terminan en el primer total (`VEQ`, `TOTAL`, `T. VEH`, `LIV + CAM`): lo que viene después no se suma. Cuentan como autos los livianos con cualquier nombre (`AUTOS`, `LIVIANOS`, `VL`, `VEHICULO`); `VEH` solo, al abrir las clases, son los autos, y después de otras clases es su total. Los códigos cortos de las planillas SECTRA también cuentan: `BU`, `BUAR`, `BIU`, `OB`, `C2E`, `C+2E`, `F_ESC`. Una columna `OTROS` no se suma.
- `veh_eq` sale solo de la planilla. Si no lo trae, queda vacío.
- `acceso` es la letra del punto cardinal por el que entra el movimiento: `N` norte, `S` sur, `O` oriente y `P` poniente. Sale del origen del `SENTIDO` (una lámina o una columna «Sentido»). Sin sentido, es el primer dígito de un movimiento de dos dígitos (20, 21 y 22 salen del acceso 2), y cada informe numera sus accesos a su manera: el dígito pasa a letra con una leyenda en las planillas del mismo informe, como «1_NORTE» o «2_ORIENTE». Un informe cuyas planillas no traen ningún punto cardinal puede tener su numeración en `data/imiv/convenciones_acceso.csv`, una tabla validada a mano con la convención (`horaria`: 1 norte, 2 oriente, 3 sur, 4 poniente; `alterna`: 1 norte, 2 sur, 3 poniente, 4 oriente) y la evidencia que la respalda; si las planillas traen una leyenda o un sentido, la tabla no se aplica. Sin leyenda ni convención, el dígito queda como está y el archivo va a `conteos_pendientes.csv`; `ubicar.py` y el gemelo lo leen con la numeración más común (1 norte, 2 sur, 3 poniente, 4 oriente), que algunos informes no siguen.
- Se ignoran las hojas de flujos proyectados, que llevan en el nombre un código de situación base o con proyecto (`_SB`, `_SP`, `_SC`, `_SCP`, `_SCPM`) o lo dicen en palabras («situación base», «con proyecto», «proyectada», «futura»). `SA`, la situación actual, es la medición. Un cruce que solo aparece en una hoja proyectada va a `conteos_pendientes.csv`.
- Cuando la misma medición aparece en varias hojas o discos, se deja una sola vez. Se ignoran las hojas marcadas como obsoletas.
- `minutos` es el largo del intervalo. Si la planilla no lo dice, es el paso entre conteos seguidos.
- Una columna `Cuarto` con códigos como 7.1 a 7.4 (hora y número de cuarto) da el inicio de cada cuarto de hora, con `minutos` 15. Manda sobre la columna `Hora`, que en esas planillas repite la hora entera en los cuatro cuartos.
- Algunas planillas anotan el cuarto de hora como minuto: 07:01, 07:02, 07:03 y 07:04 son el primer al cuarto cuarto de las 07h. Si todas las horas sin duración de una hoja y fecha caen en los minutos 01 a 04 y usan más de un código, se leen como 07:00, 07:15, 07:30 y 07:45, con `minutos` 15.

`data/imiv/conteos_pendientes.csv` lista con su motivo lo que no se pudo usar: las planillas que no calzan con ninguno de los dos formatos (tablas de colas dq y d2, bases de la UOCT y planillas resumidas por período), los cruces que solo traen flujos proyectados y los archivos con accesos numéricos sin leyenda ni convención.

## Informes

```bash
uv run python3 apps/imiv/informes.py            # todas las zonas
uv run python3 apps/imiv/informes.py conchali
```

Solo usa la biblioteca estándar y `pdftotext` de poppler (`brew install poppler`). Lee con `pdftotext -layout` cada PDF de cada carpeta de `data/imiv/docs/<zona>/` y escribe cinco CSV por zona. Al final imprime cuántas carpetas quedaron en cada `estado`, las filas de cada CSV y las filas GEH descartadas.

Cada PDF se clasifica por nombre y encabezado: **ficha** SEIM (el nombre dice «ficha»), **resolución** (el nombre dice resolución, REX, rechazo o aprueba, o sus primeras líneas dicen «Resolución Exenta N°») e **informe** (el resto). Los datos se anclan en los títulos de los cuadros del DS 30 y en las etiquetas de la ficha SEIM; cada uno sale del primer documento que lo trae, con los informes de la raíz de la carpeta antes que los de sus subcarpetas (trámites complementarios, a veces de otro proyecto) y, entre ellos, los más largos primero. Un PDF escaneado no tiene capa de texto: aparece en `fuente` como «(sin texto)» y no se le aplica OCR.

Hay informes que repiten un capítulo entero. Las filas idénticas de un mismo informe se escriben una sola vez en `impacto_`, `saturacion_` y `modelo_vs_observado_<zona>.csv`.

### `informes_<zona>.csv`

Una fila por carpeta.

| Columna | Qué trae |
|---|---|
| `informe` | Nombre de la carpeta, la misma clave de `conteos_<zona>.csv` |
| `nombre`, `tipo`, `fecha`, `consultora`, `titular`, `lon`, `lat`, `carpeta` | Del catálogo, unido por nombre y fecha a través de `archivos_<zona>.csv`. Vacíos si no calza |
| `superficie_m2` | Superficie edificada total de la ficha SEIM (fila «Edificada» o «Edificada total») |
| `usos` | JSON con los m² de cada uso de la ficha: el «Destino», o la «Clase», o el «Tipo de proyecto», con su «Superficie (m2)». Queda vacío si la suma supera la superficie total |
| `veh_h_pm`, `veh_h_md`, `veh_h_pt`, `veh_h_sab` | Vehículos por hora inducidos en transporte privado, por período (ver tabla abajo) |
| `impacto_max_pct`, `impacto_max_periodo`, `impacto_max_corte` | La fila de mayor impacto de `impacto_<zona>.csv` |
| `arcos_no_cumplen` | Filas de la tabla de arcos que superan el grado de saturación |
| `resolucion`, `resolucion_numero`, `resolucion_fecha` | Dictamen (`aprobado`, `rechazado`, `desistido`), número y fecha ISO de la resolución |
| `estado` | `completo`, `parcial` o `sin_datos` |
| `fuente` | Archivos y páginas de donde salió cada dato, y los PDF relevantes sin texto |
| `lon_informe`, `lat_informe` | Punto del terreno que imprime la ficha SEIM o el informe en una línea con «Latitud» y «Longitud». Vacíos si no lo trae o si queda a más de 10 km del punto del catálogo (otro proyecto o un error de tipeo) |

El flujo inducido sale de los cuadros «Flujo inducido» o «Flujos vehiculares inducidos» de transporte privado. Si el cuadro junta entrada y salida, se toma la primera columna; si las separa y trae el total, la columna total. Se descartan los cuadros que repiten un período (uno por etapa o por sentido en la misma tabla). Entre varios cuadros válidos gana el que suma más etapas, después el que dice «total» y después el último del informe. Los códigos de período se leen así:

| Código del informe | Columna |
|---|---|
| PM-L, PML, PM | `veh_h_pm` (punta mañana laboral) |
| PMD-L | `veh_h_md` (mediodía laboral) |
| PT-L, PTL, PT | `veh_h_pt` (punta tarde laboral) |
| PMD-F, PT-F, PM-F, PMDS, PTS, PMS | `veh_h_sab` (fin de semana; el mayor de los que haya) |

Un «PMD» sin sufijo no se asigna, porque unos informes lo usan para el mediodía laboral y otros para el sábado.

`estado` vale `completo` si se encontraron superficie, flujo inducido e impacto; `parcial` si se encontró alguno, y `sin_datos` si ninguno.

### `impacto_<zona>.csv`

`informe, corte, periodo, costo_base, costo_proyecto, impacto_pct, cumple`. Sale de los cuadros «Cálculo del impacto del proyecto», «Indicador de impacto del proyecto», «Impacto por incremento del flujo vehicular», «Variación porcentual (o %) del impacto», «Variación porcentual (o %) del costo social» o «Comparación entre situaciones base y proyecto» del primer informe que trae alguno; cada corte temporal sale del primer cuadro que lo trae, así que un informe con un cuadro por año suma todos sus cortes. Se ignora el proyecto mitigado o mejorado: el cuadro entero si lo dice el título o el encabezado, y el corte temporal si lo dice su alternativa («PROYMIT», «BASE - MEJORADO»). `periodo` queda como lo escribe el informe: un código (PM-L, PT, MD) o el nombre entero («Punta Mañana»). Una fila con dos costos y un porcentaje se acepta solo si (proyecto − base) / base reproduce el porcentaje impreso; si el porcentaje lleva «%» y los costos no cuadran, la fila queda solo con el porcentaje. Los cuadros solo porcentuales dejan los costos vacíos. `cumple` es el «SÍ» o «NO» del cuadro; si el cuadro no lo trae, es `si` cuando el impacto no supera el 5 % (art. 3.6.11 del DS 30). `corte` es el año que aparece en el grupo de filas del corte temporal. Si el cuadro tiene un solo grupo de períodos y no trae año, vale el del último título de cuadro anterior que nombra la situación base o con proyecto («Resumen Salidas 2024 Sit. Proyecto»); si no, el grupo sin año se descarta.

### `razones_<zona>.csv`

`informe, resolucion_numero, n, texto`. Los puntos numerados de una resolución de rechazo entre «por las siguientes razones» (o «por los motivos que se describen») y «RESUELVO», textuales, con los espacios colapsados y sin viñetas.

### `saturacion_<zona>.csv`

`informe, arco, interseccion`. Las filas del cuadro de intersecciones que superan el grado de saturación (art. 3.6.11 del DS 30: arcos sobre 85 % en la situación base que suben más de 1 % con proyecto mitigado).

### `modelo_vs_observado_<zona>.csv`

`informe, periodo, a_nodo, b_nodo, c_nodo, observado, modelado, capacidad, geh`. Las filas de los cuadros «Comparación entre flujo vehicular observado y simulado» de la calibración SATURN, con el giro A-B-C. El orden de las columnas observada y modelada sale del encabezado; `capacidad` queda vacía si el cuadro no la trae. `periodo` sale del título: sábado, fin de semana o festivo da `sabado`; mediodía da `mediodia`; mañana, `punta_manana`, y tarde, `punta_tarde`. Un título que solo dice «mediodía» queda como `mediodia` aunque el informe analice el sábado.

El script recalcula GEH = √(2(M − C)² / (M + C)) con el flujo modelado M y el observado C, y descarta las filas cuyo valor difiere del impreso en más de 0,1. Así se filtran filas mal leídas y cuadros que imprimen el GEH redondeado a entero.

### Resolución

El dictamen sale del encabezado, antes de «VISTO»: desistimiento da `desistido`, rechazo da `rechazado` y aprobación da `aprobado`. Si el PDF no tiene texto, se usa el nombre del archivo. Una carpeta con «DESISTIDO» en el nombre queda `desistido`. El número sale de «Resolución Exenta N°» o de «ORD. N°», y la fecha de la línea «Santiago, 11/01/2024». Si la carpeta tiene varias resoluciones, vale la más reciente.

## Grado de saturación por arco

```bash
python3 apps/imiv/grado_saturacion.py            # todas las zonas
python3 apps/imiv/grado_saturacion.py conchali
```

Lee con `pdftotext -layout` los PDF de `data/imiv/docs/<zona>/` o, si la zona no está ahí, de `data/raw/imiv/<zona>/`, y escribe dos CSV por zona. Omite la zona que no tiene ninguna de las dos carpetas. Al final imprime las filas de cada informe por escenario y las filas de tabla que no pudo leer.

### `grado_saturacion_<zona>.csv`

`informe, cuadro, escenario, corte, etapa, periodo, arco, a_nodo, b_nodo, gs, pagina, archivo`. Una fila por arco SATURN, escenario, corte y período de las tablas de resultados de la modelación. `arco` es `<a_nodo>-<b_nodo>`, igual que en `saturacion_<zona>.csv`. `gs` es el grado de saturación en %.

Reconoce las tablas que nombran los nodos A y B y traen una columna de saturación («Grado de Saturación», «Saturación», «Gr.Sat», «x (%)»). Hay dos formatos:

- **Una columna por período:** cada valor es un grado de saturación, con el período («PML», «PT», «PMDS») en el encabezado y, a veces, el año y la etapa sobre cada grupo de columnas («Etapa I - 2026»).
- **Un bloque de medidas por arco:** capacidad, flujo, demoras y, al final, la saturación. Algunos informes ponen tres bloques lado a lado, cada uno con su «Sit: BASE, Año: 2027, Per: PM».

Criterios:

- `escenario` es `actual`, `base`, `proyecto` o `mitigado`. Sale del título del cuadro, después del título de la sección («Resultados Modelación Situación con Proyecto») y por último de las líneas sobre la tabla.
- `periodo` queda como lo escribe el informe; si solo hay palabras, «mañana» da `PM`, «mediodía» `PMD` y «tarde» `PT`.
- `corte` sale del encabezado de la columna o del título; `etapa`, del encabezado o del título. Un cuadro sin año deja `corte` vacío.
- Cuando el título va bajo la tabla (lo decide el informe según dónde quedan más títulos pegados a una tabla de arcos), una tabla que sigue en varias páginas toma el título que viene después.
- Una carpeta suele traer varias versiones del informe, y a veces el informe de otro proyecto: se usa un solo PDF, el que comparte más palabras con el nombre de la carpeta y, a igualdad, el que da más filas.
- Se descartan las filas con celdas no numéricas, con valores que no calzan con las columnas o con un grado de saturación sobre 400 %.

Quedan fuera las tablas de TRANSYT, que identifican el arco con un solo número.

### `flujos_saturacion_<zona>.csv`

`informe, cuadro, tipo_pista, flujo_ade_h_pista, nota, pagina, archivo`. Las filas de los cuadros «Flujos de saturación utilizados», «Flujo de saturación básico» y «Flujos de saturación base», en ADE/h por pista. Se toma cada número entre 800 y 3.000 con su etiqueta. Si una fila trae varios flujos, `tipo_pista` es el encabezado de cada columna y la etiqueta de la fila va en `nota`. `nota` dice además si el cuadro es de flujos `utilizado`, `basico` o `base`.

## TRANSYT, mediciones de calibración y programas UOCT

```bash
python3 apps/imiv/transyt.py                    # todas las zonas; lee data/raw/imiv/<zona>/
python3 apps/imiv/transyt.py --raw otra/carpeta el-cortijo
python3 apps/imiv/mediciones.py                 # todas las zonas; lee data/imiv/docs/<zona>/
python3 apps/imiv/programas.py --docs otra/carpeta el-cortijo
```

Los tres scripts omiten la zona sin carpeta de entrada y dicen cómo bajarla. `mediciones.py` y `programas.py` usan openpyxl, que no lee los `.xls`: los omiten y `programas.py` lista los que por su nombre son programas de semáforos.

### `transyt_<zona>.csv`

Una fila por arco de cada corrida `.prt` de TRANSYT 8S, con la tabla de arcos del último ajuste impreso: el inicial, o el final si la corrida optimiza los semáforos (`ajuste` = `inicial` u `optimizado`).

| Columna | Qué trae |
|---|---|
| `informe`, `archivo`, `titulo` | Carpeta del informe, ruta del `.prt` dentro de ella y título de la corrida |
| `escenario` | `actual`, `base`, `proyecto` o `mitigado`. Gana `mitigado` si lo dicen el título («MEJ», «MITIG») o el nombre del archivo; si no, decide el título, después el nombre (`TBPM20` base, `TPPT21` proyecto, `TMPM26` mitigado; `AC_`, `BA_`, `PR_`, `MI_`) y al final las carpetas |
| `periodo` | `punta_manana`, `mediodia`, `punta_tarde` o `sabado`, del nombre del archivo, de las carpetas o del título |
| `corte` | Año del título o de la carpeta; vacío si ninguno lo trae |
| `ciclo_s` | Ciclo de la tarjeta 2 |
| `arco`, `bus`, `nodo` | Número del arco, si es la copia de buses de un arco, y nodo de salida de los arcos semaforizados |
| `flujo_veq_h`, `flujo_limitado` | Flujo que entra al arco y la marca «<» de TRANSYT |
| `flujo_saturacion_veq_h`, `comparte_con` | Flujo de saturación; los arcos de buses no lo traen y `comparte_con` dice de qué arco toman la línea de detención |
| `grado_saturacion_pct`, `tiempo_crucero_s`, `demora_media_s` | Grado de saturación, tiempo de crucero y demora media por veq |
| `demora_uniforme_veq_h_h`, `demora_aleatoria_sobresaturacion_veq_h_h` | Demora uniforme y aleatoria más sobresaturación |
| `detenciones_pct`, `cola_max_media_veq`, `cola_excede` | Detenciones por veq, cola máxima media y la marca «+» de la columna de exceso de cola |
| `indice_desempeno` | Índice de desempeño del arco |
| `verde_inicio_s`, `verde_fin_s`, `verde_s`, `verde2_inicio_s`, `verde2_fin_s` | Inicio y fin de cada verde; `verde_s` es la duración total, módulo el ciclo |

TRANSYT imprime la tabla en columnas de ancho fijo y pega dos valores cuando uno es grande («88.31054.2» es 88,3 s de crucero y 1.054,2 s de demora); el lector los separa en esos bordes. Los desbordes «****» quedan vacíos.

### `mediciones_<zona>.csv`

`informe, archivo, hoja, fila, variable, unidad, periodo, arco, ubicacion, observado, modelado`. Una fila por punto de las tablas de calibración que ponen lado a lado el valor medido en terreno y el modelado. Reconoce el encabezado por una columna observada («Observado», «Medido», «Medida») y una modelada («Modelado», «Calibrado», «Simulado», «T8S», «Transyt»); si hay varios pares en la fila, cada columna observada se une con la modelada más cercana.

- `variable` es `cola`, `tiempo_viaje` o `demora`, de los encabezados del par o del nombre del archivo y la hoja. `unidad` es `veq` o `m` si el encabezado la dice y `s` en tiempos y demoras.
- `periodo` sale del encabezado del par, de la fila de arriba (celdas combinadas), de una columna «Período» o del nombre de la hoja. Queda vacío si nada lo dice.
- `arco` sale de una columna «Arco», «LD» o «Link». `ubicacion` junta las demás etiquetas de la fila (PC, intersección, acceso, eje, tramo) como `etiqueta=valor`; las celdas combinadas se arrastran hacia abajo.
- Se omite una tabla cuyo «Observado» abarca subcolumnas (pistas o tipos de vehículo), porque no se sabe cuál es el total.

Las mediciones de cola ciclo a ciclo, sin valor modelado al lado, no entran.

### `programas_<zona>.csv`

`informe, archivo, hoja, codigo, cruce, comuna, version, plan, ciclo_s, fase, inicio_fase_s, inicio_verde_s, verde_s, entreverde_veh_s, verde_peatonal_s, entreverde_peatonal_s, inicio_sistema_s, vigencia`. Una fila por cruce, plan y fase de las tablas «Programación» de los formularios UOCT y de las planillas que copian su formato (una fila por cruce, con `CÓDIGO` e `INTERSECCIÓN`).

- `codigo` sale del formulario («JUNCTION», «CÓDIGO»), de la tabla, del nombre de la hoja o del archivo.
- El entreverde «F2aF1» se asigna a la fase 1, la que empieza al terminar.
- `vigencia` junta las filas «DÍA HORA» de la periodización del plan, tal como las escribe el formulario: un rango («L 07:30-10:00») o solo la hora de inicio («L 06:30»).
- Las planillas sin columna de plan (una tabla por período, como «PM» y «PT») dejan `plan` vacío; el período queda en `hoja`.

## Lectura asistida

```bash
python3 apps/imiv/ocr.py                      # todas las zonas con documentos
python3 apps/imiv/informes_asistido.py conchali
```

Dos scripts completan los informes que `informes.py` deja en `parcial` o `sin_datos`, sin tocar los CSV de `data/imiv/`:

- `ocr.py` agrega una capa de texto en español a los PDF escaneados de esos informes con `uvx --python 3.12 ocrmypdf` y la guarda en `data/raw/imiv_ocr/`. También relee con Tesseract las páginas con capa de texto corrupta y guarda su texto por página en `data/raw/imiv_ocr_paginas/tesseract/`. Si el comando no corre, imprime cómo instalar uv y tesseract.
- `informes_asistido.py` envía al modelo de lenguaje las páginas candidatas de cada grupo de datos que falta (superficie y usos, flujo inducido, impacto, arcos saturados, calibración, resolución y, en los aprobados, las medidas de mitigación comprometidas) y verifica cada valor que devuelve: cada número debe estar impreso en la página citada, cada fila de impacto debe cuadrar sus costos con su porcentaje, los usos no pueden superar la superficie total y lo leído en texto de OCR necesita una segunda lectura de la imagen. Lo que no pasa queda en `verificacion_<zona>.csv` con su motivo y no se usa.

La clave del modelo sale de `INKLING_API_KEY` o de la línea `export INKLING_API_KEY=...` en `~/.config/inkling/env`; `INKLING_MODEL` e `INKLING_BASE_URL` cambian el modelo y la dirección, y las variables `IMIV_*` de «Flujo de datos» eligen otro proveedor, ruta o motor de OCR. Cada respuesta queda en `data/raw/imiv_llm_cache/`, con una llave que incluye la versión del prompt: cambiar el prompt, el modelo, la ruta o la dirección obliga a pedirlas de nuevo. Sin clave, el script usa solo el caché; si a un informe le falta una respuesta, lo nombra y no reescribe los CSV de esa zona. Las dos etapas omiten, como `informes.py`, la zona sin documentos en `data/imiv/docs/<zona>/`.

`build_imiv.py` usa la lectura asistida con estas reglas:

- Solo llena campos y tablas que la lectura determinista dejó vacíos; nunca reemplaza un valor determinista.
- Usa los valores verificados de `modelo_texto` (el modelo sobre la capa de texto del PDF) y de `ocr+modelo`, `ocr_mistral+modelo`, `ocr_vision+modelo` y `reocr+modelo` (el modelo sobre el texto de un motor de OCR, confirmado por un segundo lector). `modelo_imagen` no entra.
- Usa superficie, usos, flujo inducido por período, filas de impacto, arcos saturados, dictamen, número y fecha de la resolución, y razones de rechazo.
- Deja fuera la calibración (`modelo_modelo_vs_observado_<zona>.csv`): la mayoría de sus filas no pasa la comparación del GEH.
- Registra en `origen` lo que viene de la lectura asistida (ver `apps/front/README.md`), y la interfaz lo marca como «Lectura asistida».

El detalle de cada CSV, las reglas de verificación y la columna `metodo` están en [ASISTIDO.md](ASISTIDO.md).

## Ubicación de los cruces

```bash
python3 apps/imiv/ubicar.py              # después de conteos.py
python3 apps/imiv/ubicar.py el-cortijo   # una sola zona
```

Cada zona busca sus cruces en las calles OSM de `data/raw/<zona>/osm_roads.json` y en la red de su propia área del gemelo. Si falta el archivo, la zona se omite y el script indica cómo bajarlo con `fetch_raw.sh`.

- `data/imiv/cruces_<zona>.csv`: cada cruce con `lon` y `lat`, `metodo` y `confianza`. Normaliza los nombres de calle («Avda.», «Pdte.», iniciales como «A. Vespucio») y busca el nodo de OSM que comparten las dos calles. Si no comparten nodo, usa el par de vértices más cercano a menos de 40 m. Cuando hay varios candidatos, elige el más cercano al proyecto del catálogo y descarta los que están a más de 2,5 km. Un cruce cuyas calles comparten un nodo en un solo lugar queda ahí. Los demás se buscan de nuevo desde la mediana de esos cruces seguros del mismo informe, si tiene al menos dos, con el mismo límite de 2,5 km medido desde la mediana. Un cruce que trae los mismos conteos en varios informes de la zona queda en un solo lugar: el del informe cuyo cruce está más cerca de su ancla, la mediana o el proyecto. Los que no aparecen quedan con `metodo=sin_ubicar`, y casi todos están fuera del recuadro de la zona. Un nombre que sin «Calle», «Pasaje» o «Avenida» queda en una letra o un número («Calle G», «Pasaje 1») no calza con ninguna calle, porque muchas villas repiten esos nombres.
- `data/imiv/accesos_<zona>.csv`: el tramo de `network.json` por el que entra cada acceso. Un acceso numérico sin leyenda se lee como 1 norte, 2 sur, 3 poniente y 4 oriente, la numeración más común, aunque algunos informes numeran distinto. El tramo elegido llega al cruce desde ese lado y, si puede, lleva el nombre de una de las calles del cruce.
