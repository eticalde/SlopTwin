# Pitch de Inercia

Material para el pitch de **Inercia**, el nombre de la app (el repo sigue llamándose SlopTwin), en el Hack Infra Futuro 2026, Track 02 «Digital Twins para la movilidad urbana», sponsoreado por Holding Patagónica.

## Qué hay en la carpeta

| Archivo | Qué es |
|---|---|
| [Inercia-pitch.pptx](Inercia-pitch.pptx) | El deck del pitch de 3 minutos: 5 láminas (dolor, mercado, video, por qué nosotros y pedido), con el guion en las notas del orador |
| [SlopTwin-pitch.pptx](SlopTwin-pitch.pptx) | El deck largo, de respaldo: 13 láminas con la paleta de la app (papel, tinta azul, naranja para el proyecto y verde para lo que suma), con el guion de abajo en las notas del orador |
| [investigacion.md](investigacion.md) | Los hallazgos con su fuente: oportunidad financiera, impacto social, partners, sponsors y estimaciones propias. Separa las cifras verificadas de las indirectas y de las estimaciones |
| [capturas/](capturas/) | Capturas de la UI actual del 5-12-2026, para un respaldo si la demo en vivo falla: la vista general de Conchalí con los conteos IMIV y el Metro, el mall con su resultado y su barrido, el parque en modo público y Bogotá |

**Las cifras de las láminas** son todas verificadas, y cada lámina lleva su fuente al pie. Los precios del modelo de negocio son una propuesta nuestra, y la lámina lo dice.

**Antes de presentar:**

- Agreguen los nombres del equipo en la última lámina.
- No nombren a Inkling como modelo de Velum Labs: en el sitio del evento Velum Labs es organizador e Inkling no aparece (ver [investigacion.md](investigacion.md#42-lo-que-sabíamos-y-no-se-confirmó)).

## Guion del pitch (3 minutos, con el video adentro)

Deck: [Inercia-pitch.pptx](Inercia-pitch.pptx), 5 láminas con el guion en las notas del orador. El deck largo de 13 láminas queda como respaldo para preguntas. El video dura 60 segundos como máximo y se narra en vivo, salvo que se le alcance a grabar la voz.

| # | Tiempo | Lámina | Qué se dice |
|---|---|---|---|
| 1 | 25 s | Dolor | «Quien construye un mall, un colegio o un edificio descubre su impacto vial tarde. Diseña con supuestos, contrata el informe, la SEREMITT lo observa y vuelve a empezar. Tres de cada cuatro informes se reingresan, tres de cada cuatro exceden el plazo legal, y uno Mayor demora 166 días.» |
| 2 | 30 s | Mercado | «En Chile se aprueban unos 635 informes viales al año. Si cada proyecto evalúa tres terrenos antes de elegir, si cien equipos consultores usan la herramienta y si las 345 comunas la tienen para revisar, a nuestro precio de lista son 135 mil UF: unos 5 millones de dólares al año. Es el techo, con adopción total. Para un solo proyecto la cuenta es más simple: una ronda de observaciones le cuesta a un mall como El Cortijo unos 320 mil dólares; evaluarlo antes cuesta mil. Las mismas reglas, cambiadas por las de Bogotá, Lima o Ciudad de México, multiplican el mercado.» |
| 3 | 60 s | Video | Ver la tabla de abajo |
| 4 | 25 s | Por qué nosotros | «Los datos del tránsito de Chile están encerrados en miles de PDF. Nosotros ya los estamos sacando: catalogamos 3.523 informes aprobados y usamos los conteos de nueve. Cada estudio que sumamos calibra las calles vecinas. Con eso se puede anticipar qué va a pedir el revisor, y guardar lo que nadie guarda: lo que se predijo contra lo que pasó. Y si el municipio revisa con Inercia, el titular quiere llegar con lo mismo.» |
| 5 | 10 s | Pedido | «Les pedimos tres cosas: los datos de El Cortijo para calibrar el caso real, dos consultoras para pilotear y un municipio que quiera revisar con datos. Gracias.» |

### El video, toma por toma

Cada toma muestra, sin decirlo, por qué esto no es trivial.

| Segundos | Qué se ve | Qué se narra | Qué demuestra |
|---|---|---|---|
| 0 a 10 | Se dibuja el terreno y se elige «mall»; aparece el veredicto | «Dibujo el terreno, digo que es un mall, y en menos de un segundo tengo el veredicto.» | Velocidad |
| 10 a 22 | Se mueve el acceso; el mapa se recalcula | «Muevo el acceso a la caletera y el mapa se recalcula solo.» | Es un modelo, no una animación |
| 22 a 34 | Se activa la capa de conteos | «El tránsito de fondo no es inventado: son los conteos de 32 cruces de estudios ya aprobados en la comuna.» | Datos reales |
| 34 a 46 | Se abre una exigencia con su norma | «Cada exigencia viene con su artículo.» | Trazabilidad |
| 46 a 60 | Barrido de tamaños | «Y el barrido prueba cientos de tamaños: caben 38 mil metros cuadrados con cualquiera de los tres accesos. Esa respuesta hoy llega después de meses.» | La respuesta que vale |

No afirmen precisión del modelo: el argumento es que cada cifra se puede rastrear hasta su fuente.

### De dónde sale el número de mercado

Es el mercado total alcanzable en Chile, a precio de lista y con adopción total. No es una proyección de ventas.

| Quién paga | Cuántos | Precio | Al año |
|---|---|---|---|
| Titulares | 635 informes al año × 3 terrenos evaluados por proyecto | 25 UF por terreno | 47.600 UF |
| Consultoras | 100 equipos | 30 UF al mes | 36.000 UF |
| Municipios | 345 comunas | 150 UF al año | 51.750 UF |
| **Total** | | | **Unas 135.000 UF, cerca de US$ 5 MM** |

- **Medido:** los 635 informes al año (catálogo propio, 2022 a 2025) y las 345 comunas.
- **Supuestos nuestros:** los 3 terrenos por proyecto, los 100 equipos (el catálogo trae unos 800 nombres de consultoras y consultores), los precios en UF y la UF a unos US$ 40.
- **El caso:** un mall de US$ 25,2 MM × 10 % anual de costo de capital × 46 días (mediana de 166 días en un IMIV Mayor contra 120 legales) da unos US$ 320 mil por ronda de observaciones. El 10 % es un supuesto.

### El moat, si preguntan

Hoy la ventaja real es la primera; las otras tres son el camino.

- **Los datos están encerrados en PDF.** Ya hay 3.523 informes catalogados y conteos de 9 estudios en el mapa. Cada estudio nuevo calibra las calles vecinas.
- **Nadie sabe qué va a observar el revisor.** La aprobación va de 62 % a 97 % según la región, y ese criterio vive en pocas consultoras: las cinco primeras firman el 29 % de los informes.
- **Nadie mide después.** No encontramos estudios que comparen lo que predijo un IMIV con lo que pasó.
- **Tres lados, un modelo.** Si el municipio revisa con Inercia, titular y consultora llegan con lo mismo.

## Lema

Propuesta: **«Corrige el rumbo antes de que el taco tome inercia.»**

La idea: lo que se mueve sigue moviéndose. Un mall que abre con un mal acceso deja un taco que se queda, y una mitigación mal evaluada se arrastra por años. Inercia sirve para cambiar el rumbo cuando todavía es barato: antes de diseñar. El lema no aparece en las láminas; se puede decir al abrir o al cerrar. Otra opción, más corta: «Lo que se diseña mal, se arrastra por años».

## Preguntas que pueden hacer

- **¿Reemplaza al consultor?** No. Un IMIV Intermedio o Mayor lo firma un consultor inscrito en el RECIMIV, y la modelación oficial usa herramientas validadas. Inercia es prefactibilidad y diseño: le entrega al consultor un proyecto que ya cumple.
- **¿Los datos son reales?** Las calles (OpenStreetMap), los buses y paraderos (GTFS DTPM y TransMilenio) y el catálogo de IMIV sí lo son. En Conchalí, el tránsito de autos sale de los conteos de 32 cruces de tres estudios viales aprobados (47 tramos medidos), y en Santiago centro, de 52 cruces de seis estudios. El resto de las calles se estima y se calibra con esos conteos por tipo de calle. En Bogotá, el tránsito de autos todavía es sintético.
- **¿De dónde sale la tasa de autos del mall?** Es un supuesto por calibrar con el MTT (2,5 autos/h por cada 100 m²), y la app lo muestra al lado del resultado.
- **¿Qué tan confiables son las cifras del parque?** Son edificios con etiqueta residencial en OpenStreetMap, no personas, y la distancia es en línea recta. Los 215 edificios son casi todos de una villa que OpenStreetMap tiene muy bien mapeada. Lo siguiente es usar la población por manzana y caminar por la red.
- **¿Cuánto vale el mercado?** Unos US$ 5 MM al año en Chile para la herramienta, a precio de lista y con adopción total (el cálculo está arriba). Aparte, la elaboración de los IMIV mueve entre $1.200 y $20.000 MM al año, según la sección 6 de [investigacion.md](investigacion.md#6-estimaciones-propias-e).
- **¿Funciona fuera de Chile?** El mapa ya corre en Bogotá. Para tramitar allá hay que cambiar las reglas del DS 30 por las del Estudio de Tránsito y el EDAU (Resolución 132490 de 2023).
