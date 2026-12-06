# Modelo rápido de escenarios

Simula una especificación de problema (ver [docs/GENERALIZACION.md](../../docs/GENERALIZACION.md)) sobre la red del front y calcula los indicadores del IMIV. Cumple el contrato `simular(especificación) → network.json + métricas`, así que un modelo más fino, por ejemplo con UXsim, puede reemplazarlo sin cambiar el front ni los agentes.

Solo usa la biblioteca estándar de Python. En Conchalí, el servidor también lee `data/raw/conchali/osm_base.json`, que no se versiona.

Cómo encaja con los datos y el mapa está en [docs/MODELO.md](../../docs/MODELO.md); por qué el modelo es así, en [docs/DECISIONES_MODELO.md](../../docs/DECISIONES_MODELO.md); y cuánto se acerca a lo observado, en [docs/VALIDACION_MODELO.md](../../docs/VALIDACION_MODELO.md).

## Correr

```bash
cd apps/model
python3 correr.py escenarios/el_cortijo.json
```

Escribe en `apps/front/public/data/`:

- `scenarios.json`: los escenarios, con sus intervenciones, sus accesos, sus indicadores por período y el área de influencia.
- `scenarios/<id>/network.json`: solo los tramos que cambian respecto de `network.json`, con `speed`, `flow`, `lanes`, `added` (autos del mall por hora), `demand` (autos por hora que entran al tramo), `capacity` y `queue_veh` (autos en cola) cada 15 minutos.

## Simular un proyecto dibujado

```bash
bash apps/front/scripts/fetch_raw.sh conchali   # una vez: baja data/raw/conchali/
python3 apps/model/servidor.py
```

Levanta `http://127.0.0.1:8765`; el front lo usa a través del proxy `/api` de Vite. Para usar otro puerto, pásalo con `--puerto` y dale la misma URL al front en `INERCIA_MODEL_URL`:

```bash
python3 apps/model/servidor.py --puerto 8790
INERCIA_MODEL_URL=http://127.0.0.1:8790 npm run dev   # en apps/front
```

- `GET /api/tipologias`: el catálogo de tipos de proyecto de `tipologias.json`, con características, tasas, perfil horario, permisos y KPIs, más los `criterios` y `periodos` del país de la zona.
- `GET /api/base?area=<zona>`: las series sin proyecto de cada tramo, con que el mapa dibuja los autos: `demand` (autos por hora que entran en cada bin), `capacity` y `queue_veh` (autos en cola a la mitad de cada bin, con la del rojo), las mismas claves que trae cada tramo de la capa de `/api/proyecto`. Responde 404 si el modelo simula otra zona.
- `POST /api/proyecto` con `{tipo, poligono: [[lon, lat], …], caracteristicas: {superficie_m2, estacionamientos, acceso}, horizonte}`: simula el proyecto en uno a tres segundos. `horizonte` es el año de evaluación (por defecto, el año de la red); la respuesta lo devuelve en `horizonte` con la tasa de crecimiento usada. Devuelve los indicadores, los permisos con la categoría del IMIV calculada, los KPIs del tipo, las calles cercanas para el acceso y la capa del mapa con el mismo formato que `scenarios/<id>/network.json`.

  La respuesta trae también `movilidad`: autos del proyecto en calles locales, colas, demora de autos y buses, y duración de la congestión. Cómo se calcula cada uno y de dónde salen sus valores está en [docs/INDICADORES.md](../../docs/INDICADORES.md); el código, en `indicadores/`.

  Con `obras_dibujadas`, el proyecto trae semáforos, calles y cierres marcados en el mapa: `{semaforos: [{id, lon, lat}], calles: [{id, puntos: [[lon, lat], …]}], cierres: [{id, puntos}]}`, con un máximo de 12 semáforos, 6 calles y 6 cierres.

  - **Semáforo.** Toma las calles que llegan a menos de 30 m del punto, sin autopistas ni enlaces, y les da un plan de 90 s y dos fases: la principal (la de mayor jerarquía y, a igual jerarquía, la de más demanda) en una y las que cruzan en la otra. Los 80 s de verde útil se reparten según la mayor demanda por pista de cada fase, con al menos 35 % del ciclo para cada una. Un tramo que ya tiene semáforo conserva su plan, y un semáforo que no queda sobre una calle no cambia nada.
  - **Calle nueva.** Entra a una copia de la red como dos tramos locales, uno por sentido, de una pista, 30 km/h y 130 autos por hora en la punta con el perfil del día de la red. Cada extremo se une al cruce más cercano de la calle que toca, a 15 m o menos; el modelo no corta los tramos de hoy. Una calle que no llega a dos cruces distintos no entra. Puede servir de acceso y de origen o destino de viajes.
  - **Cierre.** Cierra los tramos paralelos al trazado cuyo punto medio queda a menos de 15 m de él. El tránsito de hoy de cada tramo cerrado toma los caminos más rápidos entre sus extremos, en cuatro partes, hasta llenar los desvíos al 100 % de su capacidad; el resto son viajes suprimidos. En el costo social, todo el tránsito de hoy del tramo cerrado cuenta con el tiempo promedio de sus desvíos.

  La respuesta agrega `obras_dibujadas`, con lo que hizo cada obra: por semáforo, la calle `principal` (`null` si no quedó sobre una calle), las que `cruzan`, el ciclo y los verdes; por calle, si quedó `unida` y los autos del proyecto que la usan en la punta (`veh_h_punta`); por tramo cerrado, los autos que desvía, si tiene desvío y los viajes suprimidos en la punta y en el día. Cada tramo de la capa del mapa trae `cap_pct`, el cambio de capacidad de las obras del optimizador en porcentaje. `/api/barrido` y `/api/optimizar` no leen las obras dibujadas.

  Con `accesos_marcados`, la entrada y la salida de autos van donde se marcaron en el terreno: `{entrada: {lon, lat}, salida: {lon, lat}}`, con una de las dos o con ambas.

  - **Calle de cada acceso.** Cada punto toma la calle más cercana a 80 m o menos, sin autopistas ni enlaces; puede ser una calle nueva de `obras_dibujadas`. En una calle de dos sentidos toma el sentido que deja el terreno a su derecha, que es por donde un auto entra y sale sin cruzar la calle.
  - **Viajes.** Los que llegan se asignan hasta el cruce donde empieza el tramo de la entrada y lo cargan; los que salen cargan el tramo de la salida y siguen desde el cruce donde termina. Sin accesos marcados, los viajes usan el acceso por defecto (punto 8 de «Cómo simula»).
  - **Lo que no se marca.** Un lado sin marcar, o marcado lejos de toda calle, usa la calle del otro. Si ninguno queda junto a una calle, el modelo usa el acceso de `caracteristicas`, como si no se hubiera marcado nada.

  La respuesta agrega `accesos_marcados`: `entrada` y `salida`, cada una con su `punto` sobre la calle, la `calle`, el `tramo`, los autos del proyecto que pasan por ahí en su hora más cargada (`veh_h_punta`) y la saturación del tramo en los períodos del proyecto, hoy y con proyecto (`saturacion_pct`); y `sin_calle`, con los lados marcados lejos de toda calle. `accesos` pasa a ser los puntos de esas calles y `caracteristicas.acceso`, la calle de la entrada. `/api/barrido` y `/api/optimizar` no leen los accesos marcados: prueban el acceso por nombre de calle.

- `POST /api/barrido` con el mismo cuerpo: simula seis tamaños (de 25 % a 150 % de la superficie) con las tres calles de acceso más cercanas, en paralelo, en menos de un segundo. Devuelve por combinación los autos en la punta, el peor costo social, los tramos sobre el tope, la parte por calles locales y el reparto de autos-km por tipo de calle. Mantiene la proporción de estacionamientos.

Lo que falta en `caracteristicas` sale del terreno: superficie construida = terreno × constructibilidad del tipo, y estacionamientos según la superficie. Si hay menos estacionamientos que esa referencia, los viajes en auto bajan con elasticidad 0,5 (supuesto).

### Situación base

El DS 30, art. 3.4.1, pide que la situación base del IMIV incluya los proyectos cercanos ya aprobados. `POST /api/proyecto` acepta `situacion_base`, una lista de proyectos aprobados con `{id, nombre, lon, lat, veh_h_punta, tipo}`. Cada uno entra como un generador en su propio sitio, con acceso por la calle con nombre más cercana que no sea autopista y el perfil horario de su `tipo` (el del mall si el tipo no existe).

La respuesta agrega `situacion_base` con los proyectos y su acceso, y por cada período del proyecto dibujado el costo social y los tramos que no cumplen el criterio del 85 % en tres comparaciones:

| Comparación | Escenario | Contra |
|---|---|---|
| `solo_proyecto` | Proyecto dibujado | Red de hoy |
| `sobre_base` | Aprobados y proyecto dibujado | Aprobados (la comparación del DS 30) |
| `acumulado` | Aprobados y proyecto dibujado | Red de hoy |

Las tres se miden en el área de influencia del proyecto dibujado. Agrega dos simulaciones: la de los aprobados y la del proyecto dibujado sobre ella. Sin `situacion_base`, la respuesta no cambia.

## Cómo simula

```
network.json + signal_plan.json ──► Red: tramos, planes de semáforo, demanda de hoy × crecimiento al horizonte
   (+ transit.json, growth.json)          │  física por tramo y derrame de colas = situación sin proyecto
                                          ▼
pedido ──► generadores, obras ──► Escenario: asignación de los viajes del proyecto, desvíos de cierres,
                                          │  física y derrame con la demanda nueva
                                          ▼
                       métricas (costo social, regla del 85 %, veredicto) e indicadores de movilidad
```

1. **Red:** arma un grafo dirigido con los tramos de `network.json`, cortándolos donde se cruzan.
2. **Semáforos:** cada zona trae `signal_plan.json` junto a su `network.json`, con el ciclo y el verde con que la simulación del mapa descarga cada tramo que termina en un semáforo. Lo escribe `npm run data:signals` en `apps/front` (`scripts/exportSignalPlans.mjs`) y hay que volver a correrlo cuando cambian la red o `signals.json`. Un tramo que llega al mismo cruce sin plan propio toma el de la línea de detención más cercana: el mismo verde si es la misma calle y el que deja la otra calle si la cruza. Sin el archivo, ningún tramo tiene semáforo.
3. **Capacidad:** con semáforo, 1.700 autos por hora de verde y pista por la parte verde del ciclo; sin semáforo, la capacidad por pista de su clase.
4. **Demanda de hoy y horizonte:** es el flujo de `network.json`, que sale de conteos de IMIV aprobados. Para evaluar en otro año, crece con la tasa del método IMIV del perfil del país (`crecimiento_horizonte` en `data/normativa/cl.json`). Esa tasa es una regla de evaluación, no el crecimiento real de la zona; si la zona trae `growth.json`, crece con la tasa medida que trae ese archivo (ver «Entradas opcionales»).
5. **Física por tramo,** cada 15 minutos: demora uniforme de Webster en los tramos con semáforo, demora aleatoria y de sobresaturación del HCM (Akçelik), y una cola determinística que pasa de un intervalo al siguiente. El tiempo de viaje es el tiempo libre más esa demora, sin piso de velocidad.
6. **Almacenamiento y derrame:** en un tramo caben largo × pistas / 7,5 m autos detenidos. La cola que sobra sigue por la misma calle hacia atrás, o se reparte entre los tramos que llegan según su flujo, hasta 8 tramos. Los autos retenidos ocupan una pista del tramo que los recibe y bajan su capacidad para el resto del tránsito.
7. **Viajes del proyecto:** superficie × tasa × perfil horario. Se reparten entre entradas a la red por punto cardinal (70 %) y calles de la comuna (30 %); los viajes internos salen y llegan por la calle colectora o arterial más cercana a su zona.
   - La tasa sale del DS 30 (art. 1.2.3, las tablas que nombra `tasas_viajes` en `data/normativa/cl.json`) en los tipos que traen `ds30` en `tipologias.json`: es la del período más crítico, entrada más salida, la misma que usa el SEIM para fijar la categoría. `m2_por_unidad` pasa la superficie a la unidad del cuadro (100 m², estudiante o vivienda) y su supuesto aparece en la lista de supuestos. El perfil horario y la parte que entra en cada hora del colegio y la vivienda siguen las mismas tablas (`fuente_perfil`).
   - `python3 apps/model/validar_tasas.py [--asistido data/imiv/asistido]` compara esas tasas con los flujos inducidos que declaran los IMIV de `data/imiv/`, para los informes con un uso que ocupa al menos el 90 % de la superficie.
8. **Acceso:** por defecto, la calle terciaria o mayor más cercana al terreno, a menos de 350 m; si no hay, la calle con nombre más cercana. En una avenida de calzadas separadas, el acceso conecta con las dos. Con `accesos_marcados`, la entrada y la salida marcadas reemplazan esta regla.
9. **Asignación:** se asignan por el camino más rápido en cuatro incrementos por hora, recalculando los tiempos entre incrementos. Cada minuto en una calle local cuenta como 3, salvo a menos de 300 m del acceso, sea el por defecto o el marcado.
10. **Indicadores:** se calculan en el área de influencia, que son los tramos por donde pasan al menos 30 autos del proyecto por hora en algún período (menos en proyectos chicos), los tramos cerrados y sus desvíos, dentro de 1,5 km.

| Indicador | Cómo se calcula |
|---|---|
| `costo_social_delta_pct` | Tiempo de viaje de los autos de hoy con proyecto contra sin proyecto (art. 3.6.10), con la demora completa en cola. Sin combustible |
| `tramo_dominante`, `un_tramo_domina` | El tramo que lleva la mayor parte del aumento del costo, y si pasa del 50 % |
| `arcos_sobre_85` | Tramos donde el proyecto pone al menos el 5 % del flujo y sube la saturación más de la tolerancia, y que quedan sobre el 85 % (`nuevo`, o `ya_saturado` si ya lo estaban), según el art. 3.6.11 |
| `arcos_limite` | Los mismos, pero a menos de 2 puntos del 85 %: se informan y no deciden solos |
| `veredicto` (en `metricas`) | `no cumple` si algún período no cumple, `en el límite` si cumple con arcos en el límite, y si no `cumple` |
| `costo_comparable_imp` | Falso bajo 300 autos en la hora punta: ahí el costo del modelo no se compara con el IMP de un IMIV |
| `calles_proyecto` | Las 10 calles con más autos del proyecto y el aumento de saturación de sus tramos |
| `pct_local` | Parte de los autos-km del proyecto que pasa por calles locales |
| `vel_corredores` | Velocidad media en Independencia y Américo Vespucio, sin la autopista |
| `categoria_imiv` | Según los autos por hora del proyecto en su hora punta |

### Entradas opcionales

`entradas/` registra archivos de la zona que el modelo usa si están junto a `network.json` (o en el directorio de `--entradas`) y que no necesita. La respuesta los lista en `entradas` y `supuestos` dice de dónde salen.

| Archivo | Qué cambia |
|---|---|
| `transit.json` | Buses del GTFS por tramo: suman autos equivalentes a la demanda de hoy, salvo la parte que ya está en los conteos, y las paradas cerca de la línea de detención bajan la capacidad (HCM) |
| `growth.json` | Crecimiento real del tránsito de la zona, y por tramo si se conoce. Reemplaza la tasa del método IMIV del país |

Las zonas de Santiago no los traen: sus conteos ya incluyen los buses, y con `transit.json` la validación contra los IMIV empeora. Para agregar una entrada, crea su módulo en `entradas/` y súmalo a `ENTRADAS`.

## Intervenciones

| `tipo` | Qué hace en el modelo |
|---|---|
| `generador` | Agrega los viajes de un proyecto con sus accesos (`calle`, `excluir_cls`). Con `sitio` (`{lon, lat}`), busca los accesos y reparte los viajes desde ese punto en vez del sitio del escenario. Con `veh_h_punta`, toma esos autos en la hora punta en vez de superficie × tasa, y `reparto_modal` no los cambia. Con `entrada` y `salida` (`{lon, lat}`), los viajes llegan por la calle frente a la primera y salen por la calle frente a la segunda |
| `editar_tramo` | Suma pistas o capacidad a tramos por `calle` y `radio_m`, o por lista de `tramos` |
| `editar_semaforo` | `en: accesos` pone un semáforo nuevo en el acceso. Con `tramos`, les da más verde y las calles que cruzan pierden la mitad de esa capacidad. Con `punto` (`{lon, lat}`), pone un semáforo nuevo de dos fases en ese cruce (ver «Semáforo» arriba) |
| `cerrar_tramo` | Cierra los `tramos` de la lista, o los que sigue un trazado `puntos`, y desvía su tránsito de hoy |
| `reparto_modal` | Multiplica los viajes en auto de los generadores con superficie y tasa por `factor_auto` |
| `restringir_paso` | Los autos del proyecto evitan las calles locales salvo cerca del acceso |

Si el escenario trae `"mitigar": true`, `mitigar.py` agrega rondas de medidas sobre los tramos que no cumplen:

- Más verde, si las calles que cruzan tienen holgura.
- Una pista más, en los enlaces.

Lo que no tiene medida posible queda anotado para justificarlo con medidas de gestión (art. 3.6.11). Esta rutina es la base del agente de mitigación.

## Optimizador (`POST /api/optimizar`)

Recibe el mismo pedido que `/api/proyecto`. Variables:

- **Calle de acceso:** las calles cercanas al terreno.
- **Estacionamientos:** cuatro niveles entre los pedidos y el mínimo legal (PRMS art. 7.1.2.9, zona D: 1 cada 75 m² útiles; útil = 80 % de lo construido, supuesto). Menos estacionamientos bajan los viajes en auto con elasticidad 0,2 (literatura: 0,1 a 0,3).
- **Semáforo nuevo en el acceso:** con o sin.
- **Obras:** a lo que no cumple, `mitigar.py` le suma reprogramación de semáforos donde las calles que cruzan tienen holgura, una pista en los enlaces y ensanche en las demás calles salvo autopistas y calles locales.

Cada obra tiene su costo en UF (`costos_obras` en `data/normativa/cl.json`, punto medio de los rangos de [NORMATIVA_ESTACIONAMIENTOS.md](../../docs/NORMATIVA_ESTACIONAMIENTOS.md)). No hay un peso que convierta estacionamientos en UF: la respuesta trae la **frontera**, la opción más barata de cada nivel de estacionamientos, y el desarrollador elige. Tarda de 5 a 10 s con el pool.

`POST /api/explicar` le pasa el resultado al agente de `apps/agent/mitigacion.py`, que lo explica con citas de la normativa.

`POST /api/redactar` le pide al agente de `apps/agent/redactor.py` la prosa del borrador del IMIV (resumen, mitigación y supuestos). Las tablas las arma el front; si el agente no responde en 45 s, el borrador queda con texto de plantilla.

## Zonas y países

`python3 apps/model/servidor.py --area <id>` simula una zona de `apps/front/public/data/areas.json`; sin `--area`, Conchalí. El modelo lee lo que necesita de la zona en su `zona.json`, y las reglas de evaluación en el perfil de su país, `data/normativa/<pais>.json`.

### Agregar una zona

1. Agrega la zona a `apps/front/scripts/areas.json` y arma sus datos con los scripts de `apps/front/scripts/` (`fetch_raw.sh <zona>` y luego `build_demo_data.py`). Quedan en `apps/front/public/data/areas/<zona>/`.
2. Escribe `zona.json` en esa carpeta. Las rutas son relativas a la raíz del repositorio.

| Campo | Qué es |
|---|---|
| `id`, `nombre` | Los mismos de `areas.json` |
| `pais` | Código ISO de dos letras; elige el perfil `data/normativa/<pais>.json` |
| `limite` | GeoJSON con el límite de la zona. Opcional |
| `poblacion` | `{habitantes, fuente}`. Opcional |
| `mapa_base` | El `osm_base.json` que baja `fetch_raw.sh`. Opcional |
| `paraderos`, `buses` | Por defecto, `stops.json` y `buses.json` de la carpeta de la zona |

3. Corre `npm run data:signals -- <zona>` en `apps/front` para escribir su `signal_plan.json`. Opcional: `factor_bus.json`, el tiempo de bus sobre el tiempo de auto por período (ver [docs/INDICADORES.md](../../docs/INDICADORES.md)); sin él, el modelo usa la mediana de las zonas de Santiago.

Sin `limite`, `poblacion` o `mapa_base` (o si el archivo no existe), un proyecto público no trae indicadores de bienestar y `supuestos` dice qué falta. Sin `limite`, `/api/donde-cabe` responde 400. El servidor lista al partir lo que queda deshabilitado.

### Agregar un país

Copia `data/normativa/cl.json` a `data/normativa/<pais>.json` y llena cada campo con su fuente:

| Campo | Qué es |
|---|---|
| `completo` | `false` mientras falte un valor: el servidor no parte y muestra «Perfil de país incompleto» con el texto de `falta` |
| `norma`, `estudio` | Nombres para los textos: la norma de evaluación y el estudio que exige (en Chile, DS 30 e IMIV) |
| `criterios` | `costo_social_max_pct`, `saturacion_max` y `tolerancia_sobre_tope` |
| `periodos` | Períodos que se evalúan, cada uno como [hora de inicio, hora de término] |
| `crecimiento_horizonte` | `tasa_anual` y `fuente` de la tasa con que el estudio de impacto lleva el tránsito al año de horizonte |
| `valor_tiempo` | `valor_h`, `moneda` y `fuente` del valor social del tiempo |
| `costos_obras` | `unidad`, `fuente` y el costo de cada obra del optimizador |
| `tasas_viajes` | `norma` y `tablas`, el archivo con las tasas de viajes |

`data/normativa/co.json` (Colombia) está incompleto, así que `--area bogota-caracas` no parte.

### Lo que sigue siendo de Chile

- Las tablas de tasas se leen con el formato de los cuadros del DS 30 (`tasas_ds30.py`), y los tipos de `tipologias.json` apuntan a esos cuadros.
- El resto de `tipologias.json`: permisos, normas de los KPIs, perfiles horarios y el mínimo de estacionamientos del PRMS.
- Las categorías del IMIV y el umbral de 20 autos por hora, en `metricas.py` y `servidor.py`.
- Los corredores de buses de `vel_corredores` (Independencia y Américo Vespucio), en `metricas.py`.
- El estándar de áreas verdes del CNDU, en `bienestar.py`.
- Los campos de la respuesta que nombran la unidad chilena: `valor_tiempo_clp_h`, `costos_uf` y `costo_uf`.

## Límites conocidos

- **El tránsito de hoy sale de conteos de IMIV aprobados de Conchalí** en los tramos medidos; el resto se escala por tipo de calle con esos conteos (`apps/front/scripts/build_demo_data.py`). En `data/imiv/modelo_vs_observado_conchali.csv`, el 82 % de los 1.787 movimientos queda con GEH < 5 (la meta habitual es 85 %). La validación fuera de muestra, con conteos dejados fuera, tiempos de bus de bip! y veredictos de IMIV, está en [docs/VALIDACION_MODELO.md](../../docs/VALIDACION_MODELO.md).
- Solo hay perfil de día laboral; el fin de semana está postergado (ver `docs/IMIV.md`, pendientes).

### Cómo calibrar la base (revisión de métodos, 5-12-2026)

Revisamos la literatura y las herramientas para el punto 1 del plan. Lo que cambia:

- **No calibrar el volumen de autos con la velocidad de los buses invirtiendo la BPR.** Con tránsito liviano la curva es plana: a media capacidad el tiempo de viaje sube menos de 1 %, menos que el ruido de las lecturas de buses. Y en arterias con semáforos la demora está en los cruces, no en el tramo. La velocidad no identifica el volumen fuera de la punta.
- **Calibrar el volumen con los conteos de `data/imiv/conteos_conchali.csv`.** Son volúmenes reales por movimiento cada 15 minutos. Los más cercanos a El Cortijo: Independencia / Vespucio / Gral. San Martín y caleteras de Ruta 5 (2012), y Av. Pdte. Eduardo Frei (abril y mayo de 2024). Ajustar un factor de demanda por zona hasta reproducirlos en esos cruces.
- **Calibrar la velocidad de punta con un proveedor de mapas**, pidiendo un martes a jueves futuro en hora punta (ver [FUENTES.md](../../docs/FUENTES.md#43-velocidad-de-autos-en-vivo)).
- **Dejar los buses de Croma como validación en vivo, no como línea base.** Indicador: error porcentual medio entre el tiempo de bus que predice el modelo entre dos paraderos y el observado. El estadístico GEH no aplica, porque pide volúmenes por hora.
- **Ajuste en vivo:** un solo factor de demanda, suavizado en cada lectura. No recalibrar la matriz completa: los métodos que lo hacen (SPSA y similares) necesitan conteos de autos en línea.
- **Relación bus-auto:** no hay un coeficiente transferible. El estudio clásico (Bertini y Tantiyanugulchai, 2004, TRR 1870) midió una sola avenida de Portland. Si se usa, hay que ajustarlo aquí contra el proveedor de mapas. Cortés et al. (2011) mide velocidad comercial de buses de Transantiago, no su relación con los autos.
- **Demora en cruces:** Webster (1958) sirve hasta cerca de 90 % de saturación; sobre eso diverge y hay que usar el término dependiente del tiempo (HCM o Akçelik).
- **Si se reemplaza el modelo por UXsim** (1.15.1, `pip install uxsim`): su importador de OpenStreetMap está marcado como experimental y no trae semáforos. Conviene armar la red con el `network.json` propio. SUMO 1.29 es el respaldo más reconocido, pero cada corrida toma minutos.
- Los planes de semáforo son los que arma la simulación del mapa (dos grupos por cruce, verde según el flujo), no los programas de la UOCT. Los cruces sin semáforo no tienen demora por ceder el paso.
- Solo los autos del proyecto y los desviados por un cierre eligen ruta; el tránsito de hoy no cambia de ruta por la congestión nueva.
