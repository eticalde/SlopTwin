# Inercia para proyectos de interés público

Hoy Inercia responde la pregunta del privado: «¿mi mall pasa el IMIV?». El Estado tiene otra pregunta: «¿a cuántos vecinos les mejora la vida este proyecto, y a qué costo para el tránsito?». Esta propuesta suma un modo **público** con un primer tipo, el **parque**, y KPIs de bienestar que se calculan con datos que ya están en el repo.

Cada cifra lleva su fuente. Lo que no tiene fuente dice «por calibrar».

## Lo que ya sabemos de Conchalí

| Dato | Valor | Fuente |
|---|---|---|
| Población 2024 | 121.587 personas (126.955 en 2017) | Censo 2024, en el [reporte comunal BCN](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104) |
| Área verde por habitante | **≈ 2,2 m²/hab** | Cálculo propio: 73 áreas verdes OSM de 450 m² o más dentro del límite comunal (26,8 ha), divididas por la población 2024. Es aproximado: OSM puede incluir canchas y omitir plazas |
| Estándar de área verde | **10 m²/hab** | CNDU, en el SIEDU ([INE, 2019](https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2019/10/16/ine-presenta-mapas-que-muestran-comunas-con-mejor-y-peor-acceso-a-%C3%A1reas-verdes-en-el-pa%C3%ADs)) |
| Estándar de cercanía | Plaza (menos de 1 ha) a 400 m o menos; parque a 3.000 m o menos | Mismo informe del INE |
| Edificios residenciales a 400 m o menos de una plaza o parque | 66 % de los 645 edificios OSM con etiqueta residencial dentro del límite comunal | Cálculo propio, en línea recta. El Gran Santiago está en 83 % según el INE (2019) |

El dato que vende es el primero: Conchalí tiene menos de un cuarto del estándar. Para llegar a 10 m²/hab le faltan unas 95 ha de áreas verdes ((10 − 2,2) × 121.587). Un parque de 2 ha sube la comuna solo 0,16 m²/hab: por eso el KPI que más mueve la aguja es el de cercanía, no el de superficie.

> Ojo con los «9 m²/hab de la OMS». Se citan en todas partes, pero el [BID buscó el documento de la OMS y no lo encontró](https://blogs.iadb.org/ciudades-sostenibles/es/la-ciudades-latinoamericanas-poseen-suficiente-espacio-verde-publico-que-es-suficiente-existe-un-minimo). Usamos el estándar chileno del CNDU (10 m²/hab), que sí tiene fuente.

## Tipos de proyecto público

| Tipo | Qué cambia en el modelo | Supuesto de viajes | Fuente |
|---|---|---|---|
| **Parque** (primero) | Un generador de viajes casi nulo y un área verde nueva para los KPIs de bienestar | Sin edificaciones, no genera autos. Las edificaciones complementarias (baños, kiosco, sede) se estiman con la tasa de su propio destino | DS 30/2017 MTT, art. 1.2.3 letra p: los proyectos de área verde se estiman «en función de las tasas establecidas […] para dicho destino complementario» |
| **Ciclovía** (segundo) | Una intervención en la red, no un generador: le quita una pista o el estacionamiento a un tramo (`_editar_tramo` ya existe en `simular.py`) | No genera viajes nuevos. El traspaso de autos a bicicleta queda por calibrar | Anchos mínimos: 2,0 m bidireccional; 1,0 m unidireccional, o 1,2 m con segregación física (DS 102/2019 MTT, art. 3, según la modificación del DS 119). La ciclovía no puede afectar la ruta accesible (OGUC art. 2.3.2 bis) |
| **Colegio o CESFAM** (ya existen como «Colegio» y «Clínica») | Solo cambian de modo: se marcan como públicos y suman el KPI de acceso en transporte público | Las tasas actuales (3 y 1,2 autos/h por cada 100 m²) siguen por calibrar con los cuadros del DS 30 | DS 30/2017 MTT, art. 1.2.3 letras h y salud. Los cuadros vienen como imagen en el PDF de Ley Chile: hay que transcribirlos |

## KPIs de bienestar

| KPI | Fórmula | Datos | Meta o umbral |
|---|---|---|---|
| **1. Área verde por habitante** | (m² verdes de la comuna + m² del parque) ÷ población comunal | OSM `leisure=park` y `landuse=recreation_ground` de 450 m² o más dentro del límite; Censo 2024 | 10 m²/hab (CNDU, SIEDU). Se muestra antes → después: «2,2 → 2,4 m²/hab» con un parque de 2 ha |
| **2. Vecinos a 400 m de un área verde** | % de edificios residenciales a 400 m o menos de una plaza o parque, antes y después | Edificios OSM con etiqueta residencial. Después: personas con Censo por manzana | 400 m (CNDU, SIEDU) |
| **3. Vecinos que ganan acceso** | Edificios residenciales que estaban a más de 400 m de toda área verde y quedan a 400 m o menos del parque nuevo | Mismos datos del KPI 2 | Más es mejor. Es la cifra para el titular: «N edificios pasan a tener una plaza a menos de 400 m» (la cifra sale de la corrida) |
| **4. Costo del tiempo perdido por los que ya circulan** | Veh·h adicionales en la punta (ya sale de `metricas.py`) × ocupación × 3.126 CLP/h | Modelo actual; ocupación por calibrar | Valor social del tiempo urbano 2025: 3.126 CLP por hora-pasajero en vehículo; 6.252 CLP por hora-pasajero caminando o esperando ([Precios Sociales 2025, SNI](https://sni.gob.cl/wp-content/uploads/Precios_Sociales_2025.pdf), tabla 2.1, p. 8) |
| **5. Paraderos a una caminata** | Paraderos de bus a 400 m o menos del acceso del proyecto | `stops.json` (GTFS DTPM, 527 paraderos en Conchalí) | Por calibrar. Sirve sobre todo para colegio y CESFAM |
| **6. Ciclovía que cumple la norma** (solo ciclovía) | Km de ciclovía nueva con ancho al menos el mínimo, y si conecta con la red existente (13 tramos OSM `highway=cycleway`) | Dibujo del usuario y OSM | DS 102/2019 MTT, art. 3 |

Para más adelante, el mismo informe del SNI trae el valor de una vida estadística (2.305.001.400 CLP, tabla 3.1, p. 11) y el valor del tiempo en viajes deportivos o recreativos (2.620 CLP por hora-pasajero, tabla 2.7, p. 10). Con conteos de visitas, eso permite una evaluación social completa.

## Cómo cambia la interfaz

El estilo es el del segundo pase: tinta, papel, el azul reservado para la red y el verde #1E7A4E para lo que suma.

- **Selector «Quién lo promueve»** sobre «Qué es»: un control segmentado «Privado / Público», igual al de escenarios. Filtra la lista de tipos: el privado ve mall, edificio y clínica privada; el público ve parque, ciclovía, colegio y CESFAM.
- **Formulario del parque:** «Superficie de área verde» (por defecto, todo el terreno) y «Edificaciones complementarias» en m² (por defecto 0). Sin campo de estacionamientos.
- **Panel de resultados en modo público:** el timbre cambia de «CUMPLE / NO CUMPLE» a «SUMA / RESTA», según si el bienestar sube y el tránsito queda dentro del 5 % de costo social. Primero va la sección **«Bienestar»**, con los KPIs 1 a 3 en formato antes → después y su meta al lado, cada uno con su fuente como en la lista de permisos. El tránsito queda en una sección plegada: «Impacto vial: no requiere IMIV (sin edificaciones)».
- **Mapa:** un anillo de 400 m alrededor del parque y, en verde, los edificios que ganan acceso. El escenario «Diferencia» los muestra solos.
- **Cajetín:** la celda Proyecto dice «Parque, 2,2 ha (público)» y se suma la celda «Población: Censo 2024, 121.587».
- **Pitch:** una lámina con la frase «Misma herramienta, otra pregunta: ¿a cuántos vecinos les cambia la vida?» y la cifra de los edificios que ganan acceso.

## Qué cabe antes del cierre (dom 6 dic, 13:00)

Calculo unas 3 a 4 horas para el parque completo:

1. `apps/model/tipologias.json`: agregar el tipo `parque` con `promotor: "publico"` y `tasa_veh_h_100m2` aplicada solo a las edificaciones complementarias. Marcar colegio y clínica con su promotor.
2. `apps/model/bienestar.py` (nuevo): al levantar el modelo, lee `data/raw/<zona>/osm_base.json` y el límite comunal y precalcula las áreas verdes y los edificios. Por cada proyecto calcula los KPIs 1 a 3 y el 5.
3. `/api/proyecto`: sumar un bloque `bienestar` con los KPIs, sus fuentes y la lista de edificios que ganan acceso.
4. Front: el selector Privado/Público, el formulario del parque, la sección «Bienestar» en `ResultsPanel` y la celda nueva del cajetín.
5. Mapa: el anillo de 400 m y los edificios en verde. Va al final: si no alcanza, se queda fuera.
6. Pasarle a la sesión del pitch las cifras de una corrida real para la lámina.

## Qué queda para después

- **Personas, no edificios:** usar la población por manzana. El Censo 2024 publicó microdatos por comuna y área (INE, 4-12-2025); para manzanas habría que usar el Censo 2017. Bajar esos archivos requiere el visto bueno del equipo.
- **Distancia caminando por la red** (veredas OSM `footway` y calles) en vez de línea recta.
- **La ciclovía** como intervención dibujable sobre un tramo, con el KPI 6.
- **Transcribir los cuadros de tasas del DS 30** (deporte, educación y salud), que en el PDF vienen como imagen.
- **Comparar con el SIEDU oficial** de Conchalí en siedu.ine.cl, para calibrar el cálculo con OSM.
- **Evaluación social completa** con conteos de visitas al parque y el valor del tiempo recreativo.
