# Crítica consolidada de Inercia

Fuentes: tres revisiones independientes (UX, dominio DS 30 / IMIV y jurado de video) hechas el 06-12 sobre la versión local (`http://localhost:5180`). Los hallazgos repetidos están fusionados. Cuando los críticos discrepan en la severidad, queda la más alta.

Como la UI está cambiando, cada hallazgo se describe por **escenario + pasos por intención + qué verificar**, no por coordenadas, clases CSS ni posiciones. El "qué verificar" es la regla que tiene que cumplirse con cualquier diseño: si después del cambio de UI la regla se cumple, el hallazgo está resuelto. Los pantallazos de respaldo quedaron en `/private/tmp/claude-501/s/724173213250/scratchpad/critica-{ux,dominio,jurado}/` (carpeta temporal, se puede borrar; muestran la UI antigua).

## Escenarios base

Todos parten de Conchalí, salvo E5.

| Id | Cómo llegar | Estado esperado hoy |
|----|-------------|---------------------|
| E1 | Abrir la app → «Ver un ejemplo» | Mall de 60.000 m², 2.400 estacionamientos, veredicto NO CUMPLE (saturación 93 % en punta tarde) |
| E2 | E1 → Ajustar → «Buscar cómo cumplir» → usar la opción de reprogramar semáforos (2.400 estac., 300 UF) | Veredicto CUMPLE, saturación máx. 83 % |
| E3 | E1 → Ajustar → «Buscar cómo cumplir» → usar la opción de 1.227 estacionamientos con acceso por Filibusteros (0 UF) | Veredicto CUMPLE |
| E4 | «¿Dónde cabe?» → superficie en 120.000 m² → pasar el mouse y hacer clic en un cuadro | Evalúa un terreno de ~60.000 m² |
| E5 | Selector de zona → Santa Lucía o Av. Caracas | Mapa de tránsito sin flujo de evaluación |

Para que una toma o una prueba sea repetible: abrir con `?time=18:15` y recién ahí hacer clic en «Ver un ejemplo» (simula en ~1,2 s). Hoy la URL no reproduce el ejemplo (ver I14).

---

## Bloqueantes

### B1. El sello dice «CUMPLE» aunque otras normas no cumplen
*Críticos: UX, dominio, jurado.*

- **Problema:** el sello grande resume solo el DS 30, pero se lee como «el proyecto se puede aprobar». En E2 queda CUMPLE con «2 no cumple» justo abajo: Uso de suelo (60.000 m² contra 43.004 m² permitidos en ZR-2) y Venta de alcohol (jardín infantil a 34 m). Lo mismo en E4 y con el terreno del e2e junto a Vespucio (zona ZI no admite comercio).
- **Reproducir:** E2, mirar el veredicto y luego la lista de normas.
- **Verificar:** si alguna norma está en NO CUMPLE, ningún veredicto general dice «CUMPLE» sin decir a qué criterio se refiere, y ese mismo bloque avisa cuántas normas fallan.
- **Arreglo:** cambiar el sello a «CUMPLE DS 30» o «Impacto vial: cumple» y agregar abajo «Ojo: 2 normas más no cumplen (uso de suelo, alcohol)» con enlace a la lista. Para la demo, conviene un ejemplo de 40.000 m² o menos que cumpla el PRC.

### B2. La opción gratis «cumple» mandando el tránsito a una calle de barrio, y dos pestañas se contradicen
*Críticos: dominio, jurado.*

- **Problema:** en E3 el veredicto dice CUMPLE y el panel IMIV muestra «0 tramos sobre el 85 %, la más cargada al 81 %», pero Movilidad dice que Cencerro (calle local) sube +391 % (de 1.082 a 5.315 autos al día) y pasa 2 h al día sobre el 85 %. Los autos por calles locales suben de 1,7 % a 17,0 %. El art. 3.6.11 b exige no superar el 85 % «en ningún punto». El marcador de acceso queda fuera del terreno.
- **Causa:** el veredicto usa la saturación promedio de la hora y Movilidad usa bloques de 15 min. En la respuesta del proyecto, `duracion.tramos` trae Cencerro con `horas_con = 2,0`, pero `arcos_sobre_85 = []` y `saturacion_max = 0,81`.
- **Reproducir:** E3, comparar el KPI de tramos sobre 85 % en IMIV con la tarjeta de la calle más afectada en Movilidad. También se puede revisar directo en la API (no depende de la UI): si un tramo tiene `duracion.tramos[*].horas_con > 0`, tiene que aparecer en `arcos_sobre_85`.
- **Verificar:** ninguna calle aparece sobre el 85 % en una pestaña y bajo el 85 % en otra; ninguna opción marcada «Cumple» deja una calle local sobre el 85 %.
- **Arreglo:** una sola métrica de saturación para veredicto y Movilidad (bloques de 15 min o la hora punta, pero la misma), y que el optimizador descarte o castigue opciones que dejan una calle local sobre el 85 % o que suben mucho la parte por calles locales. En cámara, usar solo E2.

### B3. El borrador IMIV no refleja lo que encontró el optimizador
*Críticos: dominio (más tiempos de UX y jurado).*

- **Problema:** sin opción aplicada, el Resumen termina con «no cumple el art. 3.6.11 y no hay opción de mitigación», mientras «Cómo hacer que cumpla» encuentra 4 opciones que cumplen. Con la opción aplicada (E2), la sección j dice «Lo aporta el titular / Bastan las medidas obligatorias» aunque hizo falta una mitigación de 300 UF, y los Supuestos siguen con «superficie = terreno × 1,2» cuando el proyecto es ×2,5.
- **Reproducir:** E1 → Generar borrador IMIV → leer Resumen y sección j. Repetir en E2.
- **Verificar:** si el optimizador tiene opciones que cumplen, el borrador nunca dice que no hay mitigación; si hay una opción aplicada, la sección j la nombra con su costo; los supuestos calzan con los datos del proyecto.
- **Arreglo:** pasar a `/api/redactar` el resultado del optimizador y la opción aplicada. Sin opción elegida, la plantilla dice «aún no se elige una mitigación; ver Cómo hacer que cumpla». Con opción, sección j en «Lo cubre Inercia» y texto «Requiere mitigación». Sacar el supuesto ×1,2 cuando no aplica.

### B4. Al usar una opción, el usuario no ve que cambió nada
*Críticos: UX, jurado.*

- **Problema:** el veredicto cambia arriba del panel, pero el usuario está más abajo y solo ve una etiqueta chica «En uso en el mapa». La obra elegida (300 UF) no queda en «Obras del proyecto». El mapa «Diferencia» tampoco cambia de forma visible. Además, si se cambia de pestaña y se vuelve a Ajustar, se pierden la lista de opciones y el botón «Explicar y justificar con la norma».
- **Reproducir:** E1 → Ajustar → «Buscar cómo cumplir» → usar la primera opción sin hacer scroll; luego ir a IMIV y volver a Ajustar.
- **Verificar:** justo después del clic, en la zona visible, se lee el nuevo veredicto; la obra aparece en la lista de obras con su costo; al volver a Ajustar siguen las opciones.
- **Arreglo:** después de «Usar esta opción», llevar el panel arriba o mostrar junto a la opción «Ahora CUMPLE DS 30 · 300 UF en obras»; agregar la obra a «Obras del proyecto»; guardar el resultado del optimizador en el estado y no en el componente de la pestaña. En el video, encuadrar el sello rojo→verde y el KPI «Tramos sobre el 85 %» de 1 a 0 (93 % → 83 %); no prometer cambio en el mapa.

### B5. Santa Lucía y Av. Caracas dejan al usuario sin salida
*Críticos: UX (bloqueante), jurado y dominio (menor).*

- **Problema:** en E5 desaparecen los pasos (Dibujar, Ver un ejemplo, Buscar dónde cabe, Simular) sin explicación. Av. Caracas se ve vacía (0 autos, todo verde en punta) y Bogotá distrae en una herramienta de DS 30 para municipios chilenos.
- **Reproducir:** E5.
- **Verificar:** en cualquier zona sin evaluación hay un texto que lo explica y un botón para volver a una zona evaluable.
- **Arreglo:** en el lugar de los pasos, una tarjeta «En esta zona solo se ve el tránsito. Para evaluar un proyecto, cambia a Conchalí» con botón. En la demo, quedarse en Conchalí; si se muestra el selector, un plano fijo del selector abierto basta.

---

## Importantes

### I1. «Cuánto proyecto cabe» contradice el veredicto
*Críticos: UX, dominio, jurado.*

- **Problema:** dice «Más de 90.000 m²» en los tres accesos mientras el veredicto reprueba 60.000 m², porque solo mira costo social y no saturación ni PRC (43.004 m²). Teresa Maldonado da lo mismo que La Palmilla (1,7 %). La línea de La Palmilla queda tapada en el gráfico.
- **Reproducir:** E1 → Ajustar → «Probar tamaños y accesos».
- **Verificar:** el máximo que dice que cabe nunca supera un tamaño que el veredicto reprueba ni la constructibilidad del PRC; cada serie de la leyenda se distingue.
- **Arreglo:** calcular «Cabe hasta» con los dos criterios del art. 3.6.11 y topar con el PRC; mientras tanto, etiquetar «Cabe hasta (solo costo social)». No mostrarlo en el video.

### I2. El ejemplo abre a las 07:30, cuando no se nota el proyecto
*Críticos: UX, jurado.*

- **Problema:** a las 07:30 el mapa Diferencia está casi vacío y «Sin proyecto» y «Con proyecto» se ven iguales; el NO CUMPLE es de la punta tarde.
- **Reproducir:** abrir sin `?time` → «Ver un ejemplo».
- **Verificar:** al terminar de simular, la hora mostrada es la del período que define el veredicto.
- **Arreglo:** saltar a la hora del peor período (aquí 18:30) al terminar la simulación. Para grabar, entrar con `?time=18:15`.

### I3. Las cifras de Movilidad no cuadran entre sí
*Crítico: dominio.*

- **Problema:** en Independencia hay una cola de 671 m por pista (179 autos) de 18:00 a 20:00, pero la velocidad sigue en 49 km/h «igual que sin proyecto», el tramo no aparece sobre el 85 % y «Dónde se pierde el tiempo» le asigna 0,8 h. Solo esa cola son ~150 veh·h contra 12,4 veh·h al día informados. En la API, `metricas.PT-L.veh_h_adicionales = 50` y `movilidad.demora.PT-L = 5,0` (mismo concepto, 10 veces de diferencia). La cola pasa de 671 m a 0 en 15 min. «Personas en auto 12,4 h» son veh·h con ocupación 1. La tarjeta de velocidad en corredores muestra 49 km/h en punta (casi el límite urbano), y también sale en el borrador.
- **Reproducir:** E1 a las 18:15 → Movilidad → comparar cola más larga, tiempo perdido y velocidad del mismo tramo.
- **Verificar:** un tramo con cola que bloquea el cruce anterior figura como saturado y su demora es coherente con la cola; las «personas» usan una ocupación.
- **Arreglo:** calcular la demora desde las mismas colas, aplicar ocupación por auto (EOD), marcar saturado el tramo que forma la cola; usar velocidad del tramo de acceso o velocidad comercial de buses. Mientras tanto, sacar las tarjetas de tiempo perdido y velocidad.

### I4. El Metro sale a 960 m cuando está a 240 m
*Crítico: dominio.*

- **Problema:** «1 de Metro a 960 m (Conchalí)», pero con `public/data/metro.json` la estación Conchalí (L3) queda a 240 m del borde del terreno; con la capa Metro se ve al lado del mall.
- **Reproducir:** E1 → IMIV → Transporte público cercano; encender capa Metro.
- **Verificar:** la distancia informada calza con la geometría de la app, y dice si es línea recta o caminando.
- **Arreglo:** revisar unidades, estación usada y método de distancia.

### I5. Generación de viajes: se presenta como simulada y no lo es
*Crítico: dominio.*

- **Problema:** 1.500 autos/h salen de una tasa fija (2,5 por 100 m², «por calibrar con las tasas del MTT»), iguales en las dos puntas, todos por un acceso; aun así el permiso dice «sale de los viajes simulados». Un mall se juega en fin de semana y no se simula. El borrador dice que el IMIV mayor analiza 3 períodos y lista 2 simulados + 2 pendientes.
- **Reproducir:** E1 → borrador, sección e y Supuestos; o `base_viajes` y `permisos[0].cuando` en la respuesta del proyecto.
- **Verificar:** ningún texto dice «simulado» para algo estimado con tasa; la cuenta de períodos suma.
- **Arreglo:** «estimados con tasa», corregir la cuenta de períodos y advertir que la punta de fin de semana no está modelada.

### I6. «Reprogramar semáforos» es capacidad gratis
*Crítico: dominio.*

- **Problema:** se modela como +15 % de capacidad en un tramo de La Palmilla sin quitarle verde a la transversal; baja de 0,93 a 0,83, justo bajo el tope. El art. 3.6.11 d exige estudio de programaciones.
- **Reproducir:** E2; el cuerpo de la petición trae `obras: [{tipo: 'editar_semaforo', capacidad_pct: 15, ...}]`.
- **Verificar:** la opción nombra el cruce y muestra lo que pierde la calle transversal.
- **Arreglo:** nombrar el cruce, modelar el verde que pierde la transversal y citar el art. 3.6.11 d en la opción.

### I7. «Venta de alcohol» reprueba todo el mall
*Crítico: dominio.*

- **Problema:** NO CUMPLE por un jardín infantil a 34 m; la Ley 19.925 art. 8 restringe patentes de locales, no el permiso del mall. Infla el rechazo.
- **Verificar:** esta norma nunca aparece como NO CUMPLE del proyecto completo.
- **Arreglo:** estado «Restricción» o «Exige verificar»: los locales a menos de 100 m no podrán vender alcohol.

### I8. Jerga interna en los textos del agente
*Críticos: UX, jurado, dominio.*

- **Problema:** «640 estacionamientos según el JSON», «Línea resumen: …», «Qué leyó el agente (1 búsquedas)», «Corregido por el agente», citas con nombre de archivo (`DFL-458-1975_LGUC.pdf`), «No pude verificar el artículo PRMS 7.1.2.9». «Explicar y justificar con la norma» no cita ningún artículo.
- **Reproducir:** E1 → Ajustar → «Buscar cómo cumplir» → «Explicar y justificar con la norma»; y IMIV → «Qué te van a exigir».
- **Verificar:** ningún texto visible contiene «JSON», nombres de archivo, rótulos del prompt ni plurales mal hechos; la explicación cita el art. 3.6.11.
- **Arreglo:** quitar «JSON» y rótulos del prompt o filtrarlos en la salida, plural según cuenta, nombre de la ley en vez del PDF, «Revisado con el texto legal», pedir la cita del 3.6.11. No mostrarlo en el video.

### I9. Borrador IMIV: enterrado y con un salto al cargar
*Críticos: UX, jurado, dominio.*

- **Problema:** el botón queda a media página (después de normas y checklist de 13 puntos). Al abrirlo, aparece texto de plantilla y entre 13 y 45 s después el agente lo reemplaza; el resumen pasa de 3 a 7 líneas y empuja la figura. El aviso es una línea gris chica. A 1024 px la figura sale recortada con el MALL en el borde.
- **Reproducir:** E1 → IMIV → buscar el botón sin conocer su posición; abrirlo y mirar los primeros 45 s.
- **Verificar:** el botón se ve sin scroll junto al veredicto; mientras redacta, el párrafo pendiente se marca de forma visible y no hay saltos de layout; la figura queda centrada en el terreno a cualquier ancho.
- **Arreglo:** botón primario bajo el sello o junto a «Otro terreno»; esqueleto o spinner en el párrafo y transición en vez de salto; centrar la captura en el terreno. En el video, cortar la espera.

### I10. «¿Dónde cabe?» evalúa otra cosa que la que promete
*Crítico: UX.*

- **Problema:** el tooltip dice «aguanta hasta 40.000 m²», pero el clic evalúa 120.000 m² (el valor del slider) y crea un terreno del cuadro entero de 250 m que atraviesa calles.
- **Reproducir:** E4.
- **Verificar:** la superficie evaluada al hacer clic es la que el tooltip promete (o se ofrecen ambas), y el terreno no cruza calles.
- **Arreglo:** evaluar con la superficie que el cuadro aguanta y dibujar un terreno de manzana.

### I11. Paneles que se tapan entre sí
*Crítico: UX.*

- **Problema:** el panel «Situación base de tu IMIV» (al cerrar un terreno dibujado o al abrir uno desde la URL sin simular) tapa los botones de zoom. A 1024x768, el panel de Capas queda cortado por el de evaluación y se pierden columnas completas.
- **Reproducir:** dibujar y cerrar un terreno; abrir Capas a 1024x768.
- **Verificar:** a 1024, 1440 y 1920 ningún control del mapa queda debajo de otro panel.
- **Arreglo:** limitar el alto del panel flotante o mostrarlo plegado; Capas en una columna bajo 700 px de mapa o por encima del panel de evaluación.

### I12. La primera pantalla no dice qué hace la app
*Críticos: UX, jurado.*

- **Problema:** se ve el logo, «1 Terreno · Dibujar el terreno» y un mapa pálido casi verde; nada dice DS 30 / IMIV ni para quién es. Los autos se ven como rayas punteadas que parecen línea de tren.
- **Verificar:** en los primeros 3 s, sin sonido, se lee qué hace la app.
- **Arreglo:** una línea bajo el logo: «Gemelo digital del tránsito: prueba si tu proyecto cumple el DS 30 antes de ingresar el IMIV». En el video, abrir con Santa Lucía 08:15 o con la grilla de «¿Dónde cabe?» y sobreimprimir el título.

### I13. Formato numérico mezclado
*Críticos: UX, dominio, jurado.*

- **Problema:** en un mismo panel «+1,1 %» junto a «4.71 s», «+0.9 %», «sube 9.5 %»; «2400», «60000», «terreno × 1.2» sin formato chileno.
- **Reproducir:** E1 → Ajustar → «Buscar cómo cumplir»; Normas → Impacto vial; Supuestos del borrador.
- **Verificar:** ningún número visible usa punto decimal ni le falta el separador de miles. Se puede revisar con una búsqueda de `\d\.\d` en el texto de la página.
- **Arreglo:** `Intl.NumberFormat('es-CL')` en todo número que venga de la API, incluidos optimizador, textos de normas y borrador.

### I14. Hallazgo para grabar: el ejemplo no se puede abrir por URL
*Crítico: jurado (más dominio).*

- **Problema:** la superficie no es parámetro de la URL; con `plot+tipo+simulate` sale 28.700 m² y CUMPLE, y se pierde la historia «no cumple → cumple». La URL no se actualiza al interactuar. «Ver un ejemplo» ignora `zoom`, `lon` y `lat`.
- **Verificar:** copiar la URL en cualquier momento y abrirla en otra pestaña reproduce el mismo estado.
- **Arreglo:** agregar superficie, estacionamientos y opción aplicada a la URL y sincronizarla con el estado. Mientras tanto, cada toma parte con `?time=18:15` + «Ver un ejemplo».

---

## Pulido

- **P1. Textos del mapa que chocan** (UX, jurado): eje de la barra de tiempo («1824 h»), escala partida («200 / m»), «z16.4» pisado y coordenadas sobre el rótulo MALL. *Verificar* a 1024 y 1440. *Arreglo:* esconder etiquetas intermedias bajo 400 px, `white-space: nowrap` en la escala, esconder zoom y coordenadas fuera del modo depuración.
- **P2. Dibujar el terreno** (UX): el aviso «Marca cada esquina…» tapa el selector de zona; el terreno puede cruzar una calle sin aviso; «m²» queda solo en otra línea. *Arreglo:* mover el aviso fuera de la columna izquierda, espacio no separable antes de «m²», avisar cuando el polígono corta una calle.
- **P3. «La cola más larga» salta sin aviso** (UX, jurado): el reloj pasa a 19:52 y el mapa se va 1,2 km, dejando el mall fuera. *Arreglo:* aviso «Saltamos a las 19:45, la peor hora» y cola más gruesa. En video, usar «Autos nuevos en calles de barrio».
- **P4. Leyendas y campos** (UX): la leyenda del Metro lista 6 líneas cuando se ve una; campos «60000» y «2400» sin miles; «%» solo en otra línea a 1024. *Arreglo:* solo líneas visibles, formatear al perder foco, espacio no separable antes de «%».
- **P5. Cambio Sin proyecto / Con proyecto** (jurado): en «Sin proyecto» desaparece la leyenda y la barra de tiempo cambia de posición y ancho. *Verificar:* alternar las tres vistas no mueve la barra. En video, alternar solo «Con proyecto» y «Diferencia».
- **P6. Cuadrícula de indicadores a 1920** (UX): la segunda fila deja un hueco. *Arreglo:* `grid-template-columns: repeat(auto-fit, minmax(…, 1fr))`.
- **P7. Redacción** (dominio): «Otras 125 calles de barrio reciben menos autos del proyecto» se lee como si el proyecto quitara autos. *Arreglo:* «Las otras 125 calles de barrio reciben menos que esta».
- **P8. Formato vertical 1080x1350** (jurado): el panel ocupa media pantalla, el título se parte en tres líneas y se pierden controles. *Arreglo:* grabar en 1440x900 o 1920x1080 y recortar; cuadrado solo para tomas de mapa sin panel.

## Notas para la grabación

- `recordVideo` de Playwright no funciona en esta máquina porque falta su ffmpeg. Alternativa sin descargas: capturas por cuadro unidas con `/opt/homebrew/bin/ffmpeg` (como hace `grabar.mjs`) o screencast por CDP. Instalar el ffmpeg de Playwright es una descarga que hay que aprobar.
- Secuencia segura: `?time=18:15` → «Ver un ejemplo» → Ajustar → «Buscar cómo cumplir» → opción de semáforos (E2) sin salir de Ajustar → volver a IMIV solo al final para el sello. No bajar hasta «Normas que aplican» después del cambio a verde mientras B1 no esté arreglado. No mostrar E3, «Cuánto proyecto cabe» ni la explicación del agente.

---

## Los 5 cambios que valen la pena antes de las 13:00

1. **Sello con apellido (B1).** Cambiar el texto del veredicto a «CUMPLE DS 30» / «NO CUMPLE DS 30» y agregar debajo «Ojo: N normas más no cumplen (…)», con enlace a la lista, calculado desde las normas en NO CUMPLE. *Listo cuando:* en E2 ningún texto dice «CUMPLE» a secas con normas en NO CUMPLE abajo.
2. **Una sola métrica de saturación y fuera la opción de Filibusteros (B2).** Que el veredicto use los mismos bloques de 15 min que Movilidad (o al revés) y que el optimizador descarte opciones con alguna calle local sobre el 85 %. *Listo cuando:* en la respuesta del proyecto todo tramo con `duracion.tramos[*].horas_con > 0` aparece en `arcos_sobre_85`, y E3 ya no sale como «Cumple».
3. **Borrador alineado con el optimizador (B3).** Mandar a `/api/redactar` las opciones encontradas y la aplicada; sin opción: «aún no se elige una mitigación; ver Cómo hacer que cumpla»; con opción: sección j «Requiere mitigación» con obra y costo, y sacar el supuesto ×1,2. *Listo cuando:* en E1 el borrador no dice «no hay opción de mitigación» y en E2 la sección j nombra los 300 UF.
4. **Feedback al usar una opción (B4).** Tras «Usar esta opción», llevar el panel arriba o mostrar junto a la opción «Ahora CUMPLE DS 30 · 300 UF en obras», agregar la obra a «Obras del proyecto» y guardar el resultado del optimizador en el estado para que sobreviva al cambio de pestaña. *Listo cuando:* en E2, sin scroll, se lee el nuevo veredicto y la obra figura con su costo; al volver a Ajustar siguen las opciones.
5. **El ejemplo abre en la peor hora (I2).** Al terminar la simulación de «Ver un ejemplo», saltar a la hora del período que define el veredicto (18:30 en el ejemplo). *Listo cuando:* abrir sin `?time` → «Ver un ejemplo» muestra el mapa Diferencia con los corredores en rojo.
