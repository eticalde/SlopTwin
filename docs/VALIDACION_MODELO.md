# Validación del modelo de tránsito

Con qué métricas se juzga el modelo, de dónde salen sus metas, con qué datos se miden y qué resultado dio cada una al 6-12-2026. La arquitectura está en [MODELO.md](MODELO.md) y las decisiones que estas métricas tomaron, en [DECISIONES_MODELO.md](DECISIONES_MODELO.md).

## Principios

- **Validar con datos que no entraron a la calibración.** TAG M3.1 (§3.3.1) lo pide así: cualquier ajuste que acerque el modelo a un dato convierte ese dato en calibración. Por eso los conteos se prueban dejando fuera el estudio que se mide, los tiempos de bus se ajustan en un corte de bip! y se prueban en otros, y los IMIV se simulan sin ajustar nada a ellos.
- **No pedir más precisión que la de los datos.** Las metas de las guías se adaptan al ruido medido de los propios datos, como propone FHWA 2019: error del modelo frente a la variación entre días o cortes.
- **Juzgar veredictos, no valores por arco, contra los IMIV.** Dos versiones del mismo IMIV (Plaza Premium V2 y V3) tienen cambios por arco que se correlacionan solo en 0,17, y la mitad de los pronósticos viales se desvía más de ±20 % (Flyvbjerg et al.). El IMIV es la referencia de la autoridad, pero es también un pronóstico.

## Datos

| Dato | Volumen al 6-12-2026 | Uso |
|---|---|---|
| Conteos de IMIV aprobados (`data/imiv/conteos_<zona>.csv`) | 144 tramos medidos en Conchalí, Santa Lucía y El Cortijo, de 2012 a 2025; 6 estudios con 5 o más tramos | M1 dentro de muestra; M2 y M3 dejando un estudio fuera |
| Etapas bip! de DTPM (ADATRAP) | Nueve cortes de día laboral, de agosto 2022 a abril 2026; M4 usa agosto 2022, abril 2024, noviembre 2025 y abril 2026, con 0,9 a 1,4 millones de etapas de bus por corte ubicadas en los trazados de las tres zonas | M4 (noviembre 2025 ajusta, los otros prueban); M5 |
| Informes IMIV (`data/imiv/informes_<zona>.csv`, `impacto_<zona>.csv`) | 48 informes no rechazados en las tres zonas (42 con el punto que imprime el informe, porque algunos de esos puntos quedan fuera de la red), 19 con impacto en el costo social (IMP) declarado, 3 con IMP sobre 5 %, y el par Plaza Premium V2 (rechazado) y V3 (aprobado) | M6 |
| Conteos repetidos del mismo cruce | 36 horas-acceso en Santa Lucía contadas con 1 a 6 meses de diferencia; 5 cruces de Conchalí contados en 2016 y 2024 | Ruido de los conteos y crecimiento real |
| Banco de proyectos | 17 proyectos de cuatro tipos en ocho sitios de Conchalí | P5 a P7 |

## Métricas de término

El trabajo de calibración termina cuando M2, M4, M5 y M6 se cumplen, o cuando dos rondas seguidas no mejoran ninguna.

| # | Qué mide | Definición | Meta | Fuente |
|---|---|---|---|---|
| M1 | Ajuste en tramos contados (se informa) | Horas-tramo con GEH < 5, con GEH = √(2(M − C)² / (M + C)) sobre flujos horarios | 85 % | TAG M3.1, tabla 2; MESPIVU §10.4.3 |
| M2 | Total por estudio dejado fuera | Para cada estudio con 5 o más tramos contados: se calibra sin sus conteos y se compara Σ modelo / Σ conteo en sus tramos y horas | 2 de cada 3 estudios dentro de ±15 %, **o** media de \|ln(modelo/conteo)\| ≤ 16 % con \|sesgo\| ≤ 5 % | TAG M3.1, tabla 1 (pantallas) y POPE (±15 %); forma en conjunto según FHWA 2019 con el ruido de los conteos |
| M3 | Flujo por tramo dejado fuera (se informa) | Horas-tramo de estudios dejados fuera con GEH < 5 | Referencia 85 %, sin meta | TAG M3.1, tabla 2 y §3.3.1 |
| M4 | Tiempo de bus por corredor | Rutas de 3 a 15 km armadas con pares de paraderos de bip! (10 etapas o más por celda), en cuatro períodos (07–09, 11–14, 18–20 y 21–23 h). Tiempo de bus del modelo = tiempo de auto × factor por zona y período, ajustado en noviembre 2025. Cuenta la parte de las rutas-período dentro de 15 % o 1 minuto del tiempo observado | Al menos 90 % del techo de los datos en abril 2024 y en abril 2026 | TAG M3.1, tabla 3 y §4.3.3; FHWA 2019 (criterios III y IV); MESPIVU (20 %) como piso |
| M5 | Cambio antes y después de abrir un proyecto | Diferencia en diferencias del tiempo de bus entre dos cortes, en pares de paraderos cerca del proyecto contra pares de control. Un caso es detectable si el cambio observado supera 2σ del mismo cálculo en puntos al azar | En casos detectables: signo correcto en 2 de 3, magnitud dentro de 2σ o de ±40 % en 2 de 3, y no peor que el IMIV en la mitad. Decide desde 5 casos detectables | NCHRP 934; Flyvbjerg et al. (±40 % es su percentil 75); POPE; FHWA 2019 (banda de 2σ) |
| M6 | Veredicto contra los IMIV | Los criterios P2, P3 y P4 de la tabla siguiente | Los tres | DS 30: reglas del 5 % de costo social y 85 % de saturación |

**Techo de M4.** El 85 % de TAG no se alcanza ni con datos perfectos: usar los tiempos observados en noviembre 2025 como predicción deja dentro de tolerancia al 80 % de las rutas de abril 2024 y al 92 % de las de abril 2026, porque los tiempos de bus cambian por obras y cambios de recorrido. La meta es llegar al 90 % de ese techo.

**Por qué M1 y M3 no deciden.** Dos conteos del mismo acceso con meses de diferencia difieren 28 % en promedio. Contra un solo conteo, un modelo perfecto llegaría a GEH < 5 en 53–58 % de las horas-acceso, bajo el 85 % de TAG y MESPIVU. Además, dos calles de la misma clase y zona difieren en un factor de 2,4 a una desviación estándar: sin una matriz origen-destino real, ningún predictor por clase de calle cierra esa brecha. A nivel de estudio el ruido baja a 5–15 %, y por eso M2 usa ±15 %.

### Criterios de robustez

Se informan junto a las métricas de término. P2–P4 forman M6.

| # | Criterio | Meta |
|---|---|---|
| P1 | Horas-tramo contadas con GEH < 5 (igual a M1) | ≥ 80 % |
| P2 | IMIV no rechazados que cumplen en el modelo | ≥ 85 % |
| P3 | Informes con IMP sobre 5 % que la regla del 5 % detecta, y falsas alarmas entre los de IMP hasta 5 % | ≥ 2 de 3, con ≤ 1 falsa alarma |
| P4 | Plaza Premium: V3 cumple el costo social y V2 no, cada uno en su año de corte | Ambos |
| P5 | Veredictos del banco que cambian con ±5 % de demanda de hoy | ≤ 2 |
| P6 | Casos en que el costo baja cuando la red se carga más (±5 % de demanda, ±10 % de flujo de saturación, ±1 año de horizonte) | 0 |
| P7 | Obras dibujadas que mueven los indicadores en la dirección esperada | 100 % |
| P8 | Tiempo por pedido | ≤ 2 s |
| S1 | Sesgo y error absoluto medio del costo contra el IMP de los informes | \|sesgo\| ≤ 1 punto, error ≤ 1,5 puntos |
| S2 | Orden de los proyectos por impacto (Spearman, 19 informes) | ≥ 0,46 (p < 0,05) |

## Resultados al 6-12-2026

Tres versiones del modelo:

- **BPR:** el modelo con curva BPR, anterior a #44. Sus resultados con IMIV usan el punto del catálogo y los datos de entonces.
- **Antes de #47:** el modelo de tramos con semáforos, colas y derrame (#44–#46), con la calibración por tipo de calle en todas las zonas.
- **Con #47 (main):** el mismo modelo con la calibración híbrida por zona ([decisión 18](DECISIONES_MODELO.md#18-calibración-híbrida-por-zona)).

Salvo que se indique otra cosa, los informes se simulan en el punto que imprime el informe, y los de vivienda con la superficie residencial de sus usos.

| Métrica | Meta | BPR | Antes de #47 | Con #47 (main) |
|---|---|---|---|---|
| M1 | 85 % (se informa) | 10 % | 92 %¹ | — |
| M2, por estudio | ≥ 2/3 dentro de ±15 % | 2/4 | 3/6 | **4/6** |
| M2, en conjunto | ≤ 16 % y \|sesgo\| ≤ 5 % | 25,8 %, +25,8 % | 21,9 %, +14,5 % | 18,4 %, −1,0 % |
| M3 | 85 % (se informa) | 17 % | 16 % | 23 % |
| M4, abril 2024 / abril 2026 | ≥ 71,7 % / ≥ 82,8 % (90 % del techo)² | Sin factor de bus: el bus observado tarda 2,6–3,8 veces el auto del modelo | 67,0 % / 73,7 %² | 65,0 % / 76,3 %² |
| Perfil punta/mediodía de Conchalí en la tarde, dentro de ±10 % de bip! (se informa) | — | — | Sí (1,16 contra 1,19) | No (1,06) |
| M5 | 2 de 3 casos detectables | No decidible | No decidible | No decidible |
| P2 | ≥ 85 % | 43/48 (90 %) | 35/42 (83 %) | **42/47 (89 %)** |
| P3 | ≥ 2 de 3, ≤ 1 falsa alarma | 0 de 3, 0 | 1 de 3, 0 | 1 de 4, 0 |
| P4, V3 / V2, punto del informe | V3 ≤ 5 %, V2 > 5 % | — | 6,6 / 29,5 % | **2,5 / 11,2 %** |
| P4, V3 / V2, punto del catálogo | V3 ≤ 5 %, V2 > 5 % | 0,8 / 1,3 % | **2,7 / 7,6 %** | 1,6 / 3,7 % |
| P5 | ≤ 2 | **2** | 3 | 4 |
| P6 | 0 | — | 18 | 21 |
| P7 | 100 % | — | 21 de 23 pruebas; un semáforo dibujado no baja la demora de la calle que cruza en ninguno de 4 sitios¹ | — |
| P8 | ≤ 2 s | **0,8 s** | **0,6–1,3 s**; hasta 2,1 s el primer pedido en un año de horizonte nuevo¹ | — |
| S1, sesgo / error | ≤ 1 / ≤ 1,5 puntos | −3,55 / 3,61 | −1,33 / 2,90¹ | −2,24 / 2,97 |
| S2 | ≥ 0,46 | −0,09 | 0,28¹ | 0,38 |

En negrita, lo que cumple. «—»: no se midió con esa versión. P4 se mide con el costo en la punta tarde, V3 en 2027 y V2 en 2031. Con el punto del informe, algunos informes quedan fuera de la red, así que P2 cuenta 47 informes no rechazados y no 48: el de Miraflores DS 49 queda 5 km al oeste de Conchalí.

La columna «Con #47» sale de los scripts de `apps/model/validacion/`. Plaza Premium se dimensiona con los autos de punta tarde que declara cada versión, igual que los demás informes, y la regresión de cada zona usa una fila por calle.

¹ Medido con los datos anteriores a c84e251 y los informes en el punto del catálogo; con #47 no se volvió a medir.

² Con #47, medido con las celdas de `celdas.py` sobre la red ampliada de Santa Lucía, que pasa de unas 45 a unas 220 rutas por corte. Con las celdas anteriores, calzadas sobre la red original de Santa Lucía, la meta era 59,4 % / 72,0 %, y M4 daba 67,0 % / 73,7 % antes de #47 y 69,9 % / 75,4 % con #47.

El modelo BPR cumplía P2 y P5 porque casi no respondía al proyecto: su costo era alrededor de 3 % del IMP de los informes. El banco de #44 en adelante usa las tasas del DS 30, que suben los viajes de sus proyectos, así que P5 y P6 no se comparan con los del modelo BPR.

## Qué se cumple y qué no

| Estado | Métricas | Por qué |
|---|---|---|
| Se cumple | M2 (por estudio), P2, P4 en el punto del informe | La calibración híbrida baja el tránsito de las calles sin conteo de Conchalí y Santa Lucía al nivel que piden los conteos, y eso saca de la falla a El Olivo, a Monjitas 690 y al V3 de Plaza Premium |
| Cerca | M2 en conjunto | 18,4 % contra una meta de 16 %. Miraflores (1,32 veces lo contado) y Quilicura (0,69) quedan fuera de ±15 % |
| No se cumple | M4 | 65,0 % y 76,3 % contra metas de 71,7 % y 82,8 %: 82 % y 83 % del techo, contra 90 %. Con la red ampliada, Santa Lucía da cuatro de cada cinco rutas, y sus tiempos de bus cambian poco entre cortes: su techo es 82 % en abril 2024 y 94 % en abril 2026, y el modelo llega a 66 % y 76 %. En Conchalí y El Cortijo las celdas nuevas cambian poco el resultado: 58 % y 67 % en abril 2024, 73 % y 81 % en abril 2026 |
| No se cumple | P3 | Los cuatro informes con IMP sobre 5 % están en Santa Lucía. El modelo detecta Campus Urbano (13,7 % contra 7,75 % del informe) y no los otros tres. Bajar el tránsito sin conteo, que pide M2, lleva San Francisco de 8,7 % a 2,1 % y Prat II de 4,4 % a 2,1 %, y ningún cambio probado sube Brasil-Rosas sobre 5 %. Ampliar la red de Santa Lucía para cubrir los puntos de esos informes tampoco los sube: el modelo responde poco a proyectos residenciales chicos. La saturación base del modelo en los cruces de los IMIV de Santa Lucía y Conchalí es 0,86 veces la de los informes en semáforos (capacidad 1,00 veces), sin un sesgo común que explique P3; en San Francisco ningún cruce está cerca de la capacidad en ninguno de los dos modelos. A Prat II le faltan 12 de sus 14 cruces en la red. Ajustar Santa Lucía a esos informes sería calibrar con los datos que juzgan |
| No se cumple | P4 en el punto del catálogo | Con menos tránsito sin conteo, V2 baja a 3,7 % en el punto del catálogo, a 470 m del punto del informe |
| No se cumple | P5, P6 | El área de influencia sale de un umbral de autos del proyecto: una red más cargada suma tramos al área y diluye el porcentaje. El área fija lo resolvía y rompía P4 ([decisión 7](DECISIONES_MODELO.md#7-área-de-influencia-fija-no-adoptada)). La calibración híbrida suma un cambio de veredicto y tres violaciones |
| No se cumple | P7 | Los cruces de prioridad no tienen demora por ceder el paso, así que un semáforo nuevo solo le quita verde a la calle lateral ([decisión 8](DECISIONES_MODELO.md#8-aceptación-de-brechas-en-cruces-de-prioridad-no-adoptada)) |
| No decidible | M5 | Con nueve cortes de bip! (agosto 2022 a abril 2026) y quitando los efectos de cada par de paraderos, de zona por período y corte, y de corredor por temporada, la banda de ruido baja a 7–20 % (2σ). Un proyecto del tamaño de un IMIV cambia el tiempo de bus en 0–9 % según el modelo. Hay 3 casos detectables de 2 proyectos (Activa David Arellano y Campus Urbano), y en Conchalí el cambio coincide con las obras de Fermín Vivaceta y con alzas en los controles a 0,5–1 km. La ampliación de Sodimac de 2016 no se construyó, así que su reconteo no es un caso. M5 decide desde 5 casos detectables; necesita cortes posteriores a abril 2026 y proyectos grandes |

## Término de la calibración

La calibración terminó el 6-12-2026 por la regla de dos rondas sin mejora: más cortes de bip!, la red ampliada de Santa Lucía y la comparación de la saturación base con la de los IMIV no cambiaron el estado de ninguna métrica. Se cumplen M2 (por estudio), P2 y P4 en el punto del informe; P3 no se cumple y M5 no se puede decidir con los datos de hoy. M4 se cumplía con las celdas calzadas sobre la red original de Santa Lucía y deja de cumplirse al volver a calzarlas sobre la red ampliada.

Para retomar: cortes de bip! posteriores a abril 2026 con proyectos grandes abiertos (M5); los cruces de Prat II y los viajes que declara cada IMIV (P3).

Con #47 empeoran P3, P4 en el punto del catálogo, P5, P6 y el perfil de congestión de Conchalí en la tarde: con menos tránsito sin conteo, la punta del modelo se aplana.

## Límites conocidos

- **Calles sin conteo.** Su flujo sale de la demanda estimada escalada con los conteos de la zona. Fuera de muestra, 23 % de las horas-tramo quedan con GEH < 5. En Conchalí y Santa Lucía, el piso del factor fija el nivel de la mayoría de las arterias sin conteo. El modelo sirve para totales por corredor y para comparar sin y con proyecto; no da el flujo de una calle sin conteo con la precisión de TAG.
- **Solo los autos del proyecto eligen ruta.** El tránsito de hoy no se desvía por la congestión nueva; eso pide una matriz origen-destino real.
- **Tramos contados a capacidad.** Algunos conteos igualan o superan la capacidad modelada del tramo (por ejemplo, Fermín Vivaceta y Eduardo Frei Montalva cerca de Don Francisco). Un proyecto que los cruza suma cola a todo su tránsito y su costo crece mucho.
- **Ubicación de los informes.** El catálogo ubica varios informes a 0,3–1,8 km de su dirección real, y el resultado cambia con el punto, como muestra P4. Desde c84e251 los estudios usan el punto que imprime el informe cuando lo trae.
- **Planes de semáforo** de la simulación del mapa, con ciclo fijo y desfases inventados, no los de la UOCT ([decisión 12](DECISIONES_MODELO.md#12-planes-de-la-uoct-postergados)).
- **Solo día laboral.** No hay perfil de fin de semana.

## Cómo repetir la validación

Los scripts de `apps/model/validacion/` miden estas métricas con los datos del repositorio; su [README](../apps/model/validacion/README.md) dice qué mide cada uno y cómo correrlo. Los pasos son estos.

**M2 y M3, conteos dejando un estudio fuera.**

1. Baja los datos crudos de cada zona con `bash apps/front/scripts/fetch_raw.sh <zona>`.
2. Para cada estudio con 5 o más tramos contados, saca sus filas de `data/imiv/conteos_<zona>.csv` y corre `build_demo_data.py` con el método de calibración de la zona. La construcción es determinística, así que solo cambia lo que dependía de esos conteos.
3. En los tramos del estudio (`data/imiv/accesos_<zona>.csv`) y sus horas contadas, compara el flujo de `network.json` con el conteo. Deja fuera los tramos que otro estudio también cuenta.
4. M2: Σ modelo / Σ conteo por estudio. M3: GEH por hora-tramo.

**M4, tiempo de bus contra bip!.**

1. Baja las tablas de etapas de los cortes desde https://www.dtpm.cl/descargas/modelos_y_matrices/ (por ejemplo, `Etapas-2026-04.zip`) a `data/raw/adatrap/`. Pesan unos 2 GB por corte y no se versionan.
2. Corre `celdas.py` por corte: filtra etapas de bus en día laboral con bajada inferida y subida o bajada en los paraderos de las zonas, sin leer el identificador de tarjeta.
3. El script empareja cada servicio con un trazado GTFS por la geometría de sus paraderos y calcula la mediana del tiempo de cada par de paraderos por período. Deja las celdas con 10 etapas o más.
4. También calza cada par sobre los tramos de `network.json` (cada 10 m, a 15 m o menos y en el mismo sentido). `buses.py` une los pares en rutas de 3 a 15 km.
5. Tiempo de auto del modelo: la serie de velocidad de la situación sin proyecto de `apps/model/red.py`, promediada en los intervalos de cada período. Ajusta el factor por zona y período en noviembre 2025 (mediana de observado sobre modelo) y cuenta las rutas dentro de 15 % o 1 minuto en los otros cortes.
6. Techo: el mismo conteo usando los tiempos observados de noviembre 2025 como predicción. `buses.py --escribir-factor` escribe el `factor_bus.json` de cada zona con el factor del corte de ajuste, medido sobre la velocidad de `network.json`, que es la que el modelo multiplica por el factor.

**M6 y P2–P4, IMIV.** Simula cada informe con `servidor.Modelo` de la zona (o `POST /api/proyecto`): un terreno chico en el punto del informe, el tipo de uso que declara, los autos en su hora punta que declara (o su superficie, y en vivienda la superficie residencial) y su año de corte como `horizonte`. Compara el veredicto y el costo por período con `impacto_<zona>.csv`. Plaza Premium V3 va en 2027 y V2 en 2031.

**P5 y P6.** `banco.py` corre el banco con la demanda de hoy ×0,95 y ×1,05, el flujo de saturación y la capacidad por clase ×0,9 y ×1,1, y el horizonte de 2026 a 2028, y cuenta veredictos que cambian y costos que bajan con más carga.

## Fuentes

- DfT, TAG Unit M3.1 Highway Assignment Modelling (mayo 2026): https://www.gov.uk/government/publications/tag-unit-m3-1-highway-assignment-modelling
- FHWA, Traffic Analysis Toolbox Vol. III (2004), §5.6: https://ops.fhwa.dot.gov/trafficanalysistools/tat_vol3/sect5.htm
- FHWA, Traffic Analysis Toolbox Vol. III, actualización 2019 (FHWA-HOP-18-036), cap. 5: https://ops.fhwa.dot.gov/publications/fhwahop18036/chapter5.htm
- MDS–SECTRA, MESPIVU 2013, §10.4: https://sni.gob.cl/wp-content/uploads/1496175178wpdm_mespivu_2013.pdf
- MTT, DS 30 (2017), reglamento de IMIV: https://www.bcn.cl/leychile/navegar?idNorma=1131679
- TRB, NCHRP Report 934, Traffic Forecasting Accuracy Assessment Research (2020): https://www.trb.org/main/blurbs/179914.aspx
- Flyvbjerg, Holm y Buhl (2005), Inaccuracy in Traffic Forecasts, *Transport Reviews* 26(1): https://arxiv.org/abs/1303.6654
- Highways England, POPE Meta 2015: https://assets.publishing.service.gov.uk/media/5a81a7f1e5274a2e8ab55276/POPE___Meta_2015_Final_210116_-_FINAL.pdf
- Highways England, POPE Meta Insight Paper 2019: https://assets.publishing.service.gov.uk/media/5c791636e5274a0ecbe9a23b/POPE_Meta_Insight_Paper_2019.pdf
- Kieu, Bhaskar y Chung (2015), Empirical modelling of the relationship between bus and car speeds on signalised urban networks, *Transportation Planning and Technology* 38(4): https://eprints.qut.edu.au/82348/. Respalda validar tiempo de bus contra tiempo de bus: convertir el bus a auto agrega 5–7 % de error en el mejor caso publicado.
