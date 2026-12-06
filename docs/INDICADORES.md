# Indicadores de movilidad

Qué calcula cada indicador de la sección «Movilidad» de la evaluación, con qué datos del modelo y de dónde sale cada valor externo. El código está en [apps/model/indicadores/](../apps/model/indicadores/).

## De dónde salen los datos

El modelo rápido entrega, por tramo y cada 15 minutos, sin y con proyecto:

- la demanda sobre la capacidad (grado de saturación);
- el flujo y la velocidad;
- los autos del proyecto.

Los indicadores solo suman y comparan esas series; no cambian la simulación. Con el mismo proyecto dan siempre el mismo resultado, porque el modelo no tiene pasos aleatorios. El modelo y sus límites están en [apps/model/README.md](../apps/model/README.md).

Δt es la duración de un intervalo (15 minutos = 0,25 h).

## Calles locales con autos del proyecto (`desvio_local`)

| | |
|---|---|
| Cálculo | Autos al día en un tramo = Σ (autos por hora del proyecto en cada intervalo × Δt). Para cada calle local se reporta su tramo más cargado, con los autos al día de hoy y los que suma el proyecto. |
| Reparto por tipo de calle | Parte de los autos-km del proyecto en autopistas y enlaces, vías troncales y expresas, colectoras y de servicio, y calles locales. El barrido de tamaños y accesos lo calcula para cada acceso. |
| Datos | Autos del proyecto por tramo, del modelo. Tránsito de hoy, de `network.json`: medido en los tramos con conteo y estimado por tipo de calle en el resto. |
| Práctica de referencia | Es la lógica de un estudio de impacto vial: los viajes del proyecto se suman sobre el tránsito contado y se asignan a sus rutas. Así lo hacen el IMIV básico e intermedio y los estudios que usan las tasas del ITE. |
| Límites | Solo los autos del proyecto eligen ruta. El tránsito de hoy no se desvía por la congestión nueva, así que el indicador responde «por dónde van los autos del proyecto», no «cuántos conductores de hoy se pasan a calles locales». Eso pide una asignación de equilibrio de todo el tránsito, como la de SATURN en un IMIV mayor. Además, los viajes internos del proyecto (la parte no externa de `DISTRIBUCION` en `simular.py`) empiezan o terminan en nodos de calles locales o de servicio, así que una parte del recorrido por calles locales viene de cómo el modelo reparte orígenes y destinos. |

## Colas por sobredemanda (`colas`)

| | |
|---|---|
| Cálculo | Análisis determinístico de llegadas y salidas acumuladas: Qₜ = máx(0, Qₜ₋₁ + (Dₜ − C) × Δt), donde D es la demanda en autos por hora y C la capacidad del tramo. Largo de la cola = Q × metros por auto ÷ pistas. La cola pasa al cruce anterior si es más larga que la última cuadra del tramo. |
| Datos | Demanda y capacidad por tramo, del modelo. La última cuadra es el arco del grafo que termina donde termina el tramo. |
| Valores externos | Metros por auto detenido: Highway Capacity Manual (HCM). |
| Práctica de referencia | Es el análisis de colas determinístico de los textos de flujo vehicular (diagrama de llegadas y salidas acumuladas). Los IMIV reportan además la cola de cada semáforo con TRANSYT. |
| Límites | El modelo no tiene semáforos: falta la cola que forma cada luz roja, así que el resultado es un piso. La curva de velocidad del modelo ya baja la velocidad cuando la demanda pasa la capacidad; la cola se calcula aparte y no vuelve a la simulación. La posición de la cola dentro de la cuadra es aproximada. |

## Demora de los que ya circulan (`demora`)

| | |
|---|---|
| Autos | Veh·h = Σ (flujo de hoy × Δt × largo × (1/velocidad con proyecto − 1/velocidad de hoy)), en los tramos que cambian. Es la misma base que el costo social del art. 3.6.10 del DS 30: el tránsito de hoy con las velocidades con proyecto. No incluye el tiempo de viaje de los autos del proyecto. |
| Buses | Cada recorrido del GTFS se empareja con los tramos que recorre: un punto cada pocos metros del trazado se asigna al tramo más cercano en el mismo sentido, dentro de una tolerancia. Bus·h = Σ (buses por hora × Δt × demora de un bus en ese intervalo). La demora de un bus es la de un auto en los mismos tramos. |
| Personas y pesos | Personas·h = veh·h × personas por auto + bus·h × pasajeros por bus. Quien mira fija las dos ocupaciones en el panel. Pesos = personas·h × valor social del tiempo. |
| Mapa | El modelo entrega los veh·h y bus·h de cada tramo. El panel los pasa a personas·h con la misma ocupación y marca como focos las calles que más pierden, hasta cubrir la parte del total que fija `PARTE_FOCOS` en `apps/front/src/movilidad.ts`. |
| Valores externos | Valor social del tiempo urbano: MDSF, precios sociales vigentes. Ocupación: no hay un valor oficial urbano publicado. La referencia a cargar es la Encuesta Origen Destino de Santiago 2012 de SECTRA, que la Dipres cita como fuente de la ocupación de autos. |
| Práctica de referencia | La evaluación social de proyectos de transporte del MDSF valora el tiempo por persona y por modo. Los modelos de asignación cargan los buses como flujo fijo que avanza a la velocidad del tramo. |
| Límites | No considera pistas solo bus ni tiempo en paraderos: un bus en una pista exclusiva aparece demorado como un auto. |

## Duración de la congestión (`duracion`)

| | |
|---|---|
| Cálculo | Horas sobre el tope = número de intervalos con demanda sobre capacidad mayor que el tope × Δt, sin y con proyecto. Se muestran los tramos que más horas suman. |
| Valores externos | El tope es la saturación máxima del art. 3.6.11 del DS 30, la misma del criterio de cumplimiento (`criterios` en `data/normativa/cl.json`). |
| Uso | Es descriptivo: muestra si la punta se alarga fuera de los períodos que mide el IMIV. No es un criterio de cumplimiento. |

## Valores externos

Cada valor vive con su fuente en [parametros.py](../apps/model/indicadores/parametros.py), salvo el valor del tiempo, que depende del país y está en [data/normativa/cl.json](../data/normativa/cl.json). El resultado del modelo los devuelve para que el panel los muestre.

| Valor | Fuente |
|---|---|
| Valor social del tiempo urbano | MDSF, precios sociales |
| Metros por auto detenido en cola | Highway Capacity Manual |
| Tope de saturación | DS 30/2017 MTT, art. 3.6.11 |
| Personas por auto y pasajeros por bus | Sin fuente oficial urbana; los fija quien mira |

## Límites del modelo que afectan a todos

- La curva de velocidad (BPR) usa constantes propias del modelo, sin calibrar contra velocidades medidas.
- No hay intersecciones ni programación de semáforos.
- El tránsito de hoy en las calles sin conteo se estima por tipo de calle.

Por eso los cambios entre sin y con proyecto son más confiables que los valores absolutos.

## Agregar un indicador

1. Crea un módulo en `apps/model/indicadores/` con una `CLAVE` y una función `calcular(contexto)` que devuelva un diccionario serializable a JSON.
2. Súmalo a `INDICADORES` en `apps/model/indicadores/__init__.py`. El resultado aparece en `movilidad.<CLAVE>` de `POST /api/proyecto`.
3. Agrega su tipo en `apps/front/src/movilidad.ts` y su vista en `apps/front/src/ui/movilidad/`.
4. Documenta aquí su cálculo, sus datos, sus fuentes y sus límites.
