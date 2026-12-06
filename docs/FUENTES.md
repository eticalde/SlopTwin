# Datos disponibles para el gemelo digital de movilidad (Santiago)

Revisado el 5-12-2026 durante el Hack Infra Futuro 2026.

Leyenda:

- **Verificado**: el enlace respondió y se midió el tamaño, o se probó la consulta.
- **Por verificar**: el recurso existe, pero no abrimos el archivo ni revisamos sus campos.

## Resumen

| # | Fuente | Qué mide | Frescura | Tamaño | Acceso | Estado |
|---|---|---|---|---|---|---|
| 1 | GTFS DTPM | Oferta de transporte público: recorridos, paraderos, horarios | Noviembre 2026 | 13 MB | Descarga directa | Verificado |
| 2 | Viajes bip! (ADATRAP) | Demanda real de transporte público, viaje por viaje | Abril 2026 (y 8 cortes anteriores) | 1,66 GB | Descarga directa | Verificado |
| 3 | Etapas bip! (ADATRAP) | Cada tramo en bus o Metro, con hora de subida y de bajada | Abril 2026 (y 8 cortes anteriores) | 2,0 GB | Descarga directa | Verificado |
| 4 | Croma, Red Movilidad | Buses que vienen ahora: patente y distancia al paradero | En vivo | Por consulta | API o MCP con créditos | Verificado (probado) |
| 5 | OpenStreetMap | Red vial: calles, pistas, sentidos, semáforos | Noviembre 2026 | 41 MB (Santiago) | Descarga directa | Verificado |
| 6 | CONASET | Siniestros georreferenciados | 2020–2025 | Por capa | Descarga directa | Verificado |
| 7 | Censo 2024 (INE) | Población y hogares | 2024 | — | Consulta en REDATAM | Por verificar el formato |
| 8 | Directorio Mineduc | Colegios | 2026 | 1 MB | Descarga directa | Verificado (los campos están por verificar) |
| 9 | EOD Santiago 2012 | Demanda en auto (y en todos los modos) | 2012 | — | SECTRA | Por verificar la descarga |
| 10 | TomTom / HERE | Velocidad de autos en vivo | En vivo | Por consulta | Cuenta gratuita con cuota diaria | Por verificar |
| 11 | Dípticos MOP | Pasadas mensuales por autopista | Mensual | PDF | Descarga directa | Solo contexto |
| 12 | Modelos EMME DTPM | Red y matrices de un modelo de transporte público | Marzo 2020 | 500 MB cada uno | Descarga directa | Verificado |

**En una frase:** el transporte público lo tenemos medido con mucho detalle, tanto la demanda como la velocidad, en histórico y en vivo. Lo débil es el auto: la única matriz origen-destino es de 2012 y no hay conteos vehiculares públicos.

---

## 1. Transporte público (DTPM)

Portal: https://www.dtpm.cl

### 1.1 GTFS: la oferta programada

| | |
|---|---|
| **Qué es** | El sistema de transporte público tal como está programado: recorridos, paraderos, trazados y horarios |
| **Archivo** | `https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip` |
| **Tamaño y fecha** | 12,8 MB, publicado el 16-11-2026 |
| **Página** | https://www.dtpm.cl/index.php/gtfs-vigente |
| **Cobertura** | Buses Red, Metro y trenes de EFE (a Nos y a Rancagua) |
| **Volumen** | Unos 12.600 paraderos y estaciones, 425 recorridos y 8,9 millones de salidas programadas a la semana (según la documentación de Croma) |
| **Formato** | GTFS estándar: `stops.txt`, `routes.txt`, `trips.txt`, `stop_times.txt`, `shapes.txt`, `calendar.txt`, `frequencies.txt` |

**Sirve para:**

- Cargar los buses en el simulador (SUMO lo importa directo).
- Saber qué recorridos pasan por cada calle y con qué frecuencia programada.
- Comparar lo programado con lo real (etapas bip! y Croma).

**Ojo con:** el GTFS dice lo que debería pasar, no lo que pasa. Las frecuencias reales salen de las etapas o de Croma.

### 1.2 Tablas de viajes y etapas bip! (ADATRAP)

La DTPM cruza cada validación bip! con el GPS de los buses y reconstruye los viajes completos con un software de la Universidad de Chile llamado ADATRAP. Publica dos tablas: una fila por **viaje** y una fila por **etapa** (cada tramo en un vehículo). Es lo más valioso que tenemos.

Página: https://www.dtpm.cl/index.php/documentos/matrices-de-viaje

#### Archivos del corte de abril 2026 (publicados el 28-05-2026)

| Archivo | Tamaño | Qué trae |
|---|---|---|
| `Viajes_2026-04.zip` | **1,66 GB** | Una fila por viaje |
| `Etapas-2026-04.zip` | **2,0 GB** | Una fila por etapa |
| `Subidas_Paradero_Estacion_2026.04_v3.xlsx` | 29 MB | Subidas por paradero o estación |
| `Zona777_ADATRAP.rar` | 1,7 MB | Zonificación de 777 zonas usada en las tablas |
| `Diccionario_campos_tabla_viajes_y_etapas(transparencia)1226.xlsx` | — | Significado de cada campo |
| `Estructura Tabla de Viajes 2026 4.txt` y `Estructura Tabla de Etapas 2026 4.txt` | — | Lista de campos y tipos |

⚠️ **Hay que bajar los dos archivos grandes apenas se pueda.** Con el wifi del evento pueden tardar horas.

#### Cortes disponibles

Cada corte cubre normalmente una semana:

| Corte | Semana |
|---|---|
| Abril 2026 | — |
| Noviembre 2025 | — |
| Octubre 2025 | — |
| Noviembre 2024 | — |
| Abril 2024 | 15 al 21 |
| Noviembre 2023 | 6 al 12 |
| Agosto 2023 | 7 al 13 |
| Abril 2023 | 17 al 23 |
| Agosto 2022 | 8 al 14 |

Son al menos nueve cortes en cuatro años. Permiten comparar un antes y un después de cambios reales en la ciudad (una pista solo bus, una obra, un cambio de sentido).

#### Tabla de viajes: qué trae cada fila

| Grupo | Campos |
|---|---|
| **Origen y destino** | Paradero, comuna y zona 777 de inicio y de término |
| **Tiempo** | Hora de inicio y de término, media hora, período del día (punta mañana, fuera de punta, etc.) |
| **Etapas** | `n_etapas`; por etapa (hasta 4): `tipo_transporte_1..4`, servicio `srv_1..4`, operador, hora de subida y de bajada, zonas y paraderos |
| **Modos** | Combinación de modos del viaje (por ejemplo, bus + Metro) |
| **Propósito** | `proposito`, inferido por ADATRAP |
| **Distancias** | Distancia en ruta y euclidiana del viaje completo; por etapa `dveh_ruta1..4` y `dveh_euc1..4`; caminatas y transbordos `dt1..3`; totales |
| **Componentes del tiempo** | Espera `te0..te3`, en vehículo `tv1..tv4`, caminata `tc1..tc3`, entrada y salida de Metro, tiempo total `tviaje2` |
| **Expansión** | `factor_expansion`: cuántos viajes reales representa la fila (corrige a quienes no validan) |
| **Tarjeta** | `id_tarjeta` cifrado; `netapassinbajada` y `ultimaetapaconbajada` (calidad de la inferencia de bajada) |

**Sirve para:**

- La matriz origen-destino real del transporte público, por zona 777 y media hora.
- La forma real de la punta: a qué hora llega la gente a cada zona.
- El tiempo total de viaje y cuánto de él se pierde esperando, caminando o arriba del bus.

#### Tabla de etapas: qué trae cada fila

| Grupo | Campos |
|---|---|
| **Identidad** | Operador, `id_tarjeta` cifrado, correlativos de viaje y etapa, `tipo_dia` |
| **Tipo** | `tipo_transporte`: bus, Metro, Metrotren o zona paga |
| **Expansión** | Factor por servicio y período, y factor por zona y período |
| **Tiempos** | `tiene_bajada`, `tiempo_subida`, `tiempo_bajada` (estimado), `tiempo_etapa`, media hora de subida y de bajada, `periodoSubida` y `periodoBajada`, `tiempoIniExpedicion` |
| **Ubicación** | Coordenadas x/y de subida y de bajada (UTM, WGS84) |
| **Servicio y paradas** | Servicio de subida y de bajada, paraderos, comunas y zonas de subida y de bajada |
| **Distancias** | `dist_ruta_paraderos`, `dist_eucl_paraderos` |
| **Dónde se validó** | `sitio_subida`: patente del bus, zona paga o estación |
| **Regularidad** | `tEsperaMediaIntervalo`: la mitad del tiempo desde el bus anterior del mismo servicio (estima la espera promedio) |
| **Contrato** | `contrato` del operador |

**Sirve para:**

- **Medir la velocidad real de los buses** (ver 1.3).
- Saber cuántas personas van en cada corredor y a qué hora.
- Medir la regularidad del servicio (intervalo entre buses) y detectar apelotonamiento.

**Ojo con las dos tablas:**

- La bajada no se valida: ADATRAP la **infiere** a partir de la siguiente validación de la tarjeta. Las etapas sin bajada inferida vienen marcadas.
- Hay que usar siempre el factor de expansión; sin él, los conteos subestiman la demanda (evasión, tarjetas que no vuelven a validar).
- Son archivos grandes: conviene leerlos con DuckDB o con Polars en modo *lazy*, filtrando primero por las comunas de interés.

### 1.3 Velocidad real de los buses a partir de las etapas

Cada etapa trae la hora de subida, la hora de bajada y la distancia en ruta entre los dos paraderos. Con eso:

1. Tomar las etapas en bus con bajada inferida.
2. Velocidad de la etapa = `dist_ruta_paraderos` / (`tiempo_bajada` − `tiempo_subida`).
3. Asignar cada etapa a los tramos de calle que recorre (con el trazado del GTFS).
4. Agrupar por tramo y media hora, y quedarse con la mediana.

El resultado es **la velocidad real de los buses en cada corredor a lo largo del día**, para cada uno de los nueve cortes. En los ejes sin pista solo bus, esa velocidad es una buena aproximación de la congestión general. Es el único dato abierto que mide congestión con resolución espacial y horaria, y sirve para calibrar y validar el gemelo.

**Ojo con:** el tiempo incluye las detenciones en paraderos, así que la velocidad sale más baja que la de un auto en la misma calle. En las calles con pista solo bus no representa a los autos.

### 1.4 Otros archivos de la DTPM

| Recurso | Qué trae | Acceso | Para nosotros |
|---|---|---|---|
| **Modelos de demanda EMME** (marzo 2020): `Modelo_PMA_DTPM.zip`, FPU y PTA (punta mañana, fuera de punta y punta tarde) | Red y matrices de un modelo de transporte público | Descarga directa, unos 500 MB cada uno. https://www.dtpm.cl/index.php/documentos/modelos-de-demanda | Se necesita EMME para abrirlos tal cual; valen más como red y matriz de referencia que como modelo ejecutable |
| **Velocidades históricas por tramo** | Consolidado de 2012 | Descarga (rar). https://www.dtpm.cl/index.php/noticias/indicadores-de-operacion | Muy viejo; las etapas lo reemplazan |
| **Web service de posicionamiento** | Posición GPS de cada bus cada 1 minuto | Formulario enviado por correo. https://www.dtpm.cl/index.php/homepage/sistema-de-transportes/datos-y-servicios | No llega a tiempo. El ejemplo `ejemplo_posiciones.zip` sí es público. Croma lo reemplaza |
| **Web service de alertas** | Desvíos y alertas del servicio | Mismo formulario | No llega a tiempo |

---

## 2. Croma: transporte público en vivo

Créditos entregados en el hackathon. Documentación: https://docs.usecroma.com. MCP en `https://api.croma.run/mcp` (ya configurado en `.mcp.json` del repositorio).

### 2.1 Endpoints de Red Movilidad

| Endpoint | Costo | Qué da |
|---|---|---|
| `stops-search` | 1 | Paraderos por nombre, código o radio alrededor de un punto |
| `stop` | 1 | Ficha de un paradero |
| `route` (con `include_geometry`) | 1 | Secuencia de paraderos, trazado en GeoJSON y tiempos programados (`offset_seconds`) |
| `routes-search` | 1 | Recorridos y frecuencias por franja horaria (`headways`) |
| `stop-departures` | 1 | Salidas programadas en un paradero |
| **`stop-arrivals`** | **10** | **Buses que vienen ahora**: patente, metros que faltan (`distance_m`), minutos que faltan (`minutes_away`) y hora estimada de llegada (`predicted_at`) |

Todo salvo `stop-arrivals` es el GTFS servido por API: cómodo para consultas puntuales, pero para cargar la red completa es mejor bajar el GTFS.

### 2.2 Velocidad en vivo con `stop-arrivals`

Cada respuesta trae hasta dos buses por recorrido, con su patente y su distancia al paradero. Si se consulta el mismo paradero dos veces con uno o dos minutos de diferencia:

- velocidad de cada bus = (`distance_m` antes − `distance_m` después) / Δt;
- Δt se calcula con el instante real de cada lectura, que es `predicted_at` − `minutes_away`. No hay que usar `as_of`, porque viene redondeado al minuto.

Hay que descartar los buses que no se mueven: casi siempre están esperando en el terminal.

### 2.3 Prueba en vivo (5-12-2026, 18:00)

- **Paradero:** PC1016, Parada 3 / Metro Tobalaba (Apoquindo hacia el poniente).
- **Lecturas:** 18:00:51 y 18:02:40 (Δt = 109 s).
- **Buses por lectura:** 15, de los recorridos 401, 406, 407, 412, 418, 421, 426 y 503. Los recorridos 541n y 432n respondieron `no_buses`.
- **Resultado:** 12 velocidades, con una mediana de **19,3 km/h** y un rango de 6,7 a 27,7 km/h.
- **Detenidos:** VGVB-45 (503) y SJPD-71 (418), probablemente en su terminal.
- **Contexto:** el 426 hacia Pudahuel baja por Apoquindo: Manquehue → Escuela Militar → El Golf → Tobalaba.
- **Costo:** 22 créditos (búsqueda de paraderos 1 + dos lecturas 20 + recorrido 1).

Datos crudos en [`data/croma/`](../data/croma/):

- `PC1016_1800.tsv` y `PC1016_1802.tsv`: patente, recorrido, `distance_m` y `minutes_away` de cada lectura.
- `route_426.json`: respuesta completa de `route` para el 426.

### 2.4 Créditos y presupuesto

- Una consulta a un dataset cuesta 1 crédito; una consulta en vivo, 10. Las respuestas en caché o fallidas no cuestan.
- El saldo viene en la cabecera `X-RateLimit-Remaining`, que **no se ve por MCP**. Para controlarlo hay que hacer una consulta por HTTP directo.
- Ejemplo: 10 paraderos cada 2 minutos durante una hora son 300 consultas en vivo, es decir, **3.000 créditos por hora**. Hay que elegir pocos paraderos estratégicos o muestrear solo durante la demo.
- **Tramo frente a El Cortijo (desde el 5-12-2026, 22:02):** cuatro paraderos seguidos de la caletera de Vespucio hacia el poniente, en el orden del recorrido 425: PB185 (Pasarela Albany) → PB1894 (Los Libertadores) → PB519 (Barrio Industrial El Cortijo) → PB448 (Ferrocarril). Los comparten el 425, el 428 y el 429, así que la misma patente se sigue de paradero en paradero. Tiempos programados entre ellos: 78, 88 y 179 segundos. Un registrador aparte los lee cada 3 minutos, con tope de 750 consultas.
- **Observación sobre el cupo:** entre las 19:14 y las 22:30 del 5-12 ese registrador hizo unas 300 consultas a `stop-arrivals` con una misma key y todas respondieron 200. El límite de 100 consultas cada 24 horas no se activó en esa key; falta confirmar si es la misma organización.
- **Croma no guarda historia de buses:** solo existe lo que se graba. La historia de velocidad de buses sale de las etapas bip! (sección 1.3).

### 2.5 Otras fuentes de Croma para Chile

No hay datos de tránsito, flujos vehiculares ni registro de vehículos. Lo que hay sirve para el pitch o para un agente que explique las medidas:

| Fuente | Para qué nos sirve |
|---|---|
| **Ley Chile** | Base legal de una medida (pistas exclusivas, restricción, horarios escalonados de la ley de 40 horas) |
| **Dirección del Trabajo** | Dictámenes sobre jornada y bandas horarias |
| **Contraloría** | Dictámenes sobre facultades municipales en tránsito |
| **SII Mapas** | Destino y metros cuadrados construidos de un predio, por rol, a 10 créditos cada uno y de a uno. Sirve para caracterizar unos pocos polos de viajes, no el uso de suelo masivo |
| SII, CMF, PJUD, TC, SUSESO, TTA | Sin uso directo para movilidad |

---

## 3. Red vial y territorio

### 3.1 OpenStreetMap: la red vial

| Extracto | Enlace | Tamaño y fecha |
|---|---|---|
| **BBBike, Santiago** (recomendado) | `https://download.bbbike.org/osm/bbbike/Santiago/Santiago.osm.pbf` | 41 MB, 28-11-2026 |
| **Geofabrik, Chile** | `https://download.geofabrik.de/south-america/chile-latest.osm.pbf` | 353 MB, 05-12-2026 |

**Trae:** calles con jerarquía (`highway`), número de pistas (`lanes`), sentido (`oneway`), velocidad máxima (`maxspeed`), cruces con semáforo (`highway=traffic_signals`), ciclovías (`cycleway`), pistas solo bus cuando están mapeadas (`busway`, `lanes:bus`) y puntos de interés.

**Cómo se usa:**

- SUMO: `netconvert --osm-files` sobre un recorte (por ejemplo, Las Condes y Providencia).
- UXsim: `OSMImporter` o el grafo de `osmnx`.

**Ojo con:**

- Los semáforos están ubicados, pero sin sus tiempos (los planes son de la UOCT y no son públicos). Hay que suponer ciclos razonables.
- `lanes` y `maxspeed` faltan en muchas calles locales; `netconvert` les pone valores por defecto según el tipo de calle.

### 3.2 Censo 2024 (INE)

- Consulta en REDATAM: https://redatam.ine.gob.cl/redbin/RpWebEngine.exe/Portal?BASE=CENSO_2024&lang=esp
- Da población y hogares por comuna, distrito y zona censal.
- Existe un proyecto comunitario que carga en PostGIS los Parquet del INE por manzana; hay que ubicar ese repositorio si hace falta el detalle por manzana.
- **Por verificar:** si se puede descargar la cartografía con los datos, o solo consultar tabulados.

**Sirve para:** generar demanda sintética (dónde vive la gente) y medir a cuántas personas afecta una medida.

### 3.3 Colegios (Mineduc)

- Directorio oficial 2026: `https://datosabiertos.mineduc.cl/wp-content/uploads/2026/12/Directorio-EE-oficial-2026.rar` (1 MB).
- Página: https://datosabiertos.mineduc.cl/directorio-de-establecimientos-educacionales/
- **Por verificar:** que traiga latitud, longitud y matrícula. La base de matrícula por estudiante del mismo portal podría traer la comuna de residencia; si la trae, da un origen-destino escolar por comuna.

**Sirve para:** ubicar los polos del taco escolar de la mañana.

### 3.4 Ciclovías

- Capa del Geoportal IDE Chile: https://www.geoportal.cl/geoportal/catalog/download/6f060277-c7e0-3640-8db4-80ceafc068a9 (redirige; por verificar).
- OSM también las trae (`cycleway`).

### 3.5 Siniestros (CONASET)

- Portal: https://mapas-conaset.opendata.arcgis.com
- Capas por año, 2020–2025: siniestros individuales, atropellos, siniestros con bicicleta, siniestros con motocicleta y siniestros en ruta. También hay una capa de puntos críticos de 2020.
- Formatos: CSV, KML, GeoJSON y shapefile.
- Referencia: en 2024 la Región Metropolitana tuvo 21.883 siniestros, el 28,9 % del total nacional.
- **Por verificar:** los campos exactos (hora, tipo, gravedad).

**Sirve para:** ubicar dónde se producen choques que generan taco no recurrente, y cruzarlos con las caídas de velocidad de los buses.

---

## 4. Autos: el punto débil

### 4.1 Encuesta Origen-Destino 2012 (SECTRA)

- Es la última EOD de Santiago: 18.000 hogares y más de 18 millones de viajes en un día laboral. El reparto modal fue de 29,1 % en transporte público, 28 % en auto y 38,5 % no motorizado (MTT, 2015).
- Debería estar en SECTRA, en la sección «Base de Datos»: https://www.sectra.gob.cl/info-territorial/region-metropolitana-de-santiago/gran-santiago/. **No encontramos el enlace directo**; hay que revisarlo a mano.
- Zonas EOD: https://geoportal.cl/geoportal/catalog/35370/Zonas%20delimitadas%20Encuesta%20Origen%20Destino
- Respaldo posible: https://github.com/RacoFernandez/enmodo junta encuestas origen-destino de ciudades latinoamericanas. Hay que ver si incluye Santiago.

**Ojo con:** tiene 14 años. La ciudad cambió (líneas 3, 6 y 7 del Metro, autopistas, teletrabajo). Sirve para la forma de la demanda en auto, no para su volumen actual.

### 4.2 Plan B para la demanda en auto

Generar la demanda de autos de forma sintética a partir del Censo y de la densidad de destinos de OSM, y calibrarla hasta que el gemelo reproduzca:

- la velocidad de los buses en los ejes sin pista exclusiva (etapas bip! y Croma), y
- la velocidad de TomTom en unos pocos segmentos.

En el pitch hay que decirlo con honestidad: la demanda en auto es estimada y calibrada, no medida.

### 4.3 Velocidad de autos en vivo

| Servicio | Cuota gratuita | Qué da | Estado |
|---|---|---|---|
| **TomTom Traffic Flow** | Unas 2.500 consultas diarias (sin contar teselas) y 50.000 teselas. Las fuentes no coinciden del todo | Velocidad actual y de flujo libre por segmento | Por verificar; pide cuenta de desarrollador |
| **HERE Traffic** | Cerca de 1.000 consultas diarias | Similar | Por verificar |
| **Google Routes API** | 5.000 consultas gratis al mes en el nivel Pro; después US$ 10 por cada 1.000 | Tiempo de viaje con tránsito típico para una **hora de salida futura** (`departure_time`), con modelos optimista, pesimista y mejor estimación | Verificado en la documentación el 5-12-2026; pide cuenta con facturación |

Dos precisiones del 5-12-2026:

- La página de precios de TomTom indica 20.000 consultas gratis al mes de Routing y 20.000 de Traffic Flow, sin tarjeta. No confirmamos que el nivel gratuito acepte una hora de salida futura.
- La hora futura es lo que importa: permite pedir un martes a jueves de temporada normal en hora punta, que es el período que exige el IMIV, aunque hoy sea sábado de diciembre.

Un muestreo cada 15 minutos sobre unos 20 segmentos clave cabe holgado en la cuota de TomTom.

### 4.4 Autopistas urbanas (MOP)

Los dípticos mensuales de la Dirección General de Concesiones traen las pasadas por autopista (https://concesiones.mop.gob.cl). Por ejemplo, la Autopista Central tuvo 50.344.536 pasadas en noviembre de 2024. Vienen en PDF agregados por mes: sirven para dar contexto en el pitch, no para modelar.

---

## 5. Lo que no es público

| Dato | Por qué no | Alternativa |
|---|---|---|
| **Conteos vehiculares UOCT** (unas 50 estaciones con datos cada 5 minutos) | Se piden por trámite pagado (ChileAtiende, ficha 23628), a 7,3603 UF por intersección para conteos continuos | Velocidad de buses + TomTom |
| **Planes de semáforos UOCT** | Mismo trámite | Suponer ciclos razonables |
| **Waze for Cities** | Requiere un convenio institucional (por ejemplo, con un municipio) | TomTom |
| **ESTRAUS** (modelo estratégico de SECTRA) | No se descarga | EOD 2012 + demanda sintética |
| **GPS de buses en tiempo real (DTPM)** | Formulario por correo | Croma `stop-arrivals` |
| **Uber Movement** | Cerró en 2023 | — |
| **Google Popular Times** | No tiene API | — |

---

## 6. Balance

**Lo que tenemos bien cubierto:**

- La red vial completa y actual (OSM).
- La oferta de transporte público (GTFS, noviembre 2026).
- La demanda real de transporte público, viaje por viaje y por media hora, en nueve cortes desde 2022 (bip!).
- La velocidad real de los buses en cada corredor, histórica (etapas) y en vivo (Croma).
- Contexto territorial: población, colegios y siniestros.

**Lo que falta o es débil:**

- La demanda en auto: EOD de 2012 o sintética.
- Conteos vehiculares y planes de semáforos: no son públicos.
- Velocidad de autos: solo con la cuota gratuita de TomTom o HERE.

---

## 7. Próximos pasos con los datos

1. **Empezar ya la descarga** de `Viajes_2026-04.zip` y `Etapas-2026-04.zip` (3,7 GB en total), más el diccionario y la zonificación.
2. Bajar el GTFS y el extracto de OSM de Santiago (54 MB entre los dos).
3. Recortar las etapas a la zona de estudio y calcular la velocidad por tramo y media hora (sección 1.3).
4. Definir 5 a 10 paraderos para muestrear con Croma durante la demo, y revisar el saldo de créditos por HTTP.
5. Revisar a mano el enlace de la EOD 2012 en SECTRA.
6. Abrir el directorio Mineduc y una capa de CONASET para confirmar sus campos.
7. Crear la cuenta de desarrollador de TomTom si vamos a calibrar con autos.

---

## Anexo: enlaces

| Fuente | Enlace |
|---|---|
| GTFS DTPM | https://www.dtpm.cl/descargas/gtfs/GTFS_20261114_v2.zip |
| Matrices de viaje (bip!) | https://www.dtpm.cl/index.php/documentos/matrices-de-viaje |
| Modelos de demanda EMME | https://www.dtpm.cl/index.php/documentos/modelos-de-demanda |
| Web services DTPM | https://www.dtpm.cl/index.php/homepage/sistema-de-transportes/datos-y-servicios |
| Croma (documentación) | https://docs.usecroma.com |
| OSM Santiago (BBBike) | https://download.bbbike.org/osm/bbbike/Santiago/Santiago.osm.pbf |
| OSM Chile (Geofabrik) | https://download.geofabrik.de/south-america/chile-latest.osm.pbf |
| CONASET | https://mapas-conaset.opendata.arcgis.com |
| Censo 2024 (REDATAM) | https://redatam.ine.gob.cl/redbin/RpWebEngine.exe/Portal?BASE=CENSO_2024&lang=esp |
| Directorio Mineduc 2026 | https://datosabiertos.mineduc.cl/wp-content/uploads/2026/12/Directorio-EE-oficial-2026.rar |
| EOD 2012 (SECTRA) | https://www.sectra.gob.cl/info-territorial/region-metropolitana-de-santiago/gran-santiago/ |
| Zonas EOD | https://geoportal.cl/geoportal/catalog/35370/Zonas%20delimitadas%20Encuesta%20Origen%20Destino |
| Concesiones MOP | https://concesiones.mop.gob.cl |
