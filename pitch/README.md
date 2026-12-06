# Pitch de Inercia

Material para el pitch de **Inercia**, el nombre de la app (el repo sigue llamándose SlopTwin), en el Hack Infra Futuro 2026, Track 02 «Digital Twins para la movilidad urbana», sponsoreado por Holding Patagónica.

## Qué hay en la carpeta

| Archivo | Qué es |
|---|---|
| [SlopTwin-pitch.pptx](SlopTwin-pitch.pptx) | El deck: 13 láminas con la paleta de la app (papel, tinta azul, naranja para el proyecto y verde para lo que suma), con el guion de abajo en las notas del orador |
| [investigacion.md](investigacion.md) | Los hallazgos con su fuente: oportunidad financiera, impacto social, partners, sponsors y estimaciones propias. Separa las cifras verificadas de las indirectas y de las estimaciones |
| [capturas/](capturas/) | Capturas de la UI actual del 5-12-2026, para un respaldo si la demo en vivo falla: la vista general de Conchalí con los conteos IMIV y el Metro, el mall con su resultado y su barrido, el parque en modo público y Bogotá |

**Las cifras de las láminas** son todas verificadas, y cada lámina lleva su fuente al pie. Los precios del modelo de negocio son una propuesta nuestra, y la lámina lo dice.

**Antes de presentar:**

- Agreguen los nombres del equipo en la última lámina.
- No nombren a Inkling como modelo de Velum Labs: en el sitio del evento Velum Labs es organizador e Inkling no aparece (ver [investigacion.md](investigacion.md#42-lo-que-sabíamos-y-no-se-confirmó)).

## Guion del pitch (4 minutos y medio)

El tiempo de cada lámina va entre paréntesis. Si hay demo en vivo, va en las láminas 4 y 5 y reemplaza las capturas; recorten las láminas 10 y 11 para compensar.

### 1. Portada (15 s)

«Esto es Inercia, un gemelo digital del tránsito que corre en el navegador. Dibujas tu proyecto en el mapa y en un minuto sabes cuánto taco genera, qué IMIV te toca y qué permisos te van a pedir. Y si el proyecto es público, a cuántos vecinos les cambia la vida.»

### 2. El problema (30 s)

«Hoy, quien quiere construir un mall, un colegio o un edificio descubre su impacto vial tarde. Diseña con supuestos, contrata un IMIV, la SEREMITT lo observa y vuelve a empezar. Tres de cada cuatro IMIV exceden el plazo legal y tres de cada cuatro se reingresan al menos una vez. Un IMIV Mayor demora 166 días de mediana y trae, en promedio, 26 medidas de mitigación. Cuando el modelo dice que un acceso no funciona, el diseño ya está avanzado y cambiarlo es caro.»

### 3. La solución (25 s)

«Inercia da vuelta el orden. Primero dibujas el terreno y dices quién lo promueve y qué es: mall, clínica, jardín, colegio, edificio o parque. El gemelo calcula los autos en la hora punta, la categoría del IMIV y el costo social, pone un timbre de «cumple» o «no cumple» según los criterios del DS 30 y te lista lo que te van a exigir, cada exigencia con su norma. Después pruebas tamaños y accesos, y comparas el mapa sin proyecto, con proyecto y la diferencia.»

### 4. La demo: un mall (35 s)

«Este es un mall de 25.600 metros cuadrados al lado del Metro Conchalí, a la hora punta de la tarde. Genera 640 autos por hora: IMIV Mayor. El tránsito de fondo sale de los conteos de 32 cruces de tres IMIV aprobados de la comuna, y el resto de las calles se calibra con ellos. Con esos datos, el costo social sube 0,3 %, ningún tramo pasa el 85 % de saturación por el proyecto, y el barrido muestra que caben más de 38 mil metros cuadrados con cualquiera de los tres accesos. Hoy esa respuesta llega después de meses de tramitación; con Inercia llega antes de diseñar.»

### 5. La demo: un parque público (25 s)

«La misma herramienta responde la pregunta del Estado. Cambiamos a modo público y dibujamos un parque de casi dos hectáreas. No genera autos, así que no requiere IMIV, y el timbre dice «suma»: 215 edificios residenciales pasan a tener un área verde a menos de 400 metros, y en la comuna la cercanía sube de 66 a 99 %. El área verde por habitante, en cambio, apenas pasa de 2,2 a 2,4 metros cuadrados, y la meta es 10: a Conchalí le faltan unas 95 hectáreas. Contamos edificios de OpenStreetMap, no personas, y en línea recta.»

### 6. Por qué ahora (20 s)

«Hay cuatro razones para hacerlo ahora. El IMIV rige desde 2021 y sus criterios son números que se pueden revisar por código. Los datos ya son públicos: 3.523 informes aprobados con sus conteos, el GTFS de Santiago y de Bogotá, OpenStreetMap y Croma. Hay presión por acelerar: la permisología costó 0,9 % del PIB en 2025, y la Ley Marco de Autorizaciones Sectoriales promete 30 % menos tiempo. Y la IA ya lee decretos: la CChC y CENIA pilotean Revi en las DOM.»

### 7. Oportunidad (20 s)

«En Chile se aprueban unos 635 informes viales al año. En licitaciones públicas un IMIV se paga entre 2 y 28 millones de pesos, y la permisología ya es 12,2 % del precio de una vivienda. En el SEIA, cada día de atraso le cuesta a la cartera un millón y medio de dólares. Cada IMIV se itera a ciegas, y ahí entramos nosotros.»

### 8. Impacto social (20 s)

«El taco lo pagan los vecinos: en Santiago se pierden 125 horas al año en la hora punta, y en Bogotá el transporte genera el 41 % de los gases de efecto invernadero. Las mitigaciones se exigen y nadie las mide después: 22 municipios recaudaron 834 millones en aportes que no se gastaron en movilidad. Y la comuna que recibe el mall es la que menos recursos tiene para revisarlo: Vitacura tiene 3,3 veces más presupuesto por habitante que Conchalí. Un gemelo abierto le muestra al municipio y a los vecinos por dónde van a pasar los autos.»

### 9. Modelo de negocio (20 s)

«Cobramos según quién decide. Al titular, por proyecto: 25 UF por terreno evaluado. A las consultoras IMIV, una suscripción por equipo de 30 UF al mes. A los municipios, una licencia anual para revisar los IMIV que les llegan y evaluar sus propios proyectos, gratis para pilotos en comunas como Conchalí. Son precios por validar, y los comparamos con Replica y Remix, que se venden entre 27 y 56 mil dólares al año a una sola agencia de transporte.»

### 10. Competencia (10 s)

«No competimos con PTV ni con Aimsun: eso lo usa el consultor para la modelación oficial. Nosotros llegamos antes, para quien decide el proyecto. No encontramos otro producto que junte la categoría del IMIV, los criterios de mitigación y los permisos.»

### 11. Partners y sponsors (15 s)

«Para Holding Patagónica, El Cortijo es el caso: probar el acceso desde Vespucio Norte antes de ingresar el IMIV. Para la CChC, complementamos a Revi con la parte de movilidad. Con Croma verificamos normas en Ley Chile, y el recolector de velocidad real de los buses está listo para correr apenas tengamos la key. Payku cobra los estudios y las suscripciones. Afuera buscamos a la Secretaría de Movilidad de Bogotá.»

### 12. Roadmap (15 s)

«Hoy tenemos tres zonas funcionando, con conteos reales en Conchalí y el modo público. De enero a marzo sumamos más conteos, el agente que verifica cada permiso y la ciclovía en el modo público. El primer semestre de 2027 hacemos pilotos pagados con dos consultoras y Conchalí, y el segundo semestre escalamos a todas las comunas y a Bogotá.»

### 13. Cierre (15 s)

«Antes de diseñar, simula. En el tránsito todo tiene inercia: un acceso mal pensado o una mitigación mal evaluada se arrastran por años. Les pedimos tres cosas: los datos de El Cortijo para calibrar el caso real, dos consultoras para pilotear y un municipio que quiera revisar IMIV y evaluar sus proyectos con datos. Gracias.»

## Lema

Propuesta: **«Corrige el rumbo antes de que el taco tome inercia.»**

La idea: lo que se mueve sigue moviéndose. Un mall que abre con un mal acceso deja un taco que se queda, y una mitigación mal evaluada se arrastra por años. Inercia sirve para cambiar el rumbo cuando todavía es barato: antes de diseñar. El lema no aparece en las láminas; se puede decir al abrir o al cerrar. Otra opción, más corta: «Lo que se diseña mal, se arrastra por años».

## Preguntas que pueden hacer

- **¿Reemplaza al consultor?** No. Un IMIV Intermedio o Mayor lo firma un consultor inscrito en el RECIMIV, y la modelación oficial usa herramientas validadas. Inercia es prefactibilidad y diseño: le entrega al consultor un proyecto que ya cumple.
- **¿Los datos son reales?** Las calles (OpenStreetMap), los buses y paraderos (GTFS DTPM y TransMilenio) y el catálogo de IMIV sí lo son. En Conchalí, el tránsito de autos sale de los conteos de 32 cruces de tres estudios viales aprobados (47 tramos medidos), y en Santiago centro, de 52 cruces de seis estudios. El resto de las calles se estima y se calibra con esos conteos por tipo de calle. En Bogotá, el tránsito de autos todavía es sintético.
- **¿De dónde sale la tasa de autos del mall?** Es un supuesto por calibrar con el MTT (2,5 autos/h por cada 100 m²), y la app lo muestra al lado del resultado.
- **¿Qué tan confiables son las cifras del parque?** Son edificios con etiqueta residencial en OpenStreetMap, no personas, y la distancia es en línea recta. Los 215 edificios son casi todos de una villa que OpenStreetMap tiene muy bien mapeada. Lo siguiente es usar la población por manzana y caminar por la red.
- **¿Cuánto vale el mercado?** Nuestra estimación, y es una estimación, va de $1.200 a $20.000 MM al año solo en elaboración de IMIV en Chile. El cálculo está en la sección 6 de [investigacion.md](investigacion.md#6-estimaciones-propias-e).
- **¿Funciona fuera de Chile?** El mapa ya corre en Bogotá. Para tramitar allá hay que cambiar las reglas del DS 30 por las del Estudio de Tránsito y el EDAU (Resolución 132490 de 2023).
