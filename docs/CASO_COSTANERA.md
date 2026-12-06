# Costanera Center: caso de validación del gemelo

Es el único mall de Santiago donde encontramos el impacto vial medido antes y después de la apertura. Sirve para hacer un **backtest**: se ingresa al gemelo un proyecto como el Costanera Center, sobre la red de 2012, y se revisa si el resultado se parece a lo que se midió. El problema de El Cortijo está en [PROBLEMA_Y_MVP.md](PROBLEMA_Y_MVP.md) y el reglamento del IMIV en [IMIV.md](IMIV.md).

## 1. Resumen

| | Pronóstico (MTT, 2012) | Medido (Providencia, julio de 2012) |
|---|---|---|
| Demora en las calles aledañas | **+30 % a +50 %** | **−3 %** en la punta mañana, **−5 %** al mediodía, **−4 %** en la punta tarde |
| Estacionamientos en la punta | 1.700 ocupados a la vez | ≤ 1.200 de 3.500 (34,3 %, en 2013) |
| Eje Tobalaba – Tajamar – El Cerro | — | Flujo de paso **+50 %** o más; congestión **~+10 %** (2013) |

**En una frase:** el pronóstico oficial falló por mucho en las calles del entorno, pero el taco no desapareció: se trasladó al eje de paso. Un gemelo que acierte tiene que reproducir las dos cosas.

## 2. El proyecto

- **Ubicación:** Andrés Bello con Nueva Tajamar, Providencia (33°25′03″S 70°36′24″W).
- **Apertura del mall:** 12 de junio de 2012. Las torres de oficinas y el hotel abrieron después.
- **Tamaño:** 315 locales, 2 millones de visitas al mes y unos 3.000 estacionamientos operando en 2014, de 3.500 disponibles en 2013. Las cifras varían según la fuente.
- **Superficie construida:** no la encontramos en una fuente confiable; hay que sacarla del EISTU.

### El EISTU y sus mitigaciones

El Estudio de Impacto sobre el Sistema de Transporte Urbano (EISTU) se aprobó en 2009 y exige cinco obras grandes (DF, 2014):

1. Par vial Andrés Bello – El Bosque, con el tramo Apoquindo – El Bosque operando como par.
2. Doble sentido en Providencia entre Tobalaba y Los Leones.
3. Paseo peatonal en Luis Thayer Ojeda, entre las dos Providencias.
4. Rampa del mall a Holanda y doble sentido en Holanda entre Providencia y Nueva Providencia.
5. Ciclovía junto al canal San Carlos, con cruces peatonales.

**Ojo:** cuando abrió el mall, **estas obras no estaban hechas**. En junio de 2013 todavía se negociaban y en marzo de 2014 Cencosud pedía hacerlas por etapas, con US$ 12 MM ese año y unos dos años de obra. Lo que sí había en 2012 eran semáforos nuevos y las calles nuevas del entorno (Holanda y Nueva Tajamar).

## 3. Qué se midió

### Antes de abrir: el pronóstico

- **Fuente:** estudios del MTT citados por la BBC el 14 de mayo de 2012: «la demora del tránsito vehicular en la zona podría aumentar entre un 30 y un 50 %».
- **Supuestos del proyecto:** 1.700 estacionamientos ocupados a la vez en la punta, 300 autos circulando todo el tiempo y unas 135.000 personas en el mall (El Mercurio, 2013).

### Al mes: el estudio de Providencia

- **Quién lo hizo:** el Departamento de Tránsito de la Municipalidad de Providencia, que lo licitó.
- **Método:** tiempos de viaje medidos con sensores Bluetooth, de 06:00 a 22:00, en **16 rutas** alrededor del mall. Las rutas que se conocen:
  - Los Conquistadores, entre El Cerro y La Concepción.
  - Ricardo Lyon, Nueva de Lyon y Santa María, entre 11 de Septiembre y El Cerro.
  - 11 de Septiembre, entre Tobalaba y La Concepción, en ambos sentidos.
- **Período:** la línea base empezó el 20 de mayo de 2012. El resultado parcial se publicó el 1 de agosto de 2012.
- **Resultado parcial:** la congestión bajó 3 % en la punta mañana, 5 % al mediodía y 4 % en la punta tarde. El estudio lo atribuyó a las mitigaciones, a los semáforos nuevos y a que los conductores cambiaron de ruta.
- **Matiz del propio municipio:** el ingeniero de tránsito Luis Felipe Águila dijo que los tiempos de viaje bajaron «en segundos».
- **Pendiente:** el informe completo se iba a entregar el 31 de agosto de 2012. **No lo encontramos publicado.**

### Al año: el balance de El Mercurio (junio de 2013)

- Los flujos se mantuvieron estables y bajo lo pronosticado. Se había llegado a hablar de triplicar los tiempos de espera en Sanhattan.
- La primera semana, los flujos bajaron 15 % respecto de marzo de 2012.
- Andrés Villaseca, asesor de transporte de Cencosud, dijo que el flujo de paso en el eje Tobalaba – Tajamar – El Cerro creció 50 % o más y que la congestión ahí subió cerca de 10 %.
- La ocupación de los estacionamientos en la punta fue de 34,3 % (dato de Urbano Proyectos).

## 4. Cómo se usa para validar

### Qué se ingresa al gemelo

| Insumo | De dónde sale | Dificultad |
|---|---|---|
| Superficie por uso y estacionamientos | EISTU o ficha del proyecto | Media: falta la superficie |
| Red vial de mayo de 2012 | Historial de OSM, revisando los cambios desde entonces (Providencia doble vía, Holanda, canal San Carlos) | Media |
| Demanda base | EOD 2012 de SECTRA (ver [FUENTES.md §4.1](FUENTES.md#41-encuesta-origen-destino-2012-sectra)) | Calza justo con el año |
| Mitigaciones activas en 2012 | Prensa: semáforos, Holanda y Nueva Tajamar. **Sin** las cinco obras del EISTU | Baja |

### Qué tiene que salir

1. **En las 16 rutas del entorno:** un cambio chico en el tiempo de viaje, cerca de 0 %, por punta horaria. No el +30 % a +50 % del MTT.
2. **En el eje Tobalaba – Tajamar – El Cerro:** un aumento del flujo de paso y de la congestión.

Si el gemelo da el primer resultado pero no el segundo, solo está diciendo que «no pasa nada». Lo que valida es que reproduzca los dos.

### Qué necesita el gemelo para lograrlo

El pronóstico oficial sumó viajes con tasas por uso de suelo sobre una red fija. Lo que pasó en la realidad vino del **cambio de ruta**: los conductores evitaron el entorno y cargaron el eje de paso. Por eso, la asignación del gemelo tiene que dejar que los autos cambien de ruta, como la asignación dinámica de UXsim. Si los viajes se cargan sobre rutas fijas, el gemelo va a repetir el error del MTT.

## 5. Límites

- **Es un solo caso.** Muestra que el gemelo puede acertar, no que sea preciso en general.
- **Lo medido viene de la prensa y es agregado:** tres porcentajes por punta horaria, sin el detalle por ruta.
- **Lo midió el municipio,** cuyo alcalde tenía interés en un balance positivo. Lo del eje de paso lo dijo el asesor de Cencosud.
- **Puede haber efectos de temporada.** La línea base es de mayo y el después cubre junio y julio, que pueden incluir vacaciones de invierno escolares. Hay que revisar el calendario escolar de 2012. La caída de 15 % se comparó contra marzo, que es el mes más cargado del año.
- **Fechas inconsistentes:** Cooperativa dice que el estudio cuenta «desde el 23 de mayo, fecha de inicio de funcionamiento del mall», pero el mall abrió el 12 de junio.
- **Solo autos:** un académico de la UC, citado por [El Dínamo](https://www.eldinamo.cl/pais/5-inquietantes-datos-que-nadie-dice-sobre-la-congestion-peatonal-del-Costanera-Center-20120615-0055.html) (el enlace ya no responde), criticó que el estudio de transporte consideró solo autos, sin el flujo peatonal.
- **Las torres de oficinas no estaban en uso**, así que el caso mide el mall, no el complejo completo.

## 6. Pendientes para tener el caso completo

1. **El informe Bluetooth completo de Providencia (2012):** pedirlo a la Municipalidad de Providencia por Ley de Transparencia. Con él la comparación sería ruta por ruta.
2. **El EISTU aprobado en 2009:** superficie, tasas usadas y la situación con y sin proyecto. Se pide por Transparencia a la SEREMITT RM o a la DOM de Providencia.
3. **Conteos de la UOCT de 2012** en Tobalaba, Andrés Bello y Providencia, para confirmar el traslado al eje de paso.

Las solicitudes por Transparencia tardan 20 días hábiles o más, así que no llegan para el hackatón. En el pitch se usan las cifras de prensa, citadas como tales.

## 7. Para el pitch

> «Para el Costanera Center, el MTT pronosticó entre 30 y 50 % más de demora. Providencia midió un 4 % menos en el entorno, y el taco se fue al eje Tobalaba – Tajamar. El método de tasas no ve el cambio de ruta; el gemelo sí. Ingresamos el Costanera Center con la red de 2012 y el gemelo da [resultado].»

El resultado se llena después de correr el backtest. Si el gemelo no reproduce el caso, no se usa en el pitch.

## Fuentes

- [BBC vía Defendamos la Ciudad: pronóstico de +30 % a +50 % (14-05-2012)](https://defendamoslaciudad.cl/noticias/item/1940-la-bbc-hizo-global-el-caos-vial-que-traera-el-costanera-center-de--paulmann)
- [Cooperativa: Providencia licitará el estudio vial (19-05-2012)](https://www.cooperativa.cl/noticias/pais/gobierno/providencia-licitara-estudio-de-impacto-vial-por-costanera-center/2012-05-19/121401.html)
- [Cooperativa: la congestión se redujo (01-08-2012)](https://www.cooperativa.cl/noticias/pais/obras-publicas/estudio-asegura-que-la-congestion-vehicular-se-redujo-despues-del/2012-08-01/122647.html)
- [CNN Chile: el flujo bajó entre 3 y 4 %](https://www.cnnchile.com/pais/flujo-vehicular-de-providencia-bajo-entre-3-y-4-por-apertura-de-costanera-center/)
- [El Mercurio vía Construit: impacto a un año (14-06-2013)](https://www.construit.cl/noticias/2578/el-impacto-urbano-vial-e-inmobiliario-del-costanera-center-a-un-ao-de-su-inauguracin.html) (también en [Plataforma Urbana](https://www.plataformaurbana.cl/archive/2013/06/10/el-impacto-urbano-vial-e-inmobiliario-del-costanera-center-a-un-ano-de-su-inauguracion/))
- [DF: Cencosud pide hacer las mitigaciones por etapas (31-03-2014)](https://www.df.cl/empresas/retail/cencosud-solicita-dividir-en-etapas-obras-de-mitigacion-de-costanera-center)
- [Wikipedia: Costanera Center](https://en.wikipedia.org/wiki/Costanera_Center)
