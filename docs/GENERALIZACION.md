# De El Cortijo a una herramienta general

Cómo pasar del MVP del IMIV de El Cortijo a una herramienta que resuelva otros problemas de movilidad con las mismas piezas. El caso de El Cortijo está en [PROBLEMA_Y_MVP.md](PROBLEMA_Y_MVP.md), y el reglamento y los agentes del IMIV en [IMIV.md](IMIV.md).

**La idea: el IMIV es la primera plantilla de la herramienta, no la herramienta entera.** La herramienta parte del terreno y del tipo de proyecto, y de ahí saca qué trámites y KPIs aplican. En la demo El Cortijo sigue siendo el caso principal.

## 1. Todo problema son cuatro elementos

El caso de El Cortijo queda descrito con cuatro respuestas. Si las cuatro son parámetros, la misma herramienta sirve para otros problemas:

| Elemento | En El Cortijo | En otros problemas |
|---|---|---|
| **Lugar** | Entorno de DKo en Conchalí | Cualquier comuna o zona de Santiago; después, otras ciudades con OSM y GTFS |
| **Intervención:** qué cambia | Un mall que atrae viajes | Cierre de una calle por obras, una ciclovía, una pista solo bus, un cambio de sentido, un colegio o una clínica nueva, un evento como Cyber o un partido |
| **Criterios:** qué se considera bueno | Los del IMIV: costo social hasta 5 % y saturación hasta 85 % | Cuánto taco se traslada a calles locales (la pregunta del track), la velocidad de los buses, la seguridad peatonal, las emisiones |
| **Entregable:** para quién | Borrador del IMIV para la SEREMITT | Plan de desvío para la municipalidad, nota para vecinos, área de influencia para decidir dónde abrir un DKo |

## 2. El flujo: del terreno a los KPIs

La persona que lo usa parte de un terreno y de una idea de proyecto, no de un trámite:

1. **Dibuja el terreno** como un polígono sobre el mapa.
2. **Dice qué es:** mall, clínica, jardín infantil, colegio o edificio de departamentos. Cada tipo trae sus características, como la superficie construida, los estacionamientos y el acceso, con valores iniciales que salen del terreno.
3. **Ve qué le van a exigir:** permisos y estudios (IMIV, DIA o EIA en el SEIA, autorizaciones sectoriales y permiso de edificación), cada uno con su norma, y los KPIs con que lo van a medir. Un agente arma esta lista con Croma (Ley Chile) y la cita artículo por artículo; mientras la norma no esté leída, el requisito queda «por verificar».
4. **Simula:** el gemelo calcula los KPIs que dependen del tránsito. Los que el gemelo no simula, como el ruido o las emisiones, aparecen como «exigido, no simulado».
5. **Juega con el proyecto:** cambia las características y ve cómo se mueven los KPIs. Después, el computador barre cientos de combinaciones y muestra cuáles cumplen y qué cuesta cada una.

Lo que es propio de cada tipo de proyecto vive en un catálogo (`apps/model/tipologias.json`): características, tasas de viajes, perfil horario, permisos y KPIs. El IMIV de El Cortijo es un mall de ese catálogo.

**Dónde está la parte difícil:** saber qué te exigen. Hoy un consultor lo averigua a mano, leyendo varias normas que se cruzan. Dos ejemplos de cómo razona el agente:

- **IMIV:** lo pide todo proyecto que genere 20 o más autos por hora en su hora punta, y la categoría sale de esos viajes (Ley 20.958 y DS 30/2017 MTT). El gemelo la calcula.
- **DIA o EIA:** un proyecto entra al SEIA si cumple alguna tipología del art. 3 del DS 40/2012 MMA, modificado por el DS 17/2025, publicado en enero de 2026. Santiago es zona saturada, así que pesan los umbrales para proyectos inmobiliarios y de equipamiento. Presenta un EIA si genera algún efecto del art. 11 de la Ley 19.300; si no, una DIA. Un mall en Santiago normalmente entra con DIA.

**Fuentes para el agente:** Croma no trae el texto del DS 40 ni de la Ley General de Urbanismo y Construcciones, así que la normativa que aplica quedó descargada en `data/normativa/`, con dictámenes de Contraloría. Además, `data/imiv/catalogo.csv` trae los 3.523 informes viales aprobados en Chile. Sirven para ver qué categoría recibieron proyectos parecidos y para sacar conteos reales.

### Qué funciona hoy

| Paso | Estado |
|---|---|
| Dibujar el terreno | Funciona en el mapa; es la única entrada de la herramienta |
| Elegir el tipo y sus características | Funciona con cinco tipos; superficie y estacionamientos parten del terreno |
| Ver qué le exigen | La lista sale del catálogo; todo dice «por verificar» salvo el IMIV, hasta que el agente lea la normativa |
| Simular | En vivo, en menos de un segundo, con `apps/model/servidor.py` |
| Jugar con el proyecto | Cada cambio vuelve a simular. El barrido automático está por hacer |

## 3. La especificación de un problema

Cada problema se escribe como un archivo declarativo. La herramienta no necesita saber nada más:

```json
{
  "lugar": { "comuna": "Conchalí" },
  "periodos": ["PMd-F", "PT-F", "PT-L"],
  "anio_corte": 2029,
  "intervenciones": [
    {
      "tipo": "generador",
      "uso": "comercio",
      "superficie_m2": 20000,
      "estacionamientos": 800,
      "accesos": [{ "tramo": "caletera_vespucio_norte", "sentido": "entrada_salida" }]
    }
  ],
  "restricciones": ["no_tocar:av_independencia"],
  "criterios": "imiv_mayor",
  "entregable": "imiv"
}
```

Los valores del ejemplo son ilustrativos. `criterios` y `entregable` pueden nombrar una plantilla o traer la lista completa, por ejemplo:

```json
"criterios": [{ "metrica": "pct_local", "max": 20 }]
```

## 4. Las intervenciones básicas

El simulador solo sabe ejecutar estas operaciones. Cualquier intervención, sea un mall, una obra o una mitigación, se arma combinándolas:

| Grupo | Operación | Qué cambia |
|---|---|---|
| Red | `editar_tramo` | Pistas, capacidad, velocidad, sentido o cierre de un tramo |
| Red | `agregar_tramo` | Un acceso o una conexión nueva |
| Red | `editar_semaforo` | Ciclo y reparto de una intersección |
| Red | `pista_solo_bus` | Reserva una pista para buses |
| Demanda | `generador` | Un polo que genera viajes según uso, superficie y tasas por período, con su distribución |
| Demanda | `escalar_demanda` | Crecimiento al año de corte o un evento puntual |
| Demanda | `reparto_modal` | Cambia la proporción de viajes en auto, por ejemplo con estacionamiento tarificado |
| Transporte público | `editar_frecuencia` | Buses por hora de un recorrido |
| Transporte público | `editar_paradero` | Mueve o agrega un paradero |

Esta lista también sostiene la regla de que **ningún agente inventa números**:

- Un agente no puede proponer algo que no se pueda escribir con estas operaciones.
- Todas las cifras las calcula el código de métricas, no el agente.

## 5. Las métricas

Una biblioteca común calcula las métricas de cualquier escenario. Cada plantilla elige cuáles usa y con qué umbral.

| Métrica | Qué mide |
|---|---|
| `veh_h` | Vehículos-hora en el área |
| `costo_social_delta_pct` | Aumento del costo social sobre la situación base. En el MVP se aproxima con vehículos-hora |
| `saturacion_max` y `arcos_sobre_85` | Mayor flujo sobre capacidad, y los tramos que pasan el 85 % |
| `pct_local` | Parte del tránsito nuevo o desviado que pasa por calles locales: cuánto taco se traslada |
| `vel_buses` | Velocidad media de los buses en los corredores del área |
| `personas_h` | Personas por hora que pasan frente a un punto |

## 6. Los agentes genéricos

| Agente | Qué hace |
|---|---|
| Admisión | Convierte el problema escrito en palabras en la especificación y pregunta lo que falta |
| Analista | Corre la situación base y la situación con la intervención |
| Optimizador | Busca una combinación de medidas que cumpla los criterios, respetando las restricciones. En equipamiento privilegia transporte público, caminata y bicicleta, como pide el art. 3.6.3 del reglamento del IMIV |
| Revisor | Revisa el resultado contra los criterios y la lista de la plantilla |
| Redactor | Escribe el entregable con la plantilla |

Lo propio de cada trámite vive en una plantilla, no en los agentes. Por ejemplo, la categoría y el área de influencia del IMIV son pasos de la plantilla `imiv_mayor`.

## 7. Las plantillas

Cada plantilla es una carpeta `plantillas/<nombre>/` con:

- `criterios.json`: métricas y umbrales.
- `periodos.json`: qué períodos analizar y cómo se eligen.
- `pasos.md`: los pasos propios del trámite, con el artículo de donde sale cada uno.
- `entregable.md`: el índice y el formato del documento final.
- `checklist.json`: lo que el revisor tiene que encontrar.

| Plantilla | Para quién | Criterios | Estado |
|---|---|---|---|
| `imiv_mayor` | SEREMITT, a través del consultor | 5 % de costo social, 85 % de saturación, peatones, ciclos y buses | La del MVP |
| `desvio_obra` | Municipalidad y UOCT | Taco trasladado a calles locales, velocidad de buses y saturación de las rutas de desvío | Segunda plantilla, si alcanza el tiempo |
| `area_influencia` | Expansión de DKo | Población y tiempo de viaje hasta la tienda | Después del evento; necesita datos de otras ciudades |

## 8. Lo que cambia en el código

| Servicio | Cambio |
|---|---|
| Datos (`apps/front/scripts`) | `build_demo_data.py` pasa a un comando que recibe la zona, por ejemplo `--comuna Conchalí`, y descarga el límite, OSM, el GTFS recortado y el mapa base |
| Modelo (`apps/model`) | Su contrato es `simular(especificación) → network.json + métricas`. En el MVP puede responder desde escenarios calculados de antemano, pero con esa firma, para que después corra en vivo con UXsim sin cambiar nada más |
| Agentes (`apps/agent`) | Los cinco agentes genéricos más un cargador de plantillas |
| Modelo, servidor (`apps/model/servidor.py`) | Simula en vivo un proyecto dibujado: recibe el polígono, el tipo y las características, y devuelve los KPIs y la capa del mapa |
| Front (`apps/front`) | Dibujar el terreno, el formulario del proyecto, la lista de exigencias, el panel de agentes y el barrido de características |

## 9. Qué hacemos con el tiempo que queda

1. **Terreno y tipo de proyecto:** dibujar el polígono, elegir el tipo y simular en vivo con el servidor del modelo. Catálogo con cinco tipos. *Hecho.*
2. **Calibración:** demanda base con la velocidad de los buses y los conteos de los IMIV aprobados. Sin esto, casi ningún proyecto cumple.
3. **Exigencias:** el agente que lee `data/normativa/` y Ley Chile en Croma, y confirma o corrige los permisos del catálogo con el artículo.
4. **Barrido:** probar combinaciones de características y mostrar cuáles cumplen.
5. **Demo principal:** El Cortijo de punta a punta, ahora entrando por el terreno: se dibuja, se elige «mall», aparecen el IMIV y la DIA, se simula y se ajusta hasta cumplir.
6. **Si alcanza:** el segundo problema escrito en palabras, el cierre de Independencia por obras con `desvio_obra`.

**Riesgo:** querer hacerlo todo y que nada quede pulido. Cada paso se sube funcionando antes de empezar el siguiente.

