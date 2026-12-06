# El IMIV y los agentes que lo redactan

Qué exige el Informe de Mitigación de Impacto Vial (IMIV), qué parte puede sacar el gemelo digital y cómo un equipo de agentes arma el borrador. El problema y la demo están en [PROBLEMA_Y_MVP.md](PROBLEMA_Y_MVP.md).

Fuente principal: el [Decreto 30 de 2017 del MTT](https://www.bcn.cl/leychile/navegar?idNorma=1131679), «Reglamento sobre mitigación de impactos al sistema de movilidad local derivados de proyectos de crecimiento urbano». Lo dicta la [Ley 20.958](https://www.bcn.cl/leychile/navegar?idLey=20958) de aportes al espacio público. La versión vigente es del 7 de diciembre de 2022. Los artículos citados abajo son de ese decreto.

## 1. Qué es y cómo se tramita

Todo proyecto que genera viajes tiene que mitigar su impacto en la movilidad del entorno. El trámite es así:

1. **El titular ingresa el proyecto al SEIM** (Sistema de Evaluación de Impacto en la Movilidad), con sus usos y superficies (art. 1.2.1).
2. **El SEIM estima los flujos que induce el proyecto** con tasas oficiales por uso de suelo. Lo hace en cinco períodos: punta mañana laboral, punta mediodía laboral, punta tarde laboral, punta mediodía de fin de semana y punta tarde de fin de semana (arts. 1.2.2 y 1.2.3).
3. **Con el período más crítico, el SEIM fija la categoría del informe** (art. 1.2.6).
4. **Un consultor inscrito en el registro de la Subsecretaría de Transportes elabora el informe.** Para las categorías Intermedio y Mayor es obligatorio que lo haga un consultor inscrito (art. 4.1.1).
5. **La SEREMITT tiene 60 días corridos para aprobar, observar o rechazar el informe.** Antes consulta a la DOM, a la Dirección de Tránsito municipal, a la UOCT y a otros organismos, que tienen 30 días para responder (art. 4.3.1). Si hay observaciones, se presenta un informe corregido y vuelve a correr el plazo.

### Las categorías

Sin IMIV quedan los proyectos que inducen menos de 20 veh/h en auto **y** menos de 40 viajes/h en otros modos en su período más crítico (art. 1.2.6). Si superan cualquiera de los dos umbrales, la categoría se fija así:

| Categoría | Auto (veh/h) | Otros modos (viajes/h) |
|---|---|---|
| Básico | 20 a 80 | 40 a 160 |
| Intermedio | más de 80 a 250 | más de 160 a 500 |
| Mayor | más de 250 | más de 500 |

Los valores de la tabla vienen de la presentación del reglamento del MTT. En el texto de Ley Chile la tabla es una imagen, así que hay que confirmarlos contra el decreto publicado.

**El mall de El Cortijo casi seguro cae en IMIV Mayor.** Un mall abierto de decenas de miles de metros cuadrados atrae bastante más de 250 autos por hora en la punta del sábado. La cifra exacta sale de la tasa oficial de comercio del art. 1.2.3. Esa tabla también es una imagen y falta transcribirla.

## 2. Qué tiene que traer un IMIV Mayor

El contenido mínimo está en el art. 3.1.2. Esta es la lista, con lo que el gemelo aporta en cada punto:

| Contenido (art. 3.1.2) | Qué pide | Lo aporta el gemelo |
|---|---|---|
| a) Declaración del tipo de informe | Único o conjunto | El agente lo completa |
| b) Ficha resumen del proyecto | Usos, superficies, estacionamientos | Parámetros que ingresa el usuario |
| c) Esquema del proyecto | Accesos, estacionamientos, vías internas, distancias a intersecciones | Parcial: accesos sobre el mapa |
| d) Certificado de informaciones previas | Lo emite la DOM | No; lo adjunta el titular |
| e) Definiciones iniciales | Área de influencia, temporada, períodos y corte temporal | Sí |
| f) Situación actual | Planimetría, mediciones, modelo calibrado, niveles de servicio y diagnóstico | Parcial: modelo y diagnóstico; las mediciones de campo son obligatorias |
| g) Situación base | Demanda proyectada al año de corte, sin el proyecto | Sí |
| h) Situación con proyecto | Distribución de los viajes del mall y su efecto en la red | Sí: es lo que el gemelo hace mejor |
| i) Cuantificación de impactos | Peatones, ciclistas, transporte público y autos | Sí, con los criterios de la sección 3 |
| j) Situación con proyecto mitigado | Medidas sobre un plano 1:1.000 y su modelación | Modelación sí; el plano lo dibuja el consultor |
| k) y l) Etapas y garantías | Si corresponde | El agente deja el texto propuesto |
| m) Anexo digital | Mediciones, planos y archivos de los modelos | Sí: un `network.json` por escenario |

Otras reglas que el informe tiene que respetar:

- **Área de influencia:** en un IMIV Mayor sale de cómo se dispersan los viajes del proyecto en la red vial, con rutas de entrada y salida hacia cada punto cardinal (arts. 3.2.1 a 3.2.3).
- **Temporada:** la normal va de marzo a noviembre. Diciembre no cuenta para ninguna temporada (art. 3.2.4).
- **Mediciones:** en día laboral, martes, miércoles o jueves con clases; en fin de semana, sábado o domingo sin feriado pegado (art. 3.2.4). Esto obliga a medir en terreno: el gemelo no las reemplaza.
- **Períodos:** un IMIV Mayor analiza los tres períodos más críticos del proyecto (art. 3.2.5).
- **Corte temporal:** el año siguiente al inicio del pleno funcionamiento. Si se garantizan obras de infraestructura, se suman tres años (art. 3.2.6).
- **Modelo:** en un IMIV Mayor tiene que poder reasignar flujos en la red, con matrices de viajes, zonas, conectores, arcos y nodos (art. 3.3.6). La herramienta tiene que estar validada por la UOCT y SECTRA.

## 3. Cuándo se considera mitigado

El reglamento pide que, con el proyecto funcionando, los niveles de servicio queden «semejantes» a los de la situación base. Para los autos lo dice con números (art. 3.6.11):

| Criterio | Umbral |
|---|---|
| Aumento del costo social de operación de la red (tiempos de viaje y combustible), en cada período analizado | Hasta 5 % sobre la situación base. Sube a 8 % si el proyecto mejora los buses más allá de lo que le toca mitigar |
| Grado de saturación de cada pista o arco | Hasta 85 % en la situación con proyecto |

Para los demás modos (arts. 3.6.4 a 3.6.9):

- **Ciclistas:** si usan ciclovías existentes, estas tienen que operar al menos con nivel de servicio C.
- **Transporte público:** hasta 100 viajes/h en transporte público, basta con las medidas obligatorias; sobre eso hay criterios propios.
- **Peatones:** se revisan las veredas y los cruces que usan los viajes del proyecto.

En proyectos de equipamiento como un mall, las medidas adicionales deben favorecer el transporte público, la caminata y la bicicleta, más que soluciones que solo ayuden al auto (art. 3.6.3).

**Estos umbrales son lo que hace posible automatizar la mitigación.** Son condiciones que el gemelo puede calcular en cada escenario, y que un agente puede perseguir probando medidas hasta cumplirlas.

## 4. Los agentes

El IMIV tiene un orden fijo que dicta el reglamento, así que el flujo lo controla el código: cada etapa la hace un agente, en orden, y cada una deja un capítulo. Los agentes usan Claude (`claude-opus-5-5`) y herramientas que leen el gemelo y el reglamento.

**Regla de oro: ningún agente inventa un número.** Cada cifra del informe sale de una herramienta (el gemelo, las tasas o una medición) y cada exigencia cita su artículo. Los umbrales del 5 % y del 85 % los revisa código, no el modelo.

| Agente | Capítulos (art. 3.1.2) | Qué hace | Herramientas |
|---|---|---|---|
| Proyecto y categoría | a, b, e | Estima los flujos de los cinco períodos con las tasas oficiales, fija la categoría, los tres períodos críticos, la temporada y el año de corte | `estimar_flujos`, `buscar_reglamento` |
| Área de influencia y situación actual | e, f | Traza las rutas de entrada y salida por punto cardinal sobre la red, elige las intersecciones, describe la situación actual con el gemelo calibrado y la velocidad real de los buses (Croma), y diagnostica conflictos | `consultar_red`, `situacion_actual`, `velocidad_buses` |
| Escenarios | g, h | Arma la situación base al año de corte y la situación con proyecto, con la distribución de los viajes del mall | `correr_escenario` |
| Impactos y mitigación | i, j | Calcula los criterios de la sección 3; si alguno falla, elige medidas del catálogo, corre el escenario mitigado y repite hasta cumplir o agotar los intentos | `correr_escenario`, `verificar_semejanza`, `catalogo_medidas` |
| Revisor | todos | Revisa el borrador contra el contenido mínimo y contra los criterios, como lo haría la SEREMITT, y anota lo que falta (mediciones de terreno, CIP, plano 1:1.000) | `buscar_reglamento`, `checklist_imiv` |
| Redactor | todos | Escribe el borrador con el índice del art. 3.1.2, mapas de diferencias, tablas y el anexo digital | `mapa_diferencias`, `exportar` |

El catálogo de medidas parte con las que calzan con El Cortijo: acceso por la caletera de Vespucio en vez de una calle local, pista de viraje, reprogramación de semáforos, paradero y prioridad para buses en Independencia, cruce peatonal y conexión con el Metro Los Libertadores, estacionamiento con tarifa y horario de la logística.

### Lo que el agente no reemplaza

- **La firma:** un IMIV Mayor lo tiene que elaborar un consultor inscrito. El producto entrega el borrador y el anexo digital; el consultor lo revisa y lo firma.
- **Las mediciones de terreno:** el reglamento exige contar en días y temporadas específicas. El gemelo sirve para diseñar antes de medir y para decidir dónde medir.
- **La herramienta validada:** la modelación oficial tiene que hacerse con software validado por la UOCT y SECTRA. El gemelo sirve para prefactibilidad y diseño, y su anexo se puede rehacer en la herramienta validada.

### Cómo se conecta con el resto del repo

Un servicio nuevo, `apps/agent` (Python), recibe los parámetros del proyecto y escribe en `data/imiv/<proyecto>/`:

- `run.json`: el avance de cada agente, para que el front lo muestre en vivo.
- `imiv.md`: el borrador.
- `imiv.json`: las cifras con su fuente.

Para correr escenarios, llama al modelo (`apps/model`). Cada escenario es un `network.json` con los mismos `id` que lee el front, más sus indicadores en `scenarios.json`. Los indicadores que pide el reglamento se agregan a ese archivo:

| Campo | Qué es |
|---|---|
| `costo_social_delta_pct` | Aumento del costo social sobre la situación base, por período. En el MVP se aproxima con los vehículos-hora; el combustible se suma por velocidad si alcanza el tiempo |
| `saturacion_max` | Mayor grado de saturación (flujo sobre capacidad) entre los tramos del área de influencia |
| `arcos_sobre_85` | Los `id` de los tramos que pasan el 85 % |
| `vel_buses` | Velocidad media de los buses en Independencia y Vespucio |
| `pct_local` | Parte del tránsito nuevo que pasa por calles locales |

## 5. Pendientes

1. ~~Transcribir las tasas del art. 1.2.3 y los umbrales del art. 1.2.6.~~ Hecho en `data/normativa/ds30_tablas.json` para comercio, educación, salud y departamentos. Falta llevarlas a `apps/model/tipologias.json` y sumar el umbral de otros modos (40/160/500 viajes/h) a `categoria_imiv`.
2. Saber la superficie y los accesos del mall: los mentores de Patagónica.
3. Indexar el decreto por artículo para `buscar_reglamento`. El texto ya está en `data/normativa/leyes/DS-30-2017-MTT_reglamento-IMIV.pdf`.
4. Leer los arts. 3.6.4 a 3.6.9 en detalle, para los criterios de peatones y buses.
5. **Fin de semana, postergado a propósito (6-12-2026).** El modelo simula solo los tres períodos laborales (PM-L, PMd-L, PT-L). Para la categoría basta: en un mall el período más crítico del DS 30 es la punta tarde laboral (1,4 + 1,4 veh/h cada 100 m², contra 1,1 + 1,1 el fin de semana). Pero un IMIV Mayor analiza los tres períodos más críticos (art. 3.2.5), y en un mall esos son PT-L, PMd-F y PT-F: faltan dos. Para sumarlos hacen falta conteos o un perfil de fin de semana para el tránsito base, que hoy no hay. Mientras tanto, el borrador los marca como «por modelar».
6. Revisar los IMIV aprobados de Conchalí (`data/imiv/catalogo.csv`): hay 13, entre ellos dos IMIV Mayor de colegios y varios de edificios. Sirven para contrastar las tasas del catálogo de tipos y para calibrar con sus conteos.

## Fuentes

- [Decreto 30 de 2017 del MTT, Ley Chile](https://www.bcn.cl/leychile/navegar?idNorma=1131679)
- [Ley 20.958, Ley Chile](https://www.bcn.cl/leychile/navegar?idLey=20958)
- [Reglamento del registro de consultores IMIV, Ley Chile](https://www.bcn.cl/leychile/navegar?idNorma=1162948)
- [Presentación del reglamento IMIV](https://mfi.ese.cl/Archivos/Comunicaciones/Notas/Presentación_Reglamento_IMIV.pdf)
- [ChileAtiende: ingresar al SEIM](https://www.chileatiende.gob.cl/fichas/100450-ingresar-al-sistema-de-evaluacion-de-impacto-en-la-movilidad-seim)
