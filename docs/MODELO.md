# El modelo de tránsito

Cómo se arma el gemelo: de qué datos parte, qué archivos deja en cada zona, qué calcula el servidor del modelo y qué dibuja el mapa. El detalle de cada paso del cálculo y de su API está en [apps/model/README.md](../apps/model/README.md); los indicadores, en [INDICADORES.md](INDICADORES.md); por qué el modelo es así, en [DECISIONES_MODELO.md](DECISIONES_MODELO.md); y cuánto se acerca a lo observado, en [VALIDACION_MODELO.md](VALIDACION_MODELO.md).

## Para qué sirve

El modelo responde lo que pregunta un IMIV: cuánto empeora el tránsito con un proyecto y si cumple las reglas del país. Recibe un terreno dibujado, su tipo y sus características, simula el día sin y con proyecto en uno o dos segundos y devuelve los indicadores, el veredicto y la capa del mapa. Es determinístico: el mismo pedido da siempre el mismo resultado, y un revisor puede rehacer cada número con las fórmulas del manual.

## Flujo de datos

```
fuentes                         scripts de apps/front            archivos de la zona
───────                         ─────────────────────            ───────────────────
OSM (calles, semáforos) ──┐     fetch_raw.sh                     network.json
GTFS DTPM ────────────────┼──►  build_demo_data.py         ──►   stops.json, buses.json
conteos IMIV (data/imiv/) ┘     build_signals.py                 signals.json
                                exportSignalPlans.mjs       ──►  signal_plan.json
etapas bip! (DTPM) ───────────  análisis de tiempos de bus  ──►  factor_bus.json
                                (a mano, ver validación)         zona.json
                                                                      │
                                    data/normativa/<pais>.json ───────┤
                                    apps/model/tipologias.json ───────┤
                                                                      ▼
                                                        apps/model/servidor.py
                                                                      │  GET /api/base, POST /api/proyecto
                                                                      ▼
                                          indicadores, veredicto y capa del mapa
                                                                      │
                                                                      ▼
                                                        apps/front (panel y mapa)
```

Conchalí guarda sus archivos en `apps/front/public/data/`; las otras zonas, en `apps/front/public/data/areas/<zona>/`. `areas.json` dice qué carpeta corresponde a cada zona.

## Fuentes

| Fuente | Qué aporta | Dónde entra |
|---|---|---|
| OpenStreetMap | Calles, sentidos, pistas, velocidad máxima, clase de calle y semáforos | `fetch_raw.sh` lo baja a `data/raw/<zona>/` (no se versiona); `build_demo_data.py` arma la red y `build_signals.py` junta los semáforos de cada cruce |
| GTFS DTPM | Recorridos de bus, frecuencias y paraderos | `stops.json` y `buses.json`, para el mapa y para la demora de buses |
| Conteos de IMIV aprobados | Autos por movimiento cada 15 minutos, en día laboral | `apps/imiv` los extrae a `data/imiv/conteos_<zona>.csv`; `build_demo_data.py` los asigna a tramos y fija el flujo de hoy |
| Planes de semáforo | Ciclo y verde de cada tramo que termina en un semáforo | La simulación del mapa arma un plan por cruce a partir de `signals.json` y del flujo de hoy; `exportSignalPlans.mjs` (`npm run data:signals`) lo escribe en `signal_plan.json` |
| Etapas bip! (DTPM, ADATRAP) | Tiempo de viaje observado de los buses entre pares de paraderos | Da el factor de bus por período de `factor_bus.json`. Las descargas pesan unos 2 GB por corte y no se versionan |
| Perfil del país | Criterios de cumplimiento, períodos, crecimiento al horizonte, valor del tiempo, costos de obras y tablas de tasas de viajes | `data/normativa/<pais>.json` |

## Archivos de cada zona

| Archivo | Qué trae | Lo escribe |
|---|---|---|
| `network.json` | Tramos dirigidos con geometría, clase, pistas, velocidad libre y flujo de hoy cada 15 minutos. En un tramo contado el flujo es el conteo; en el resto, la demanda estimada escalada con los conteos de la zona, según el método de calibración de la zona (ver abajo) | `build_demo_data.py` |
| `signal_plan.json` | Ciclo y verde de cada tramo con semáforo | `exportSignalPlans.mjs` |
| `factor_bus.json` | Tiempo de bus observado sobre tiempo de auto del modelo, por período. Opcional: sin él, el modelo usa la mediana de las zonas de Santiago | Análisis de las etapas bip! (ver [VALIDACION_MODELO.md](VALIDACION_MODELO.md#cómo-repetir-la-validación)) |
| `zona.json` | Nombre, país y rutas a datos opcionales (límite, población, mapa base) | A mano |
| `transit.json`, `growth.json` | Entradas opcionales: buses por tramo y crecimiento medido de la zona | A mano o con un script propio de la zona |

Si cambian la red o los conteos, hay que volver a escribir `signal_plan.json`, porque el reparto del verde sigue al flujo.

**Calibración de las calles sin conteo.** Cada zona elige su método en la clave `calibracion` de `apps/front/scripts/areas.json`, con un piso para el factor:

- `clase`: el factor de cada tipo de calle es la mediana de la razón entre conteo y demanda estimada de sus tramos contados. Es el método sin la clave.
- `osm`: una regresión sobre el tipo de calle, las pistas, la velocidad máxima y el sentido único de cada tramo, ajustada con los tramos contados de la zona.

`meta.json` anota el método y los factores que resultaron. Por qué cada zona usa el suyo está en [DECISIONES_MODELO.md](DECISIONES_MODELO.md#18-calibración-híbrida-por-zona).

## El servidor del modelo

`apps/model/servidor.py` carga una zona al partir y simula cada pedido sobre ella. Los pasos, en orden:

1. **Red y capacidad.** Arma un grafo dirigido con los tramos. Un tramo con semáforo tiene la capacidad de su flujo de saturación por la parte verde del ciclo; uno sin semáforo, la capacidad por pista de su clase. Los valores viven en `red.py`.
2. **Demanda de hoy y horizonte.** La demanda de cada tramo es el flujo de `network.json`. Para evaluar otro año, crece con la tasa del método del estudio de impacto del perfil del país, o con la de `growth.json` si la zona la trae.
3. **Física por tramo,** cada 15 minutos: demora uniforme de Webster en los semáforos, demora aleatoria y de sobresaturación del HCM (Akçelik) y una cola determinística que pasa de un intervalo al siguiente. El tiempo de viaje es el tiempo libre más esa demora.
4. **Almacenamiento y derrame.** Cada tramo guarda tantos autos como caben en su largo y sus pistas. La cola que no cabe pasa a los tramos de atrás, que pierden capacidad para el resto de su tránsito.
5. **Viajes del proyecto.** Superficie por tasa del país por perfil horario del tipo. Se reparten entre las entradas de la red y las calles de la zona, y se asignan por el camino más rápido en incrementos, con un recargo por cada minuto en calle local salvo cerca del acceso. El acceso es la calle elegida por regla o la que se marcó en el mapa.
6. **Obras dibujadas.** Un semáforo nuevo da un plan de dos fases a las calles del cruce; una calle nueva entra a una copia de la red; un cierre saca tramos y desvía su tránsito de hoy hasta llenar los desvíos.
7. **Métricas y veredicto.** El costo social compara el tiempo de los autos de hoy con y sin proyecto en el área de influencia. La regla de arcos cuenta un tramo contra el proyecto solo si el proyecto pone una parte mínima de su flujo, sube su saturación más que la tolerancia del país y lo deja sobre el tope; los tramos muy cerca del tope quedan «en el límite» y se informan. El veredicto es `cumple`, `en el límite` o `no cumple`.
8. **Indicadores de movilidad.** Calles locales, colas, demora de autos y buses y duración de la congestión, calculados sobre las series del paso 3 ([INDICADORES.md](INDICADORES.md)).

Los mismos pasos atienden `/api/barrido` (tamaños y accesos), `/api/donde-cabe` y `/api/optimizar` (medidas de mitigación con su costo).

### Entradas opcionales

`apps/model/entradas/` registra archivos de la zona que el modelo usa si existen y que no necesita. Cada entrada es un módulo con su archivo, su lectura y los puntos donde cambia la red: la capacidad, la demanda de hoy o la tasa de crecimiento. Sin el archivo, la respuesta es la misma que sin el registro. La respuesta dice qué entradas usó y de dónde salen. Para agregar una, ver [apps/model/README.md](../apps/model/README.md#entradas-opcionales).

## El mapa

El panel muestra los números de la respuesta del modelo, y la capa del mapa colorea las calles con la velocidad y el flujo que calculó el modelo. Los autos que se mueven siguen la demanda, la capacidad y la cola de cada tramo: las de la red sin proyecto, de `GET /api/base`, y las de los tramos que cambia el proyecto, de la capa de `/api/proyecto`. La cola crece en rojo y se descarga en verde con el plan que dibuja la capa de semáforos, así los autos detenidos del mapa son los que cuenta el panel. Los buses, y los autos si el modelo no responde o se elige la capa «Autos como agentes», salen de una simulación de agentes propia del mapa (`apps/front/src/sim/`), que lee la misma red y los mismos semáforos pero calcula sus colas por su cuenta.

## Agregar una zona o un país

Los pasos y los campos de `zona.json` y del perfil del país están en [apps/model/README.md](../apps/model/README.md#zonas-y-países). En resumen: definir la zona en `apps/front/scripts/areas.json`, bajar y armar sus datos, escribir `zona.json` y `signal_plan.json`, y si es otro país, llenar `data/normativa/<pais>.json` con la fuente de cada valor. Con conteos de IMIV propios, la zona calibra su flujo de hoy con el método que fija en `calibracion`; sin ellos, queda con la demanda estimada y sus resultados absolutos valen menos.
