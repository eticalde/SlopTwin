# El Cortijo: abrir el mall sin trasladarle el taco a Conchalí

Definición del problema, solución, MVP y guion de la demo, enfocados en quien financia el track: **Grupo Patagónica**. El contexto del grupo está en [Grupo_Patagonica_digital_twins_movilidad.md](Grupo_Patagonica_digital_twins_movilidad.md); lo que sigue toma su hipótesis más fuerte, el mall abierto de El Cortijo.

## 1. El problema

**Grupo Patagónica quiere abrir un mall abierto de US$ 25,2 MM en El Cortijo (Conchalí) y está esperando el permiso de obras.** Un proyecto que atrae tantos viajes tiene que presentar un Informe de Mitigación de Impacto Vial (IMIV) y comprometer medidas de mitigación. Hoy esas medidas se discuten con supuestos: nadie puede mostrar, calle por calle, qué pasa el día que abra.

Lo que está en juego para el grupo:

- **El permiso:** si la municipalidad o la SEREMITT ven riesgo de taco, piden más mitigaciones o retrasan la aprobación.
- **Los vecinos:** si los autos del mall se meten por los pasajes de las villas, el proyecto gana oposición.
- **El diseño:** los accesos, los estacionamientos y la logística se deciden ahora y después cuesta mucho cambiarlos.
- **El negocio:** a los arrendatarios hay que mostrarles cuánta gente pasa y cuánta se puede captar, frente a Mall Plaza Norte, que está a 1,5 km.

Es exactamente la pregunta del track, con nombre y apellido: **¿cómo abre El Cortijo sin que su taco se vaya a las calles de Conchalí?**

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

## 2. La solución

**Un gemelo digital de El Cortijo y su entorno, para decidir cómo abrir el mall antes de construirlo.** Responde las cuatro preguntas de un gemelo:

| Etapa | Qué hace en El Cortijo | Con qué datos |
|---|---|---|
| Medir | Mide la velocidad real de los buses en Vespucio, Independencia, Cardenal Caro y Vivaceta | Croma en vivo (9 paraderos ya configurados) y etapas bip! |
| Replicar | Reproduce el tránsito de hoy en la red de Conchalí, calibrado con esas velocidades | OSM, GTFS y demanda calibrada |
| Simular | Agrega los viajes del mall según el día y la hora, y prueba accesos y mitigaciones | Parámetros del proyecto (superficie, estacionamientos, accesos) |
| Decidir | Entrega la comparación de escenarios y una ficha con los indicadores para el IMIV | Salida del gemelo |

### La feature principal: el comparador de escenarios de apertura

La persona que lo usa es el gerente del proyecto inmobiliario, o el consultor que prepara el IMIV. Escoge tres cosas y ve el resultado en el mapa:

1. **Cuándo:** día laboral en la punta de la tarde, sábado al mediodía o un peak como Cyber o Navidad.
2. **Cuánto atrae el mall:** visitas por hora según la superficie arrendable y una tasa de generación de viajes (con rango).
3. **Cómo se abre:** acceso por la caletera o por una calle local, cantidad de estacionamientos, conexión peatonal con el Metro y horario de la logística.

El mapa muestra **la diferencia con el escenario sin mall**: qué calles se ponen más lentas y cuánto. Al lado, los indicadores:

| Indicador | Qué responde |
|---|---|
| Vehículos-hora adicionales en la zona | ¿Cuánto taco nuevo genera el mall? |
| Porcentaje del tránsito nuevo que pasa por calles locales | ¿Se le traslada el taco a los vecinos? (la pregunta del track) |
| Cola máxima en la salida de Vespucio Norte hacia la caletera | ¿Se devuelve la cola a la autopista? |
| Velocidad de los buses en Independencia y Vespucio | ¿Perjudica al transporte público? |
| Personas por hora que pasan frente al mall | Lo que se le muestra a los arrendatarios |

Con un botón, el escenario se exporta como **ficha para el IMIV**: supuestos, indicadores y mapa de diferencias de cada alternativa.

## 3. El MVP

**Entra:**

- El mapa que ya existe (d3), recentrado en El Cortijo y Conchalí.
- Tres o cuatro escenarios calculados de antemano: sin mall, con mall y acceso por calle local, y con mall y acceso por la caletera con mitigación.
- Un modo de diferencias en el mapa, el panel de indicadores y el selector de escenarios.
- La velocidad real de los buses desde Croma, para mostrar que el gemelo parte de la calle de hoy.
- La ficha exportable (Markdown o PDF).

**No entra:**

- La simulación corriendo en vivo dentro de la app; los escenarios se calculan antes.
- Los semáforos reales: se suponen ciclos razonables.
- Los conteos vehiculares de la UOCT, porque no son públicos.

**Supuestos que vamos a decir en voz alta:**

- La demanda de autos de hoy es sintética y está calibrada con la velocidad de los buses.
- La tasa de viajes del mall es un parámetro con rango. Si Patagónica entrega conteos de afluencia de DKo Home, se calibra con eso.

### Cómo se conecta con lo que ya hay

El front ya lee `network.json` (velocidad y flujo por tramo cada 15 minutos). Cada escenario es otro `network.json` con los mismos `id`. El modelo escribe un archivo por escenario y el front solo necesita:

- `public/data/scenarios.json`: la lista de escenarios con su nombre, sus supuestos y sus indicadores.
- `public/data/scenarios/<id>/network.json`: un archivo por escenario.

## 4. Guion de la demo (3 minutos)

1. **El problema (20 s).** «Patagónica va a abrir un mall de US$ 25 MM en El Cortijo. Para el permiso necesita mostrar que no colapsa Conchalí. Hoy eso se discute con supuestos.»
2. **El gemelo de hoy (30 s).** Mapa de El Cortijo un viernes a las 19:00, con la cinta del día corriendo. Los buses de Independencia se mueven a la velocidad que medimos en vivo con Croma. «Esto es Conchalí hoy, calibrado con datos reales.»
3. **Se abre el mall (40 s).** Se cambia al escenario «Sábado de Navidad, acceso por calle local». El mapa se pone rojo en la caletera y en los pasajes de la villa vecina. Indicadores: los vehículos-hora adicionales, qué parte del tránsito nuevo pasa por calles locales y el largo de la cola en la salida de Vespucio Norte.
4. **Se prueba una mitigación (40 s).** Escenario «Acceso por la caletera, estacionamiento tarificado y paso peatonal desde el Metro». El mapa de diferencias vuelve casi a gris en los pasajes. La tabla compara los escenarios lado a lado.
5. **La decisión (20 s).** Se exporta la ficha para el IMIV. «Esto es lo que el equipo de Patagónica lleva a la municipalidad.»
6. **Se replica (30 s).** «El mismo gemelo sirve para decidir dónde abrir DKo en Concepción o Viña del Mar, y para la Zona Franca de Punta Arenas cuando lleguen los buses eléctricos.» Ruta: modelo de escenarios, luego datos en vivo, luego optimización con IA.

## 5. Plan hasta el domingo 13:00

| Cuándo | Front | Modelo | Datos |
|---|---|---|---|
| Sábado noche | Recentrar en El Cortijo; selector de escenarios y modo de diferencias | Red de Conchalí en UXsim; demanda base calibrada | Regenerar OSM y GTFS para Conchalí; primera ronda de Croma |
| Madrugada | Panel de indicadores; ficha exportable | Viajes del mall y los tres escenarios; escribir `network.json` por escenario | Segunda ronda de Croma; ubicar el terreno exacto |
| Domingo mañana | Pulir la demo y ensayar el guion | Revisar que los números sean coherentes | Ronda de Croma de día laboral, si alcanza |
| Antes de las 13:00 | Pitch y video de respaldo | — | — |

## 6. Riesgos

| Riesgo | Cómo lo manejamos |
|---|---|
| No sabemos el tamaño exacto del mall ni sus accesos | Lo dejamos como parámetro y se lo preguntamos a los mentores de Patagónica |
| La demanda de autos es sintética | La calibramos con la velocidad de los buses y lo decimos en el pitch |
| La tasa de viajes del mall es incierta | Mostramos un rango (bajo, medio, alto), no un solo número |
| Hoy es sábado: las lecturas de Croma no representan un día laboral | Usamos las etapas bip! para el día laboral y Croma para mostrar el «en vivo» |

## 7. Preguntas para Patagónica

Si en el evento hay mentores del grupo, estas respuestas mejoran mucho el gemelo:

1. ¿Cuál es la superficie arrendable y cuántos estacionamientos tiene el proyecto?
2. ¿Dónde están previstos los accesos y la entrada de la logística?
3. ¿Tienen conteos de visitas o de autos de DKo Home El Cortijo, por hora o por día?
4. ¿Ya tienen un IMIV en curso? ¿Qué mitigaciones les pidieron o esperan que les pidan?
