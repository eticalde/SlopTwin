# apps/front

Mapa del gemelo digital: muestra la velocidad de cada calle y los autos y buses moviéndose durante un día, en tres zonas: Conchalí y Santa Lucía (Santiago) y la Av. Caracas (Bogotá), que se eligen arriba a la izquierda. Está hecho con d3.js sobre canvas, sin teselas externas, así que funciona sin internet y se ve nítido hasta zoom 21.

## Cómo correrlo

```bash
cd apps/front
npm install
npm run dev
```

Abre http://localhost:5173.

El proxy `/api` de Vite apunta al modelo en `http://127.0.0.1:8765`. Si el modelo corre en otro puerto (`python3 apps/model/servidor.py --puerto 8790`), indica su URL en `INERCIA_MODEL_URL`:

```bash
INERCIA_MODEL_URL=http://127.0.0.1:8790 npm run dev
```

| Acción | Cómo |
|---|---|
| Moverse y acercar | Arrastrar y rueda del mouse |
| Reproducir o pausar | Botón o barra espaciadora |
| Cambiar la hora | Arrastrar la cinta del día, o flechas izquierda y derecha (15 min) |
| Ir a una hora punta | Mañana, Mediodía y Tarde, en la franja de la hora al pie de la pantalla. Tras cualquier salto del reloj, «Volver a» regresa a la hora anterior |
| Ver el detalle | Clic en una calle o en un paradero; Escape cierra. Con la evaluación abierta, el detalle se abre como una página más de la hoja |
| Leer la evaluación | El resumen da la respuesta y una fila por categoría (Tránsito, Barrio, Normas y permisos, Trámite IMIV); cada fila abre su página, con «‹» o Escape para volver. La página del trámite abre con lo que impide ingresar el IMIV y una barra con los 8 puntos que revisa la SEREMI; cada punto abre la página que lo trata. «Ajustar proyecto», al pie, abre los campos, el barrido y el optimizador |
| Prender o apagar capas | Las fichas de arriba prenden o apagan su grupo; su flecha abre la lista del grupo y «Capas» las muestra todas |
| Destacar un recorrido | Con la capa Recorridos, clic en su número en la leyenda (abajo a la izquierda): el mapa lo encuadra entero |
| Seguir el proyecto | La hoja de la izquierda (abajo en el teléfono) lleva los pasos Terreno, Proyecto, Simular y Evaluar. Su asa cambia la altura con un clic o con las flechas arriba y abajo |
| Ver una sección en el mapa | Al leer una sección de la hoja, o con un clic en su paso o al abrir una página de la evaluación, el mapa pasa a su escenario, capa, hora y encuadre. Arrastrar o acercar el mapa lo suelta; «Seguir el panel», un paso o «Ver en el mapa» lo vuelven a unir. Con movimiento reducido solo cambia con clics |
| Comparar escenarios | Sin proyecto, Con proyecto y Diferencia, junto al reloj en la franja de la hora; el rótulo de la franja (arriba del mapa en el teléfono) dice escenario, período y capa |
| Centrar el mapa | El botón redondo bajo el zoom, a la derecha: lleva al terreno dibujado o, sin terreno, al centro de la zona |
| Marcar por dónde entran y salen los autos | Con el terreno marcado, en el paso «Proyecto» o, ya simulado, en el panel de accesos y obras arriba del mapa: «Marcar entrada» o «Marcar salida» y un clic en el borde del terreno que da a la calle. Escape cancela |
| Sumar obras al proyecto | En el mismo panel: «Agregar semáforo» y un clic en un cruce o en una calle; «Agregar calle», un clic donde parte y otro donde termina. Escape cancela |
| Ver los atajos | El botón «?» de la franja de la hora |

Los autos y buses aparecen desde z15 aproximadamente; con menos zoom se ve solo la velocidad por calle.

## Probar con agentes y scripts

**Abrir una vista por URL.** Los parámetros que faltan usan el valor por defecto.

| Parámetro | Ejemplo | Qué hace |
|---|---|---|
| `area` | `santa-lucia` | Zona, con el id de `public/data/areas.json` |
| `zoom`, `lon`, `lat` | `zoom=16.4&lon=-70.65&lat=-33.44` | Vista inicial del mapa |
| `time` | `18:00` | Hora del reloj |
| `paused` | `paused` | No echa a andar el reloj |
| `layers` | `speed,signals,stops` | Capas encendidas; las demás quedan apagadas |
| `plot` | `-70.696,-33.3665;-70.6944,-33.3665;-70.6944,-33.3675` | Terreno ya cerrado, esquinas `lon,lat` (solo Conchalí) |
| `entrada`, `salida` | `entrada=-70.66725,-33.3956&salida=-70.6656,-33.3958` | Entrada y salida de autos marcadas en el terreno, cada una `lon,lat`; valen junto con `plot` |
| `tipo`, `promotor` | `tipo=parque&promotor=publico` | Proyecto del terreno |
| `simulate` | `simulate` | Simula el terreno al abrir |
| `page` | `normas` | Página de la evaluación que se abre: `transito`, `barrio`, `normas`, `tramite`, `aprobados`, `ajustar`, `calculo` o `beneficio` |
| `render` | `model` | Autos dibujados desde las series del modelo en vez de los del motor de agentes; es la única forma de verlos, el panel de capas no trae interruptor |
| `tab` | `movilidad` | Nombre anterior de `page`: `imiv` abre el trámite, `movilidad` el barrio y `ajustar` Ajustar |

**Leer el mapa sin mirar píxeles.** En `npm run dev`, `window.__inercia` expone:

- `isReady()`: datos cargados y primer cuadro dibujado.
- `state()`: zona, vista, reloj, capas, selección, terreno, estado del catálogo (`loading`, `ready` o `down`), resultado de la evaluación y cuántas marcas dibujó cada capa en el último cuadro (`drawn`).
- `errors()`: errores no capturados de la página.
- `toPage(lon, lat)`: posición en la página de un punto, para hacer clic en el mapa.
- `setTime("18:00")` o `setTime("18:00:30")`, y `pause()`. El reloj de `state()` va en `HH:MM:SS`.
- `state().cars`: si el último cuadro dibujó los autos del modelo (`model`) o los del motor de agentes (`engine`); `state().modelCarsMs`, cuánto tardó en ubicar y pintar los del modelo.
- `queueOn(tramo)`: la cola que el último cuadro dibujó sobre un tramo con los autos del modelo, en autos, y la hora del cuadro, para compararla con la tarjeta de colas.
- `modelCarStats(reset)`: cuántos cuadros dibujaron autos del modelo, cuánto tardaron en promedio y el más lento, en ms; con `reset` en `true` devuelve la cuenta y la reinicia.
- `overlaps()`: cuántas parejas de vehículos se superponen en el próximo cuadro que dibuja los vehículos; -1 si no se dibuja ninguno en 2 s (por ejemplo, con el reloj en pausa).

**Probar sin el modelo.** `npm run dev:recorded` responde `/api` con respuestas grabadas en `fixtures/model/`: un mall privado, un parque público, el barrido del mall, sin importar el terreno dibujado, y las series sin proyecto de Conchalí.

**Pruebas de punta a punta.** `npm run smoke` corre las pruebas de Playwright de `e2e/` en el Chrome instalado: levanta su propio servidor con las respuestas grabadas en el puerto 5199 (fuera de CI reutiliza el que ya escuche en ese puerto; con `CI=1` siempre levanta el suyo), abre Conchalí, los semáforos de Santa Lucía, un mall y un parque, y revisa `window.__inercia`. También corre una revisión de accesibilidad con axe que solo informa, sin hacer fallar la prueba. `npx playwright show-report` abre el informe, con trazas de las pruebas que fallan.

**Agentes.** En la raíz del repo, `.claude/agents/` trae los agentes de Playwright que planifican, escriben y reparan pruebas (usan el servidor MCP `playwright-test` de `.mcp.json` y parten de `e2e/seed.spec.ts`), y `.claude/skills/playwright-cli/` enseña a manejar un navegador desde la terminal con `npx playwright-cli`, ejecutado dentro de `apps/front`.

Chrome sin ventana necesita la GPU para los canvas: no uses `--disable-gpu`. Con `--force-prefers-reduced-motion` el reloj no parte solo y las capturas salen iguales.

## Simulación

### Autos del modelo

Con `render=model` en la URL, los autos del mapa siguen los números del modelo; sirve para revisar esos números y no tiene interruptor en el panel de capas. Cada tramo se dibuja por separado: un auto no sigue de una calle a la otra. Al abrir una zona el mapa pide `/api/base?area=<zona>`: por tramo y por intervalo de 15 minutos, los autos que entran, la capacidad y la cola. Con un proyecto, los tramos que cambia usan las mismas series de la capa de `/api/proyecto`. El código está en `src/sim/modelCars.ts`.

- **Llegadas y salidas.** Cada tramo lleva la curva de autos que llegan a su línea de detención y la de los que salen; la diferencia es la cola. Un auto va a velocidad libre hasta su puesto en la cola, a 7,5 m por auto y pista.
- **Semáforos.** La cola sigue el verde que dibuja la capa de luces: crece en rojo y se descarga en verde a flujo de saturación. Con el verde, la cola parte desde adelante y cada auto sale cuando la onda de partida llega a su puesto, así la cola crece por atrás un rato más. Lo más larga que llega en el ciclo es la cola del modelo; al final del verde queda la que el modelo arrastra al ciclo siguiente.
- **Cola que no cabe.** Sigue en la cuadra anterior de la misma calle, detrás de la cola propia de esa cuadra, hasta unas pocas cuadras atrás.
- **Autos del proyecto.** En cada tramo, la parte de autos que agrega el proyecto se pinta en índigo. Con la entrada y la salida marcadas, los que llegan dejan la calle frente a la entrada y los que salen aparecen en ella frente a la salida; el detalle está en «Autos del proyecto».
- **Colas destacadas.** La tarjeta y la lista de colas, y la capa de colas del mapa, ordenan por cuánto crece la cola con el proyecto; el mapa destaca solo las primeras.

Si el modelo no responde, o simula otra zona, el mapa sigue con el motor de agentes. Los buses siempre son agentes, y también los autos del proyecto mientras van por dentro de su terreno.

### Motor de agentes

El mapa abre con el motor de agentes: los autos y los buses son agentes, y cada uno decide por su cuenta, mirando al de adelante, la luz del semáforo y el cruce que viene. El código está en `src/sim/`.

- **Cómo avanza cada vehículo.** Sigue al de adelante con el modelo de conductor inteligente (IDM): una ecuación diferencial por vehículo, que se integra con el método de Euler. El paso es de 0,25 s a ×1, de 0,5 s hasta ×60 y de 1 s a ×300. Al partir y después de un salto de hora se simulan hasta 80 s antes de mostrar los autos, para que las colas de los semáforos ya estén formadas.
- **Dónde nacen los autos.** Entran por la orilla de la red y salen de las fuentes (capa «Accesos», encendida al abrir): estacionamientos y recintos grandes, cada uno con un portón sobre su calle y un ritmo que depende de su tipo y de la hora, y las casas. Cada cuadra de una calle de barrio lleva un portón por donde salen y llegan los autos de sus vecinos, a razón de 2 autos por hora en la punta cada 100 m; en el mapa es un punto en la vereda y, de cerca, una ficha con una casa. Por los mismos lugares terminan su viaje: ningún auto aparece ni desaparece en otra parte.
- **Por dónde van.** En cada cruce el auto elige su giro al azar, con las proporciones de esa hora. Antes, el flujo de cada intervalo de 15 minutos se ajusta para que en cada cruce entren y salgan los mismos autos, sin alejarse del flujo de los datos ni pasar lo que el cruce puede evacuar.
- **Cruces.** Semáforos de ciclo fijo de 90 s, con onda verde a lo largo de cada eje; ceda el paso donde una calle menor llega a una mayor; y paso por turnos donde se cruzan dos calles iguales.
- **Colas.** Con las series del modelo cargadas, cada cuadra junta la cola que el modelo le da a su tramo a esa hora: los primeros autos esperan en la línea de detención hasta que la cuadra tiene esa cola más los que vienen andando, y de ahí sale uno por cada uno que llega. Al partir y después de un salto de hora la cola ya está armada. En un tramo con semáforo se junta solo la cola que pasa de un ciclo al otro: la de cada rojo la arma el semáforo. Con un proyecto se usan las colas del escenario, y si el modelo no responde las colas las arman solo los cruces.
- **Buses.** Cada bus sigue su recorrido calle por calle, sale con la frecuencia de `buses.json` y se detiene entre 8 y 18 s en la mayoría de sus paraderos.

La velocidad con que se pinta cada calle sale de su flujo por pista (`citySpeeds` en `data.ts`); en una zona sin conteos, como la Av. Caracas, se usa la velocidad del archivo. En la cinta del día, el alto es cuántos autos circulan y el color, la velocidad en las vías principales.

### Autos del proyecto

Al simular un proyecto, sus viajes en auto también son agentes. El modelo entrega los viajes en auto de la hora punta (`viajes_auto_punta`); el mapa los reparte en el día con el perfil horario de la tipología y los divide entre llegadas y salidas. Los que llegan entran por la orilla de la red y siguen la ruta más rápida hasta el acceso del proyecto; los que salen parten del acceso hacia la orilla. Se dibujan en índigo. El tránsito de fondo usa los flujos de hoy, sin el proyecto, así que estos autos no se cuentan dos veces. `state().drawn.projectCars` dice cuántos hay en pantalla.

Al llegar, los autos dejan la calle por un paso pavimentado, entran al terreno y siguen hasta el edificio, al centro, donde se pierden de vista bajo su ficha. Los que salen aparecen desde el edificio, hacen fila en el paso y se suman a la calle cuando hay espacio. Con un solo acceso, cada sentido va por su derecha. De lejos, donde el paso no se distingue, el acceso lleva una marca en la vereda. `state().drawn.plotCars` dice cuántos autos están dentro del terreno o en su paso.

La ficha del edificio muestra la carga de su estacionamiento a la hora del reloj: cuatro pisos que se llenan de abajo hacia arriba, el porcentaje ocupado y los autos adentro de los que caben. La carga es lo que ha entrado menos lo que ha salido según el perfil horario del proyecto; la capacidad son sus estacionamientos. Un proyecto que guarda sus autos de noche, como uno de viviendas, parte el día casi lleno y se vacía en la mañana; un comercio parte vacío. `state().drawn.parked` dice cuántos autos hay adentro.

Los autos que entran por la orilla tardan varios minutos en llegar y se atrasan en las colas. Para que al acceso llegue el ritmo de la hora desde el primer momento, cada vez que entran menos autos de los que corresponden parte uno desde la vereda, al comienzo de la cuadra del acceso. Los que vienen por el sentido contrario viran a la izquierda frente al acceso, después de esperar un hueco en el tránsito de frente; mientras uno espera, no parten más autos de cerca.

Con los autos del modelo, la calle sale de sus series y del motor de agentes queda solo lo que pasa dentro del terreno. En el tramo de la entrada, la parte de los autos índigo que corresponde a las llegadas de la hora deja la calle frente al portón: cada uno sigue por el paso desde donde iba y entra al edificio. En el tramo de la salida, la parte que corresponde a las salidas no se dibuja antes del portón: cada auto aparece en la calle frente a él cuando su puesto en la cola llega hasta ahí, y en ese momento deja el terreno el que esperaba en el paso. Si la calle de la salida está saturada, salen al ritmo en que avanza su cola y los demás esperan dentro del terreno. Los otros autos índigo de esos dos tramos pasan de largo.

El paso y la ficha muestran por dónde entran y salen los autos y cuántos hay adentro. No son el estacionamiento real del proyecto ni entran en el cálculo del modelo.

### Entrada y salida del proyecto

Sin marcar nada, el modelo elige el acceso: la calle con nombre más cercana al terreno, por sus dos sentidos. Con «Marcar entrada» y «Marcar salida» se dice por dónde pasan los autos: un clic dentro del terreno o a 40 m o menos de su borde, con una calle a 80 m o menos. Con un solo lado marcado, los autos entran y salen por ahí.

Los puntos van al modelo en `accesos_marcados`. El modelo toma la calle frente a cada uno, por el sentido que deja el terreno a la derecha, y manda las llegadas por la calle de la entrada y las salidas por la de la salida. La lista del panel dice por qué calle pasa cada una, cuántos autos del proyecto lleva en su hora más cargada y cuánto sube su saturación; el encabezado de la evaluación nombra las dos calles. En el mapa, cada acceso lleva una ficha con los autos por hora de la hora del reloj (solo el nombre, si con la cifra taparía un patio) y su propio paso y patio: los autos del proyecto entran por uno y salen por el otro. Marcar un acceso vuelve a pedir el cálculo.

El ejemplo de «Ver un ejemplo» viene con las dos marcadas: un mall que entra por Avenida La Palmilla y sale por Cencerro, una calle chica que se satura. Abre más cerca que un terreno cualquiera (zoom 17,4), para que se vean los autos entrando y saliendo.

Límites:

- El modelo carga el tramo entero de la calle, de cruce a cruce: el mapa pinta toda la cuadra y no solo la parte que va hasta el portón.
- Con los autos del modelo, la cola que el modelo le pone a la calle de la salida antes del portón no se dibuja en la calle, porque esos autos todavía no salen del terreno, y el paso muestra solo unos pocos de ellos. La tarjeta de colas y `queueOn` siguen contando la cola entera del modelo. Solo entran los autos que vienen por el sentido que deja el terreno a la derecha, que es por donde el modelo manda las llegadas.
- Elegir un acceso por su calle, con «Cuánto proyecto cabe» o «Cómo hacer que cumpla», quita la entrada y la salida marcadas. Esas dos herramientas calculan sin ellas.
- Si el modelo que responde es anterior a los accesos marcados y no devuelve `accesos_marcados`, como las respuestas grabadas, el panel avisa que hay que reiniciarlo. Los autos del mapa igual pasan por la entrada y la salida marcadas, por la calle más cercana a cada punto, pero el informe y los colores de las calles no cambian.
- `state().access` trae lo marcado. Con `entrada` y `salida` en la URL se abre con los accesos puestos; lo que se marca después no vuelve a la URL.

### Obras del proyecto

Un proyecto puede sumar semáforos y calles a la red, en el paso «Proyecto» y con el terreno ya marcado; después de simular, desde el panel de accesos y obras arriba del mapa. Un semáforo queda en el cruce más cercano al clic o, si no hay un cruce a menos de 45 m, sobre la calle, como semáforo peatonal. Una calle nueva es de doble sentido, con una pista por lado y 30 km/h: parte y termina sobre una calle existente, y se corta en la primera que cruza. Con cada cambio se rearma la red y la simulación parte de nuevo.

Las obras van al modelo junto con el proyecto, en `obras_dibujadas`. Con el proyecto ya simulado, cada obra que se agrega o se quita vuelve a pedir el cálculo: cambian el informe y los colores de las calles, y la lista de obras dice qué hizo cada una. En el escenario «Sin proyecto» el mapa muestra la red de hoy, sin las obras. Si el modelo que responde es anterior a las obras y no devuelve `obras_dibujadas`, como las respuestas grabadas, la lista avisa que hay que reiniciarlo.

Límites:

- Un semáforo cambia la capacidad de las calles de su cruce, no por dónde van los viajes. En el informe mueve sobre todo la saturación de esas calles.
- El modelo manda los viajes del proyecto por las avenidas, así que una calle local nueva casi nunca cambia los indicadores. La lista dice cuántos autos del proyecto la usan.
- El modelo une la calle nueva al cruce más cercano de cada extremo, no a media cuadra como el mapa.
- «Cuánto proyecto cabe» y «Cómo hacer que cumpla» calculan sin las obras dibujadas.
- Una calle nueva no tiene conteos: lleva un flujo estimado de 130 autos por hora y por sentido en la punta, con el ritmo del día de la red.
- Las obras no quedan en la URL ni se guardan.

## Datos

Los archivos que lee el mapa vienen en el repo: Conchalí en `public/data/` (es la red que usa `apps/model`) y las otras zonas en `public/data/areas/<zona>/`, con el mismo formato. `public/data/areas.json` es el índice que llena el selector. Las zonas se definen en `scripts/areas.json` (recuadro, centro, polo de empleo, GTFS, horas punta). Para regenerarlas:

```bash
npm run data:fetch                    # GTFS de Santiago y Bogotá, y red OSM de cada zona, a data/raw/ (no se versiona)
bash scripts/fetch_raw.sh santa-lucia # solo una zona y su GTFS
npm run data                          # arma public/data/ para todas las zonas con datos en data/raw/
```

Las líneas de Metro de Santiago (número, color oficial, trazado y estaciones con sus líneas) salen del mismo GTFS con `python3 -I scripts/build_metro.py --raw ../../data/raw --out public/data`, que escribe `metro.json` en cada zona. El mismo script guarda el horario de un martes por línea y sentido (`trains`), recortado a las estaciones de la zona y una más a cada lado: con la capa Metro encendida, los trenes corren según ese horario, aceleran y frenan entre estaciones, esperan en cada andén lo que dice el GTFS y pasan de largo donde la ruta expresa no para (`src/map/trains.ts`).

Los cruces con semáforo salen de OSM (`highway=traffic_signals`, descargados por `fetch_raw.sh`). OSM marca un semáforo por acceso, así que `python3 -I scripts/build_signals.py --raw ../../data/raw --out public/data` junta los que están a menos de 35 m en un cruce y escribe `signals.json`.

Las fuentes de autos (estacionamientos, comercio, colegios, industrias y edificios grandes) también salen de OSM: `python3 -I scripts/build_sources.py --raw ../../data/raw --out public/data` estima los autos por hora que mueve cada recinto en su punta a partir de su superficie, sus pisos y su tipo (en un estacionamiento, de sus cupos), ubica su portón en la calle más cercana y escribe `sources.json`. Las tasas por tipo son supuestos de trabajo.

El tránsito de autos lo arma `scripts/build_demo_data.py` a partir de los conteos de los IMIV aprobados (`data/imiv/`, ver `apps/imiv`). Suma los vehículos contados en día laboral por hora y por acceso, deja las horas casi completas y promedia entre días; `accesos_<zona>.csv` dice a qué tramo de la red entra cada acceso. En un tramo medido, el flujo de las horas contadas es el conteo y el resto del día sigue la demanda estimada, escalada a la misma proporción. Los tramos sin conteo usan la demanda estimada (punta mañana hacia el polo de empleo de la zona y punta tarde de vuelta) multiplicada por la mediana de la razón entre conteo y estimación de su tipo de calle, con un tope arriba y abajo. Un tipo de calle con muy pocos tramos medidos usa la razón general, el volumen contado sobre el estimado de todos los tramos medidos, para que uno o dos conteos no fijen el flujo de todo el tipo. `meta.json` anota en `calibration` el factor de cada tipo y si es propio o general. Cada zona elige su método en `calibracion` de `scripts/areas.json`; sin esa clave usa la mediana por tipo de calle con piso 0,30. El método `osm` ajusta una regresión ridge sobre el log de la razón con el tipo de calle, las pistas, la velocidad máxima y el sentido único de cada tramo, y `meta.json` anota sus coeficientes y el factor mediano por tipo:

- Conchalí y Santa Lucía usan `osm` con piso 0,25: con piso 0,30 la mediana por tipo deja casi todos los tipos en el piso y sobrestima los estudios que se dejan fuera del ajuste.
- El Cortijo usa la mediana por tipo con piso 0,30: el ajuste `osm` sube su volumen sin conteo y rompe la validación del tiempo de viaje de los buses.

La velocidad sale de una curva BPR. Una zona sin conteos, como la Av. Caracas, queda solo con la demanda estimada. `meta.json` describe la fuente en `sources.traffic` y lista los cruces medidos en `measured_points`. La red, los edificios, los recorridos de buses, sus frecuencias y los paraderos son reales: OSM, GTFS DTPM de noviembre 2026 en Santiago y GTFS TransMilenio de octubre 2026 en Bogotá, donde las frecuencias salen de `stop_times`. En Bogotá la línea punteada es el eje de la Línea 1 del Metro, en obras sobre la Caracas (de Croma, `data/bogota_metro_l1.geojson`). Los escenarios y el proyecto dibujado solo funcionan en Conchalí, porque el modelo usa esa red.

### Informes de mitigación (IMIV)

```bash
npm run data:imiv
```

`scripts/build_imiv.py` lee `data/imiv/catalogo.csv` y los CSV de cada zona descargada (`informes_`, `impacto_`, `razones_`, `saturacion_`, `modelo_vs_observado_`, `conteos_` y `cruces_<zona>.csv`, ver `apps/imiv`). Completa lo que esos CSV dejan vacío con la lectura asistida de `data/imiv/asistido/` (ver «Lectura asistida» en `apps/imiv/README.md`) y le suma a cada estudio aprobado sus medidas de mitigación comprometidas (`asistido/modelo_medidas_<zona>.csv`). Escribe en `public/data/imiv/`:

- `index.json`: todos los estudios del catálogo con su ubicación (el punto del terreno que imprime el informe o, si no lo trae, el del catálogo; `fuente_punto` dice cuál), dictamen, autos en punta tarde, superficie, qué datos se leyeron, el grupo que junta las versiones de un mismo proyecto y `origen`. El mapa lo carga al partir.
- `<id>.json`: el detalle de cada estudio con datos leídos (impacto, razones de rechazo, arcos saturados, calibración del modelo, cruces con su hora punta, medidas comprometidas y `origen`). Se carga al abrir su ficha: la pestaña «Medidas» las lista y el mapa marca con un rombo las que tienen punto.

Un dato que el informe no trae queda en `null`. La capa IMIV del mapa y la sección «Situación base de tu IMIV» necesitan estos archivos; sin `index.json` no aparecen.

`origen` lista lo que vino de la lectura asistida, con el valor `"asistido"`; lo que no aparece viene de la lectura determinista, y un objeto vacío indica que todo es determinista:

- En el detalle, las claves son campos (`superficie_m2`, `usos`, `veh_h_pm`, `veh_h_md`, `veh_h_pt`, `veh_h_sab`, `impacto_max_pct`, `impacto_max_periodo`, `impacto_max_corte`, `arcos_no_cumplen`, `resolucion`, `resolucion_numero`, `resolucion_fecha`) o tablas (`impacto`, `razones`, `saturacion`, `medidas`). Las medidas solo existen por la lectura asistida. La lectura asistida solo llena tablas vacías, así que todas las filas de una tabla asistida son asistidas.
- En el índice, las claves son `veh_h_pt`, `superficie_m2`, `resolucion`, `tipologia` (cuando sale de los usos asistidos) y `tiene.<dato>`, para una disponibilidad que existe solo gracias a la lectura asistida.
- `fuentes` suma al final los PDF que citan las verificaciones de los datos asistidos. `estado` sigue siendo el de la lectura determinista.

La interfaz marca con «Lectura asistida» cada cifra, tabla o fila cuyo `origen` es `"asistido"`.

### Contrato para el modelo

Para conectar un modelo (por ejemplo `apps/model` con SUMO o UXsim), basta con que escriba `network.json` con este formato. El mapa no necesita saber cómo se calculó.

```jsonc
{
  "bin_s": 900,                     // duración de cada intervalo, en segundos
  "segments": [
    {
      "id": "238960724-fwd",        // único; recomendado: id OSM + sentido
      "osm_id": 238960724,
      "name": "Avenida Apoquindo",
      "cls": "primary",             // motorway, trunk, primary, secondary, tertiary, residential, unclassified, link
      "dir": "fwd",                 // fwd o bwd respecto del dibujo OSM
      "oneway": false,              // false: el mapa lo dibuja desplazado a la derecha del sentido
      "lanes": 3,                   // pistas en este sentido
      "vf": 50,                     // velocidad de flujo libre, km/h
      "coords": [-70.59, -33.41, ...], // lon, lat alternados, en el sentido de circulación
      "speed": [48.9, ...],         // km/h por intervalo (86400 / bin_s valores)
      "flow": [120, ...]            // vehículos por hora por intervalo, total del sentido
    }
  ]
}
```

`flow` es la demanda de la simulación: de ahí sale cuántos autos entran, por dónde y cómo se reparten en cada cruce (ver [Simulación](#simulación)). `speed` pinta la velocidad de cada calle; en las zonas con conteos el mapa la recalcula a partir de `flow`. Un escenario «con medida» es otro `network.json` con los mismos `id`.

Los otros archivos:

| Archivo | Qué trae |
|---|---|
| `meta.json` | Área, centro e intervalos. La cinta del día se calcula en el mapa a partir de la red (`dayProfile` en `data.ts`) |
| `buses.json` | Trazados GTFS recortados al área, con buses por hora en cada intervalo (`bph`) |
| `stops.json` | Paraderos y estaciones de Metro del área |
| `sources.json` | Recintos por donde entran y salen autos, con su tipo, su portón y sus autos por hora en la punta |
| `base.json` | Edificios (con pisos), áreas verdes, agua y calles menores para el mapa base |

## Estructura

```
src/
  data.ts          carga y prepara los datos (proyección, pistas, flujos)
  geo.ts           Mercator, líneas desplazadas y búsqueda sobre polilíneas
  scale.ts         paleta y escala de velocidad
  project.ts       pedido y respuesta del modelo para el proyecto dibujado
  imiv.ts          índice y fichas de los IMIV, búsqueda por radio y situación base
  works.ts         obras del proyecto: semáforos y calles nuevas, y cómo se suman a la red
  useWorks.ts      estado de las obras y de la herramienta para marcarlas en el mapa
  access.ts        entrada y salida de autos marcadas en el terreno: qué clic sirve, el pedido al modelo y lo que dice el panel
  useAccess.ts     estado de la entrada y la salida y de la herramienta para marcarlas en el mapa
  sim/micro.ts     simulación de agentes: una ecuación por auto o bus, integrada con Euler
  sim/network.ts   red de la simulación: cruces, semáforos, fuentes y demanda de cada intervalo
  sim/transit.ts   recorridos de bus y paraderos calzados sobre la red
  sim/trips.ts     viajes del proyecto: portón de entrada y de salida, rutas de llegada y de salida
  sim/stream.ts    curvas de velocidad y flujo de cada tramo, e interpolación entre intervalos
  sim/clock.ts     reloj del día (reproducir, pausar, velocidad)
  map/render.ts    dibujo en canvas: mapa base, velocidad, vehículos, etiquetas
  map/MapCanvas.tsx  zoom con d3-zoom, capas y selección
  movilidad.ts     tipos de los indicadores de movilidad y su paso al mapa (colas por tramo, demora por recorrido)
  map/imiv.ts      pines de los IMIV, radio de búsqueda, y cruces y medidas del estudio abierto
  ui/              paneles: capas, cinta del día, inspector y leyenda
  ui/WorksPanel.tsx  accesos y obras del proyecto: botones para marcar la entrada y la salida y agregar semáforos y calles, y la lista de lo ya puesto
  ui/movilidad/    sección Movilidad de la evaluación: tarjetas, detalle de cada indicador y leyenda de sus capas
  ui/ImivSection.tsx  situación base de tu IMIV: informes cercanos, «Sumar», tasas y observaciones de la SEREMITT
  ui/ImivDossier.tsx  ficha de un informe: cifras, pronóstico, conteos, modelo y resolución
  ui/AssistedMark.tsx  marca «Lectura asistida» con su explicación, para los datos asistidos
```

El mapa usa cuatro canvas superpuestos para no redibujar todo en cada cuadro: el mapa base cambia solo con el zoom, la velocidad por calle cada 15 minutos simulados y los vehículos en cada cuadro.
