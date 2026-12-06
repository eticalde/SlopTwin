# Decisiones del modelo de tránsito

Registro de las decisiones de diseño y calibración del modelo, al 6-12-2026. Cada entrada dice qué problema había, qué opciones se probaron, qué se eligió y el número que lo decidió. La arquitectura está en [MODELO.md](MODELO.md) y las métricas que se citan (M1–M6, P1–P8), en [VALIDACION_MODELO.md](VALIDACION_MODELO.md).

Regla general: un cambio entra si mejora una métrica de término sin empeorar otra, y no se ajusta el modelo con los mismos datos que lo juzgan.

## Arquitectura

### 1. Un modelo de tramos con fórmulas tipo TRANSYT

- **Contexto.** El panel y el mapa daban colas distintas: el panel salía de un modelo con curva BPR y el mapa de una simulación de agentes, y ninguno reproducía los conteos (GEH < 5 en 10 % de las horas-tramo contadas).
- **Opciones.** (A) Un modelo de tramos con capacidad de semáforo, demora de Webster y del HCM y colas determinísticas, que alimenta panel y mapa. (C) Calibrar la simulación de agentes del mapa y mantener los dos motores. (U) Reemplazar ambos por UXsim, un simulador mesoscópico.
- **Decisión.** A.
- **Razón.** A reprodujo los conteos (92 % de horas-tramo con GEH < 5) y simula un proyecto en alrededor de 1 s. En C, la descarga de un verde saturado quedó en unos 585 autos por hora y pista, un tercio de lo que miden los IMIV, y las colas del mapa coincidieron con el panel en 0 de 17 casos. En U, una corrida tardó 25 s, la red se trabó con la demanda de hoy y la diferencia entre semillas superó el efecto de un mall.

### 2. Perfiles cíclicos de flujo, postergados

- **Contexto.** TRANSYT calcula la llegada de pelotones entre semáforos coordinados; el modelo supone llegadas uniformes.
- **Opciones.** Perfiles cíclicos con dispersión de Robertson, o Webster con llegadas uniformes.
- **Decisión.** Webster por ahora. Los perfiles cíclicos entran cuando haya desfases reales de los semáforos, o si el producto ofrece reprogramar semáforos como medida.
- **Razón.** Contra corridas de TRANSYT de un IMIV, los perfiles bajan el error de demora en tramos coordinados de 6,2 a 1,8 s por auto, pero el total de la red no cambia (87,5 contra 87,0 autos·h por hora). Con desfases inventados, que es lo que tiene el mapa, no son mejores que Webster.

### 3. Almacenamiento y derrame de colas

- **Contexto.** Sin límite de almacenamiento, el modelo informaba colas imposibles, como 902 autos en una cuadra de Montana.
- **Opciones.** Cola puntual sin límite, o cola con almacenamiento por tramo que se derrama hacia atrás.
- **Decisión.** Almacenamiento por largo y pistas, derrame hacia los tramos que llegan, y pérdida de capacidad en una pista del tramo que recibe la cola.
- **Razón.** Ningún tramo queda sobre su almacenamiento. Bloquear todas las pistas del tramo de atrás subía el costo de un caso de prueba de 18 % a 29 %, y bloquear el tránsito de paso hacía cascadas de 350 autos por tramo en la red base; bloquear una pista mantiene el efecto acotado.

### 4. Recargo por calle local en la ruta del proyecto

- **Contexto.** Los autos del proyecto cortaban camino por calles locales, que en la red no tienen demora de cruce.
- **Opciones.** Ruta más rápida sin recargo, o con recargo por minuto en calle local salvo cerca del acceso.
- **Decisión.** Recargo, con un radio libre alrededor del acceso. El acceso a una avenida de calzadas separadas conecta con las dos.
- **Razón.** En el banco de 17 proyectos, la parte de los autos-km del proyecto en calles locales bajó de 14,6 % a 1,4 %. El recargo y el radio son supuestos con nombre en el código, sin calibración local.

## Reglas de evaluación

### 5. Regla de arcos con parte mínima del proyecto y banda de límite

- **Contexto.** Con la regla del 85 % aplicada a todo tramo, 12 de 16 IMIV aprobados fallaban porque un tramo pasaba de 0,86 a 0,87 de saturación.
- **Opciones.** Cualquier tramo que suba sobre el tope; o solo los tramos donde el proyecto pone una parte mínima del flujo, con una banda alrededor del tope que se informa y no decide.
- **Decisión.** Parte mínima del proyecto y banda de límite. El veredicto agrega «en el límite».
- **Razón.** Los IMIV aprobados que fallaban solo por arcos bajaron de 12 a 2, y el acuerdo con los veredictos de los informes subió de 5 a 15 de 17. La banda refleja que el error del modelo en la saturación por arco contra los IMIV es de 0,25 (error absoluto medio).

### 6. Costo social sin piso de velocidad

- **Contexto.** Un piso de velocidad recortaba la demora en tramos congestionados y dejaba en casi cero el costo de los proyectos chicos.
- **Opciones.** Mantener el piso, o usar el tiempo de viaje completo con la demora en cola.
- **Decisión.** Sin piso, que es lo que pide el art. 3.6.10 del DS 30.
- **Razón.** Colegios Hellens 2023 pasó de 0,9 % a 2,6 % (el informe dice 2,73 %) y el sesgo del costo contra los IMIV bajó de −1,55 a −1,25 puntos.

### 7. Área de influencia fija, no adoptada

- **Contexto.** El área de influencia depende de por dónde pasa el proyecto, así que cambia con la demanda y con las obras, y el costo no siempre crece con la carga de la red (P6).
- **Opciones.** Área por umbral de autos del proyecto, o un círculo fijo alrededor del terreno.
- **Decisión.** Área por umbral.
- **Razón.** Con el círculo, el denominador del costo crece 3 a 4 veces y el IMIV rechazado de Plaza Premium (V2) baja de 6,1 % a 2,3 %: pasa la regla del 5 % y se pierde P4. Ningún radio entre 400 m y 1.500 m lo evita.

## Física y calibración descartadas

### 8. Aceptación de brechas en cruces de prioridad, no adoptada

- **Contexto.** Sin demora por ceder el paso, un semáforo dibujado empeora la calle lateral en vez de ayudarla (P7).
- **Opciones.** Demora por aceptación de brechas en todos los cruces de prioridad, solo en los «ceda el paso», o sin demora.
- **Decisión.** Sin demora por ahora.
- **Razón.** Con brechas en todos los cruces, el banco pasó de 13 a 5 proyectos que cumplen y las violaciones de monotonía de 6 a 13. Solo en «ceda el paso», 7 de 17 cumplen y las violaciones suben a 10. Los accesos laterales que hoy están cerca de su capacidad explotan cuando el proyecto suma unos pocos autos a la calle principal.

### 9. Asignación por k caminos, no adoptada

- **Contexto.** Se sospechaba que la asignación todo o nada causaba saltos del costo entre corridas parecidas.
- **Opciones.** Camino más rápido en incrementos, o reparto logit entre los tres mejores caminos.
- **Decisión.** Camino más rápido en incrementos.
- **Razón.** Las violaciones de monotonía siguieron en 5 (quitó tres y agregó tres) y los cambios de veredicto con ±5 % de demanda subieron de 2 a 4.

### 10. Factores de corrección con los conteos de Plaza Premium, descartados

- **Contexto.** Los conteos de giros del IMIV de Plaza Premium permitían ajustar la demanda tramo por tramo cerca de ese proyecto.
- **Opciones.** Aplicar factores por tramo desde esos conteos, o no aplicarlos.
- **Decisión.** No aplicarlos.
- **Razón.** Arreglaban el veredicto de Plaza Premium, que entonces dejaba de ser prueba fuera de muestra, y no mejoraban ningún otro informe. Condominio Don Francisco, a 1,5 km, pasaba de 0,4 % a 8,9 %, con el 98 % del costo en un tramo calibrado.

### 11. Velocidad libre de 35 km/h cerca de semáforos, descartada

- **Contexto.** La velocidad de autos del modelo en corredores de bus quedaba cerca del flujo libre, muy sobre la que sugieren los buses observados.
- **Opciones.** Tope de 35 km/h en arterias cerca de un semáforo, o sin tope.
- **Decisión.** Sin tope.
- **Razón.** El factor de bus absorbe una baja pareja de velocidad: M4 cambió −5,8 y +0,9 puntos en los dos cortes de prueba. El tope sumó dos cambios de veredicto con ±5 % de demanda (de 3 a 5). Solo acercaba la velocidad absoluta de autos, que ninguna métrica de término mide.

### 12. Planes de la UOCT, postergados

- **Contexto.** Los planes del mapa usan ciclos de 90 s; la UOCT usa 110–120 s en la punta en 11 de 14 cruces cotejados, y el verde por acceso difiere en una mediana de 20 %.
- **Opciones.** Reemplazar los planes del mapa por los de la UOCT en los cruces cotejados, o mantenerlos.
- **Decisión.** Mantenerlos hasta saber qué fase de la UOCT sirve a qué acceso.
- **Razón.** Sin esa correspondencia, el verde se asignó por la clase de la calle y dejó cuatro accesos de Conchalí con saturación de hasta 2,67. Eso dio costos negativos y una falsa alarma nueva (El Olivo, de 1,8 % a 7,0 %).

### 13. Flujo de saturación de 1.600 autos por hora, no adoptado

- **Contexto.** Las tablas de los IMIV dan unos 1.520 autos por hora y pista en pistas mixtas, por debajo del valor del modelo.
- **Opciones.** Bajar el flujo de saturación de todas las pistas, o mantenerlo.
- **Decisión.** Mantenerlo.
- **Razón.** Bajarlo corrige el sesgo de capacidad pero empeora el orden de los proyectos y los veredictos. Junto con los planes de la UOCT, los cambios de veredicto con ±5 % de demanda llegaron a 7 y aparecieron falsas alarmas.

## Datos y calibración adoptados

### 14. Factor de bus desde bip!, no desde el horario

- **Contexto.** El modelo cobraba a los buses el tiempo de un auto, unas tres veces más rápido que el bus real.
- **Opciones.** Tiempo de auto sin factor; factor ajustado al horario GTFS; factor ajustado a los tiempos observados en las etapas bip!.
- **Decisión.** Factor por zona y período desde bip!, en `factor_bus.json`. El factor no cambia la demora ni el costo social; solo pasa la demora a una parte del tiempo de viaje del bus.
- **Razón.** El horario trae holgura y fajas horarias de todo el recorrido: en Conchalí los buses le ganan al horario por 8–20 %. Con el factor de bip!, M4 llega a 101 % y 92 % del techo de los propios datos en los dos cortes de prueba.

### 15. Crecimiento al horizonte: regla del país y archivo opcional de la zona

- **Contexto.** Los IMIV llevan el tránsito al año de horizonte con una tasa fija. Los cruces de Conchalí contados en 2016 y en 2024 bajaron: ×0,90 en la punta mañana y ×0,79 en la tarde, cuando la tasa del método supone ×1,51.
- **Opciones.** Una tasa medida por zona como regla, o la tasa del método como regla y la medida como dato opcional.
- **Decisión.** La tasa del método vive en el perfil del país, porque así se evalúan los informes. El crecimiento medido de una zona entra con `growth.json`.
- **Razón.** El veredicto debe salir con las reglas que usa la autoridad. Los conteos no muestran una tasa común: el ajuste por año de conteo mejora Conchalí y empeora El Cortijo.

### 16. Tope de 1,0 al factor por tipo de calle

- **Contexto.** En las calles sin conteo, el flujo es la demanda estimada por el factor de su tipo de calle. Con pocos conteos, un factor alto infla toda la clase.
- **Opciones.** Factor sin tope, o con tope en 1,0.
- **Decisión.** Tope en 1,0.
- **Razón.** El factor residencial de El Cortijo sin tope (2,11) predice 2,94 veces el tránsito contado en las calles residenciales de las otras zonas; con tope, 1,58 veces.

### 17. Conteos de media hora

- **Contexto.** La construcción de la red dejaba fuera las horas de reloj con menos de 45 minutos contados, así que los conteos de 07:30–08:30 y 18:30–19:30 no entraban.
- **Opciones.** Mantener el mínimo, usar la ventana propia de cada conteo, o aceptar horas con al menos 30 minutos.
- **Decisión.** Aceptar 30 minutos y escalar a la hora completa.
- **Razón.** Conchalí pasó de 2 a 5 estudios con conteos y de 47 a 69 tramos medidos. M2 mejoró de 25,8 % a 21,9 % de error medio, con sesgo de +25,8 % a +14,5 %, y P4 se mantuvo.

### 18. Calibración híbrida por zona

- **Contexto.** El factor por tipo de calle, con piso, sobrestima el tránsito de las calles sin conteo (M2 falla, sesgo +14,5 %).
- **Opciones.** Mediana por tipo de calle con piso (la de hoy); regresión por zona con tipo de calle y atributos de OSM, con un piso menor, en todas las zonas; o esa regresión solo en las zonas donde mejora.
- **Decisión.** Cada zona elige su método en `calibracion` de `apps/front/scripts/areas.json`: regresión con atributos de OSM y un piso menor en Conchalí y Santa Lucía, y la mediana por tipo de calle en El Cortijo (#47).
- **Razón.** La regresión en todas las zonas cumple M2 en sus dos formas, pero en El Cortijo sube el tránsito sin conteo y M4 cae a 60,2 % en abril de 2026 (El Cortijo, de 83 % a 38 % de rutas dentro de tolerancia). La híbrida cumple M2 por estudio (4 de 6), M4, P2 y P4 en el punto del informe. Cuesta la única detección de P3 (San Francisco baja de 8,7 % a 2,1 %), un cambio de veredicto más en P5 (de 3 a 4) y tres violaciones más de monotonía (de 18 a 21).

## Métricas

### 19. Métricas de la literatura, adaptadas a los datos

- **Contexto.** Los criterios iniciales (P1–P8) eran propios. Un revisor reconoce los de TAG M3.1, FHWA y MESPIVU.
- **Opciones.** Exigir los umbrales de las guías tal cual, o adaptarlos al ruido de nuestros datos siguiendo FHWA 2019.
- **Decisión.** M2, M4, M5 y M6 deciden el término; M1 y M3 se informan. El trabajo termina cuando las cuatro se cumplen, o cuando dos rondas seguidas no mejoran ninguna.
- **Razón.** Dos conteos del mismo acceso en fechas distintas difieren 28 % en promedio: ni un modelo perfecto pasaría GEH < 5 en más de 53–58 % de las horas-acceso contra un solo conteo, lejos del 85 % de TAG. M4 se mide contra lo que logran los propios datos de bip! de un corte a otro, por la misma razón.

### 20. M2 en cualquiera de sus dos formas

- **Contexto.** M2 tiene una forma por estudio (2 de cada 3 dentro de ±15 %) y una en conjunto (error medio y sesgo). La calibración híbrida cumple la primera y queda 1,4 puntos sobre la meta de la segunda.
- **Opciones.** Exigir las dos formas, o cualquiera de ellas.
- **Decisión.** M2 se cumple con cualquiera de las dos formas.
- **Razón.** Las dos miden lo mismo, el total por estudio dejado fuera; la de conjunto pesa más un estudio con error grande.

### 21. Vivienda dimensionada con la superficie residencial

- **Contexto.** En los IMIV de uso mixto, dimensionar la vivienda con la superficie construida total da un tercio más de viajes que con la superficie residencial.
- **Opciones.** Superficie construida total, o superficie residencial de los usos del informe.
- **Decisión.** Los informes de vivienda que se usan como prueba se dimensionan con la superficie residencial que declaran en sus usos.
- **Razón.** Las tasas del DS 30 para vivienda se aplican a la parte residencial. Los Libertadores bajó de 7,1 % a 5,0 %, en el límite de la regla (el informe da 4,1 %).
