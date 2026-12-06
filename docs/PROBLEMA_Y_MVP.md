# El Cortijo: planificar la apertura del mall sin trasladarle el taco a Conchalí

Definición del problema, solución, MVP y guion de la demo, enfocados en quien financia el track: **Grupo Patagónica**. El contexto del grupo está en [Grupo_Patagonica_digital_twins_movilidad.md](Grupo_Patagonica_digital_twins_movilidad.md). El reglamento del IMIV y el diseño de los agentes están en [IMIV.md](IMIV.md). Cómo esto se vuelve una herramienta para otros problemas está en [GENERALIZACION.md](GENERALIZACION.md).

## 1. El problema

**Grupo Patagónica quiere abrir un mall abierto de US$ 25,2 MM en El Cortijo (Conchalí) y está esperando el permiso de obras.** En Chile, el instrumento con que se planifica el impacto vial de un proyecto así es el **Informe de Mitigación de Impacto Vial (IMIV)**. Un mall de este tamaño casi seguro necesita un IMIV Mayor, que exige:

- Modelar la red del entorno.
- Proyectar la demanda al año siguiente de la apertura.
- Mostrar que, con las medidas de mitigación, el costo social de la red no sube más de 5 % y ninguna pista pasa del 85 % de saturación.

Hoy ese informe lo hace un consultor, en un proceso lento y secuencial:

1. Se diseñan los accesos con supuestos.
2. Se mide y se modela.
3. Se ingresa el informe.
4. La SEREMITT tiene 60 días para pronunciarse. Si observa el informe, se corrige y el plazo vuelve a correr.

Cuando el modelo muestra que un acceso no funciona, el diseño ya está avanzado y cambiarlo cuesta caro.

Lo que está en juego para el grupo:

- **El permiso:** cada ronda de observaciones del IMIV atrasa la apertura.
- **Los vecinos:** si los autos del mall se meten por los pasajes de las villas, el proyecto gana oposición.
- **El diseño:** los accesos, los estacionamientos y la logística se deciden ahora y después cuesta mucho cambiarlos.
- **El negocio:** a los arrendatarios hay que mostrarles cuánta gente pasa y cuánta se puede captar, frente a Mall Plaza Norte, que está a 1,5 km.

Es la pregunta del track, con nombre y apellido: **¿cómo se planifica la apertura de El Cortijo para que su taco no se vaya a las calles de Conchalí, y cómo se demuestra en el IMIV?**

### El lugar

Referencia: DKo Home, Av. Américo Vespucio 2288, Conchalí (el terreno exacto del mall está por confirmar).

| Elemento | Distancia | Por qué importa |
|---|---|---|
| Caletera de Américo Vespucio | 80 m | El acceso natural del mall |
| Autopista Vespucio Norte | 120 m | Colas en las salidas hacia la caletera |
| Metro Los Libertadores (Línea 3) | 350 m | Los clientes que llegan caminando desde el Metro |
| Autopista Central | 400 m | El argumento de ubicación del proyecto |
| Av. Independencia | 530 m | Corredor de buses; medimos su velocidad con Croma |
| Bodegas del parque industrial (Walmart, BBosch, Unilever, Ward Van Lines) | 300 a 700 m | Camiones compartiendo las mismas calles que los clientes |
| Mall Plaza Norte | 1,5 km | La competencia, y un polo de taco que ya existe |
| Plaza Premium Panamericana (Fashion's Park), US$ 40 MM y 58.356 m², con permiso desde septiembre de 2025 | Mismo nudo | Otro mall que carga el mismo cruce: la situación base del IMIV debería incluirlo (por confirmar ubicación exacta) |

## 2. La solución

**Un gemelo digital de El Cortijo y su entorno, con agentes que usan el gemelo para planificar la apertura y redactar el borrador del IMIV.** El equipo del proyecto prueba accesos y mitigaciones en días, no en meses, y llega al consultor con un diseño que ya cumple los criterios del reglamento.

| Etapa del gemelo | Qué hace en El Cortijo | Capítulo del IMIV que alimenta |
|---|---|---|
| Medir | Mide la velocidad real de los buses en Vespucio, Independencia, Cardenal Caro y Vivaceta con Croma y las etapas bip! | Situación actual |
| Replicar | Reproduce el tránsito de hoy en la red de Conchalí, calibrado con esas velocidades | Situación actual y situación base |
| Simular | Agrega los viajes del mall en los períodos críticos y prueba accesos y mitigaciones | Situación con proyecto y con proyecto mitigado |
| Decidir | Los agentes revisan los criterios del reglamento, eligen las medidas y redactan el informe | Cuantificación de impactos y borrador completo |

### La feature principal: «Generar IMIV»

La persona que lo usa es el gerente del proyecto inmobiliario o el consultor que prepara el IMIV.

**Primero dibuja el terreno en el mapa y dice qué es** («mall»). El formulario se llena con valores que salen del terreno y del tipo, y los ajusta:

- Superficie construida y usos.
- Estacionamientos.
- La calle del acceso vehicular.
- Año de apertura.

Al lado ve qué le van a exigir a un mall (IMIV, DIA o EIA, permiso de edificación) y con qué KPIs. El flujo general, para cualquier tipo de proyecto, está en [GENERALIZACION.md](GENERALIZACION.md#2-el-flujo-del-terreno-a-los-kpis).

**Después aprieta «Generar IMIV» y ve trabajar a los agentes, cada uno con su capítulo:**

1. **Proyecto y categoría:** estima los flujos con las tasas oficiales y dice «IMIV Mayor; períodos críticos: punta de mediodía del sábado, punta de tarde del sábado y punta de tarde laboral».
2. **Área de influencia y situación actual:** traza las rutas de entrada y salida sobre el mapa y describe la situación de hoy con el gemelo y los buses medidos con Croma.
3. **Escenarios:** corre la situación base y la situación con proyecto. El mapa muestra la diferencia, calle por calle.
4. **Impactos y mitigación:** revisa los criterios del reglamento:
   - Si el costo social sube más de 5 % o alguna pista pasa el 85 % de saturación, prueba medidas, como el acceso por la caletera, la reprogramación de semáforos o el paso peatonal al Metro.
   - Corre el escenario mitigado y repite hasta cumplir.
5. **Revisor:** lee el borrador como lo haría la SEREMITT y anota lo que falta.
6. **Redactor:** entrega el borrador del IMIV con el índice del reglamento, los mapas, las tablas y el anexo digital.

Ningún agente inventa números: cada cifra sale del gemelo y cada exigencia cita su artículo. El borrador no reemplaza al consultor inscrito ni las mediciones de terreno, pero le ahorra el trabajo de iterar el diseño a ciegas.

Al lado del mapa quedan los indicadores, que son los del reglamento más la pregunta del track:

| Indicador | Qué responde |
|---|---|
| Aumento del costo social de la red, por período (umbral 5 %) | ¿Cumple el criterio de semejanza del IMIV? |
| Saturación máxima y tramos sobre 85 % | ¿Dónde se forma la cola? |
| Porcentaje del tránsito nuevo que pasa por calles locales | ¿Se le traslada el taco a los vecinos? |
| Velocidad de los buses en Independencia y Vespucio | ¿Perjudica al transporte público? |
| Personas por hora que pasan frente al mall | Lo que se le muestra a los arrendatarios |

## 3. El MVP

**Entra:**

- El mapa que ya existe (d3), centrado en El Cortijo y Conchalí. *Hecho.*
- Dibujar el terreno en el mapa, elegir el tipo de proyecto y simularlo en vivo, en menos de un segundo. *Hecho.*
- Un catálogo de cinco tipos de proyecto (mall, clínica, jardín infantil, colegio y edificio de departamentos), cada uno con sus características, tasas, permisos y KPIs. *Hecho, con los permisos por verificar.*
- La lista de lo que le van a exigir al proyecto, con la norma de cada exigencia, y los KPIs que el gemelo no simula marcados como «exigido, no simulado». *Hecho.*
- La revisión del 5 % y del 85 % hecha por código. *Hecho.*
- El modo de diferencias en el mapa y el panel de indicadores. *Hecho.*
- Los escenarios de El Cortijo calculados de antemano: sin mall, acceso por calle local, acceso por la caletera y caletera con mitigación automática. *Hecho, pero ya no se muestran en el mapa:* la UI deja solo el proyecto nuevo, y El Cortijo se muestra dibujándolo. Quedan como base para la mitigación automática.
- El agente que verifica los permisos leyendo la normativa de `data/normativa/` y cita el artículo. *Por hacer.*
- El barrido: probar cientos de combinaciones de características y mostrar cuáles cumplen y qué cuesta cada una. *Por hacer.*
- Los seis agentes del IMIV en `apps/agent`, con su panel en el front, y el borrador del IMIV en Markdown y PDF. *Por hacer.*
- La velocidad real de los buses desde Croma, para calibrar. *Las lecturas existen; falta usarlas en el modelo.*

**No entra:**

- La mitigación automática sobre un proyecto dibujado: por ahora corre solo en los escenarios de El Cortijo.
- Los semáforos reales: se suponen ciclos razonables.
- Las mediciones de terreno propias. Sí podemos usar los conteos que vienen en los IMIV aprobados de la zona (ver `apps/imiv`).
- El plano 1:1.000 de las medidas.
- Los KPIs ambientales, de ruido y de sombra: se listan como exigencias, pero no se calculan.

**Supuestos que vamos a decir en voz alta:**

- La demanda de autos de hoy es sintética. Falta calibrarla con la velocidad de los buses y con los conteos de los IMIV aprobados.
- El costo social se aproxima con los vehículos-hora.
- Las tasas de viajes de cada tipo de proyecto son supuestos de trabajo, por contrastar con las tablas del reglamento y con los IMIV aprobados de Conchalí.
- Si el proyecto tiene menos estacionamientos que la referencia, los viajes en auto bajan con elasticidad 0,5.
- La superficie del mall es un supuesto hasta que Patagónica la confirme.

**Lo que hoy da el modelo, sin maquillar:** ningún escenario cumple, ni siquiera el mitigado, porque la base sintética sale muy saturada en la punta de la tarde: cerca de 6 de cada 10 tramos del área pasan la capacidad. Con la base así, casi cualquier proyecto empeora tramos que ya estaban saturados. La calibración es lo que destraba la historia «no cumple → mitigación → cumple».

### Cómo se conecta con lo que ya hay

El front ya lee `network.json` (velocidad y flujo por tramo cada 15 minutos). Cada escenario es otro `network.json` con los mismos `id`, pero solo trae los tramos que cambian:

- `public/data/scenarios.json`: los escenarios de El Cortijo con su nombre, sus supuestos, sus medidas y sus indicadores. Lo escribe `apps/model/correr.py`.
- `public/data/scenarios/<id>/network.json`: un archivo por escenario.
- `apps/model/servidor.py`: simula en vivo un proyecto dibujado. El front le habla por `/api/proyecto` y recibe los indicadores, las exigencias y la capa del mapa en el mismo formato.
- `apps/model/tipologias.json`: el catálogo de tipos de proyecto.
- `data/normativa/`: el texto de las leyes, decretos y dictámenes que aplican, para el agente de permisos.
- `data/imiv/catalogo.csv`: los 3.523 IMIV, EISTU e IVB aprobados en Chile; 13 son de Conchalí. Sus carpetas traen conteos de flujo reales.
- `data/imiv/<proyecto>/run.json`, `imiv.md` e `imiv.json`: lo que van a escribir los agentes.

El detalle de los campos está en [IMIV.md](IMIV.md#cómo-se-conecta-con-el-resto-del-repo).

## 4. Guion de la demo (3 minutos)

1. **El problema (20 s).** «Patagónica va a abrir un mall de US$ 25 MM en El Cortijo. Para el permiso necesita un IMIV Mayor: demostrar que su taco no colapsa Conchalí. Hoy eso toma meses de idas y vueltas.»
2. **El gemelo de hoy (25 s).** Mapa de El Cortijo un sábado a mediodía, con la cinta del día corriendo. Los buses de Independencia se mueven a la velocidad que medimos en vivo con Croma. «Esto es Conchalí hoy, calibrado con datos reales.»
3. **Se dibuja el mall (30 s).** Se dibuja el terreno junto a DKo y se elige «Mall o centro comercial». Al lado aparece lo que le van a exigir: IMIV Mayor, DIA o EIA en el SEIA y permiso de edificación, cada uno con su norma. Se simula y el mapa muestra hacia qué calles se van los autos. Se bajan los estacionamientos y se cambia la calle del acceso: los indicadores se mueven en vivo. «Generar IMIV.»
4. **Los agentes trabajan (50 s).** El panel muestra a cada agente:
   - La categoría: IMIV Mayor.
   - Las rutas de entrada y salida dibujándose en el mapa.
   - La situación con proyecto: los pasajes de la villa se ponen rojos. El costo social sube 11 % y hay tres tramos sobre 85 %: no cumple.
   - El agente de mitigación prueba el acceso por la caletera y la reprogramación de semáforos: baja a 7 %. Suma el paso peatonal al Metro y la prioridad para buses: baja a 4 % y ningún tramo pasa del 85 %. Cumple.

   Estas cifras son de ejemplo; las reales salen del gemelo.
5. **El borrador (30 s).** Se abre el IMIV: índice del reglamento, mapas de diferencias, tabla de escenarios y la lista del revisor con lo que falta para ingresarlo (mediciones de terreno, certificado de informaciones previas, plano 1:1.000). «Esto es lo que el consultor recibe el lunes, con un diseño que ya cumple.»
6. **Se replica (25 s).** Se cambia el tipo a «Colegio» en el mismo terreno: cambian las exigencias, los períodos críticos y los KPIs. «El mismo gemelo sirve para cualquier proyecto que entre al SEIM, y para el próximo DKo en Concepción o Viña del Mar.»

## 5. Plan hasta el domingo 13:00

**Hecho al sábado 5, 21:00:** modelo rápido con indicadores del IMIV, escenarios de El Cortijo, modo de diferencias, dibujo del terreno con simulación en vivo, catálogo de tipos, normativa descargada y catálogo de IMIV aprobados.

| Orden | Qué | Para qué |
|---|---|---|
| 1 | Calibrar la demanda base con la velocidad de los buses de Croma y con los conteos de los IMIV aprobados de Conchalí | Sin esto nada cumple y la demo no tiene final feliz |
| 2 | Agente de permisos: lee `data/normativa/` y confirma o corrige cada exigencia del catálogo, con el artículo | Quitar los «por verificar» y mostrar el agente trabajando |
| 3 | Barrido de características: superficie, estacionamientos y acceso | Mostrar qué combinaciones cumplen y qué cuesta cada una |
| 4 | Mitigación automática sobre el proyecto dibujado | Cerrar el ciclo «no cumple → medidas → cumple» en vivo |
| 5 | Agentes del IMIV y redactor del borrador, con su panel | El entregable para el consultor |
| 6 | Pulir la demo, ensayar el guion y grabar una corrida de respaldo | Que funcione en el escenario |

## 6. Riesgos

| Riesgo | Cómo lo manejamos |
|---|---|
| No sabemos el tamaño exacto del mall ni sus accesos | Lo dejamos como parámetro y se lo preguntamos a los mentores de Patagónica |
| La demanda de autos es sintética y sale tan saturada que ningún escenario cumple | La calibramos con la velocidad de los buses y con los conteos de los IMIV aprobados de la zona, y lo decimos en el pitch |
| Calibrar el volumen de autos con la velocidad de los buses no funciona con tránsito liviano | Volumen con los conteos de los IMIV aprobados; velocidad de punta con un proveedor de mapas a hora futura; buses solo para validar en vivo. Detalle en [apps/model/README.md](../apps/model/README.md#cómo-calibrar-la-base-revisión-de-métodos-5-12-2026) |
| Una exigencia del catálogo está mal citada | Queda «por verificar» hasta que el agente la confirme en el texto de `data/normativa/` |
| Las tasas de viajes son inciertas | Las contrastamos con las tablas del reglamento y con los IMIV aprobados, y mostramos los supuestos al lado de los resultados |
| Un agente escribe una cifra que no salió del gemelo | Las cifras se insertan desde `imiv.json` y el revisor rechaza cualquier número sin fuente |
| La corrida de los agentes falla o se demora en vivo | Grabamos una corrida completa y la reproducimos desde `run.json` |
| El jurado pregunta si esto reemplaza al consultor | No: el IMIV Mayor lo firma un consultor inscrito y la modelación oficial usa herramientas validadas por la UOCT y SECTRA. Esto es planificación y prefactibilidad |
| Hoy es sábado de diciembre: las lecturas de Croma no representan un día laboral, y diciembre ni siquiera cuenta como temporada para el IMIV | Usamos las etapas bip! para el día laboral y Croma para mostrar el «en vivo» |

## 7. Preguntas para Patagónica

Si en el evento hay mentores del grupo, estas respuestas mejoran mucho el gemelo:

1. ¿Cuál es la superficie construida, la superficie arrendable y cuántos estacionamientos tiene el proyecto?
2. ¿Dónde están previstos los accesos y la entrada de la logística?
3. ¿Tienen conteos de visitas o de autos de DKo Home El Cortijo, por hora o por día?
4. ¿Ya ingresaron al SEIM? ¿Qué categoría les dio, y tienen un consultor trabajando en el IMIV?
5. ¿Qué mitigaciones les pidieron o esperan que les pidan?
