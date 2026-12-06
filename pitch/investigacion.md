# Investigación para el pitch de Inercia

Hallazgos para el pitch de Inercia, el nombre de la app (el repo sigue llamándose SlopTwin), en el Hack Infra Futuro 2026, Track 02 «Digital Twins para la movilidad urbana». Todo se consultó el 5 de diciembre de 2026.

**Cómo leer las marcas:**

- **[V] Verificada:** la cifra se leyó en la fuente citada.
- **[I] Indirecta:** viene de prensa que cita otra fuente o de un resumen de buscador, sin abrir el original. No va en las láminas sin advertencia.
- **[E] Estimación propia:** cálculo nuestro a partir de cifras verificadas. Las estimaciones están juntas en la sección 6.

Las láminas usan solo cifras [V] y cálculos simples sobre ellas, como el promedio anual del catálogo o la razón entre dos presupuestos. Las dos láminas de demo (el mall y el parque) muestran resultados del modelo, y lo dicen al pie.

---

## 1. Oportunidad financiera

### 1.1 El catálogo de informes viales aprobados (datos propios)

Fuente: `data/imiv/catalogo.csv`, 3.523 informes (IMIV, EISTU e IVB) aprobados en Chile. Lo arma [apps/imiv](../apps/imiv/README.md) desde el [mapa de estudios aprobados de Consultores ITM](https://www.consultoresitm.cl/mapa.html), que enlaza cada informe a su carpeta en la Biblioteca Digital de Transportes del MTT. **[V]**, contado por nosotros.

**Por año y categoría** («Otro» agrupa IMIV sin categoría, complementarios, EISTU, IVB y otros):

| Año | IMIV Básico | IMIV Intermedio | IMIV Mayor | Otro | Total |
|---|---|---|---|---|---|
| 2022 | 311 | 251 | 48 | 31 | 641 |
| 2023 | 166 | 519 | 126 | 14 | 825 |
| 2024 | 60 | 330 | 93 | 71 | 554 |
| 2025 | 35 | 280 | 53 | 150 | 518 |
| 2026 (hasta el 26-6) | 2 | 56 | 17 | 26 | 101 |

- **De 2022 a 2025 se aprobaron 2.538 informes: unos 635 al año.**
- Antes de 2022 casi todo son EISTU (617 en total) e IVB (286), del sistema anterior al IMIV.
- **Por tipo, en todo el catálogo:** 1.437 IMIV Intermedio, 617 EISTU, 574 IMIV Básico, 337 IMIV Mayor, 286 IVB, 246 IMIV sin categoría, 20 otros y 6 IMIV complementarios.
- **Por región:** la Metropolitana concentra 1.269 informes (36 %), seguida de Valparaíso (382), Maule (288) y Biobío (284).
- **Conchalí tiene 13**, entre ellos dos IMIV Mayor de colegios (Hellens y San Martín) y varios de edificios.
- **Advertencia:** la caída de los IMIV Básicos después de 2022 puede ser del catálogo y no del mercado. Los Básicos los revisa la Dirección de Tránsito municipal, y puede que no todos lleguen a la biblioteca del MTT. 2026 está incompleto.

**Consultoras que más aparecen** (columna `consultora`, juntando variantes del mismo nombre como «MHO», «MHO Consultores Asociados» y «MHO Consultores Asociados SpA»):

| Consultora | Informes |
|---|---|
| MHO Consultores Asociados | 350 |
| ITransporte | 214 |
| Urbano Proyectos | 209 |
| DSS | 115 |
| Urbanit | 113 |
| Delaci Consultores | 93 |
| Juan Antonio Ormazábal Somodevilla | 80 |
| MVTO Gestión en Movilidad | 67 |
| MSTD | 63 |
| G&S Ingenieros | 61 |

- Hay unos 800 nombres distintos de consultoras y consultores. Las cinco primeras aparecen en 1.001 de los 3.484 informes que traen consultora, cerca de 29 %.
- Es un mercado con unas pocas firmas grandes y una cola larga de consultores independientes: un canal de venta claro (las grandes) y un segmento que agradece una herramienta barata (los independientes).

### 1.2 Plazos y aprobación de los IMIV

| Dato | Valor | Fuente | Marca |
|---|---|---|---|
| Plazo legal de tramitación | 85 días en IMIV Básico, 120 en Intermedio y Mayor (corridos, más prórrogas); si el revisor no responde, opera el silencio positivo | [Hutt y Simonetti, ESE Business School, 5-7-2022](https://ese.cl/Archivos/Comunicaciones/PDF/2022/2022%2007%20Rol%20y%20tratamiento%20del%20impacto%20vial_GHutt_CSimonetti.pdf) | [V] |
| Mediana real de tramitación | 110 días en Básico, 148 en Intermedio, 166 en Mayor; 135 en total | [L. Gayozo, «Diagnóstico del SEIM», SOCHITRAN, 7-5-2026](https://www.sochitran.cl/wp-content/uploads/2026/06/Presentacion_SOCHITRAN_LGS.pdf), sobre 2.347 IMIV de 2021 a 2026 | [V] |
| IMIV que exceden el plazo legal | 74,7 % | Ídem | [V] |
| IMIV con más de una tramitación (reingresos) | 75,7 % | Ídem | [V] |
| Aprobación por categoría | Básico 88,0 %, Intermedio 87,7 %, Mayor 80,3 % | Ídem | [V] |
| Brecha entre regiones | La aprobación por SEREMITT va de 62 % (Los Ríos) a 97 % (Antofagasta); la mediana de plazo difiere hasta 52 días | Ídem | [V] |
| Peak de volumen | 727 IMIV en 2023; mezcla de 26 % Básico, 60 % Intermedio y 13 % Mayor; la RM tiene el 34 % del total y el 49 % de los Mayores | Ídem | [V] |
| Medidas exigidas por proyecto | 14,2 en Básico, 19,3 en Intermedio y 26,6 en Mayor; el 52 % de los Mayores exige un semáforo nuevo | Ídem | [V] |
| Primer año del SEIM | 1.273 IMIV ingresados: 33 % aprobados, 5 % rechazados y 62 % en trámite | [SOCHITRAN, 28-12-2022](https://sochitran.cl/2022/12/28/el-sistema-de-evaluacion-de-impacto-en-la-movilidad-seim-a-un-ano-de-su-puesta-en-marcha/) | [V] |
| Entrada en vigencia del IMIV | 18-11-2021: la Ley 21.284 postergó un año las mitigaciones directas de la Ley 20.958 por la pandemia | [MINVU, Ley de Aportes al Espacio Público](https://www.minvu.gob.cl/ley-de-aportes-al-espacio-publico/) y [Cámara de Diputados](https://www.camara.cl/cms/?p=30209) | [V] |

### 1.3 Cuánto cuesta un IMIV

No hay honorarios publicados: las consultoras cotizan a pedido. Lo único público son las licitaciones del Estado.

| Licitación | Adjudicado | Fuente | Marca |
|---|---|---|---|
| IMIV de la normalización del Hospital Barros Luco Trudeau (SSM Sur, 1057499-5-LE23) | $28.000.000 (estimado $36,5 MM; 3 ofertas) | [todolicitaciones.cl](https://www.todolicitaciones.cl/licitacion/1057499-5-LE23/informe-de-mitigacion-de-impacto-vial-al-sistema-de-movilidad-imiv-proyecto-normalizacion-hospital-barros-luco-trudeau-codigo-bip-30264723-0) | [V] |
| IMIV del Hospital de Licantén (SS Maule, 2189-66-LE23) | $11.199.000, a DSS S.A. (9 ofertas) | [todolicitaciones.cl](https://www.todolicitaciones.cl/licitacion/2189-66-LE23/consultoria-informe-de-mitigacion-de-impacto-vial-imiv-para-proyecto-reposicion-con-relocalizacion-hospital-de-licanten) | [V] |
| IMIV del Comité de Vivienda Villa 2006, Sotaquí (Municipalidad de Ovalle, 2708-48-L123) | $2.201.500 (5 ofertas) | [todolicitaciones.cl](https://www.todolicitaciones.cl/licitacion/2708-48-L123/informe-de-mitigacion-de-impacto-vial-imiv) | [V] |

**Rango observado: de unos $2 MM a $28 MM por informe.** Las fichas no dicen la categoría del IMIV, y los precios públicos pueden no representar los privados.

### 1.4 DIA y EIA en el SEIA

| Dato | Valor | Fuente | Marca |
|---|---|---|---|
| Proyectos ingresados en 2025 | 475 (429 DIA y 46 EIA), por US$ 57.928,6 MM | [Cuenta Pública SEA, jul-2026](https://www.sea.gob.cl/sites/default/files/imce/archivos/2026/07/27/Cuenta%20P%C3%BAblica%20SEA%20VF.pdf) | [V] |
| Proyectos aprobados en 2025 | 357 (318 DIA y 39 EIA), por US$ 41.533,5 MM, el monto más alto registrado; aprobación de 97,13 % | Ídem | [V] |
| Inmobiliarios en 2025 | 79 aprobados, 18 desistidos y 2 rechazados; segundo sector después de Energía (124) | Ídem (leído de un gráfico) | [V] |
| Plazo promedio real en 2025 | 399 días la DIA y 1.124 días el EIA; en diez años la DIA subió de 295 a 499 días | [Reporte Minero, 31-7-2026](https://www.reporteminero.cl/noticia/noticias/2026/07/sea-cuenta-publica-proyectos-evaluacion-ambiental-inversion) | [I] |
| Plazo del sector inmobiliario | 325 días en 2025; 77 % de los proyectos con atraso | [ICEP USS vía CNN Chile, may-2026](https://www.cnnchile.com/negocios/permisologia-costo-chile-3-mil-millones-2025-empleos-bloqueados/) | [V] |
| Costo de consultoría de un EIA | De ~11.000 UF en 2020 a ~25.000 UF; una DIA, de $130 MM a $300 MM (cifra gremial de la CPC) | [Ex-Ante, nov-2024](https://www.ex-ante.cl/economia/permisologia-costo-de-evaluacion-de-impacto-ambiental-de-un-proyecto-se-dispara-al-doble-en-cuatro-anos-alcanzando-los-950-millones/) | [I] |
| Costo de la línea de base de un EIA | ~US$ 2 MM; un EIA minero estándar, ~US$ 4 MM | [Diario Financiero, 17-4-2026](https://www.df.cl/empresas/industria/gastos-para-obtener-la-rca-alcanzan-hasta-us-30-millones-gremios-atentos) | [V] |
| Proyectos inmobiliarios en evaluación en octubre de 2026 | 7 | [SEA, reporte de octubre de 2026](https://www.sea.gob.cl/sites/default/files/imce/archivos/2026/11/13/Reporte%20de%20proyectos%20octubre%202026.pdf) | [V] |

### 1.5 Cuánto cuestan los atrasos en permisos

| Dato | Valor | Fuente | Marca |
|---|---|---|---|
| Permisología en el precio de una vivienda | 12,2 % (9,5 % en 2022): 488 UF sobre una vivienda de 4.000 UF | [Colliers, Ranking Pro Vivienda 2025, vía DF, 9-6-2025](https://www.df.cl/empresas/construccion/estudio-detecta-que-la-llamada-permisologia-ha-encarecido-los-precios-de) | [V] |
| Ciclo de un proyecto habitacional | 1.905 días, contra 1.298 hace siete años; casi la mitad son permisos | Ídem | [V] |
| Tiempo en permisos | 468 días en promedio: anteproyecto 148 y permiso de edificación 225; 555 días más que en 2019 | [Colliers vía Portal360, 23-6-2025](https://www.portal360inmobiliario.com/noticias/-permisologa-retrasa-proyectos-habitacionales-en-chile-se-suman-ms-de-555-das-al-tiempo-de-ejecucin) | [V] |
| Permisos de edificación en las DOM de la RM | 322,5 días en el primer semestre de 2025 y 147,2 en el de 2026 (−54,3 %), contra un plazo legal de 15 o 30 días; según La Tercera, la baja se explica sobre todo por menos solicitudes | [GPS Property vía La Tercera, 3-9-2026](https://www.latercera.com/pulso/noticia/tiempo-de-tramitacion-de-permisos-de-edificacion-disminuye-a-la-mitad-y-aumentan-las-aprobaciones/) | [V] |
| Costo de la permisología en 2025 | US$ 2.960 MM, 0,9 % del PIB (+20 % frente a 2024); unos 40 mil empleos de construcción en espera | [ICEP USS vía CNN Chile, may-2026](https://www.cnnchile.com/negocios/permisologia-costo-chile-3-mil-millones-2025-empleos-bloqueados/) | [V] |
| Costo de cada día de atraso en el SEIA | US$ 1,5 MM por día adicional (89 proyectos atrasados por US$ 7.357 MM; costo de oportunidad de US$ 265 MM). El inmobiliario es «el sector con mayores dificultades» | [Monitor de Inversiones SOFOFA, julio 2026](https://www.sofofa.cl/wp-content/uploads/2026/08/MIP-Julio-2026-v1.pdf) | [V] |
| Costo de los atrasos ambientales en 2025 | Más de US$ 1.300 MM | [OTEI FEN UChile, 8-8-2025](https://uchile.cl/noticias/231043/uchile-alerta-que-atrasos-ambientales-cuestan-us-1300-millones) | [V] |
| Diagnóstico CNEP 2023 | 63 permisos críticos de unos 439 trámites; casi 110.000 solicitudes entre 2018 y 2022; los permisos Clase 3 promedian 17 meses | [El Mostrador, 7-7-2023](https://www.elmostrador.cl/mercados/2023/07/07/hasta-11-anos-de-tramitacion-cnep-apunta-a-alta-demora-de-permisos-para-invertir-en-chile/) (los PDF de cnep.cl no cargaron) | [I] |
| Ley 21.770, Marco de Autorizaciones Sectoriales | Publicada el 29-9-2025. Crea la Oficina de Autorizaciones Sectoriales e Inversión (OASI) y la plataforma SUPER; el Ejecutivo comprometió al menos 30 % menos tiempo de tramitación sectorial | [BCN](https://www.bcn.cl/leychile/navegar?idNorma=1216930), [minuta OGP, 23-1-2026](https://ogp.economia.cl/wp-content/uploads/2026/01/Minuta-Institucionalidad-LMAS-23.01.2026.pdf) y [DLA Piper, 30-9-2025](https://www.dlapiper.com/es-cl/insights/publications/2025/09/chile-approves-framework-law-on-sectoral-authorizations) | [V] |
| Revi, IA de la CChC y CENIA para revisar permisos en las DOM | Piloto en Maipú y Providencia desde el 29-10-2025; acuerdo con Google para escalarla el 26-6-2026. Reduciría hasta 30 % los tiempos de revisión | [El Mostrador, 29-10-2025](https://www.elmostrador.cl/noticias/pais/2025/10/29/municipios-de-maipu-y-providencia-implementan-piloto-con-ia-para-acelerar-permisos-de-construccion/) y [Pauta, 26-6-2026](https://www.pauta.cl/actualidad/2026/06/26/acuerdo-entre-google-y-la-cchc-busca-agilizar-permisos-de-construccion-con-inteligencia-artificial.html) | [V] el piloto; [I] el 30 % |

**No encontramos:** un costo financiero por mes de atraso para proyectos inmobiliarios. Lo más cercano son el 12,2 % del precio de la vivienda (Colliers) y los US$ 1,5 MM por día para toda la cartera del SEIA (SOFOFA).

### 1.6 Mercado de consultoría de transporte e impacto vial

- **No existe una cifra publicada** del tamaño del mercado en Chile. Tampoco encontramos el número de consultores inscritos en el RECIMIV ni el presupuesto de SECTRA.
- **Proxy de volumen:** unos 600 a 730 IMIV al año (catálogo propio y SOCHITRAN). **[V]**
- La estimación de tamaño está en la sección 6.

### 1.7 Mercado de gemelos digitales

| Mercado | Cifra | Fuente | Marca |
|---|---|---|---|
| Gemelos digitales, global | US$ 21,14 mil MM en 2025 → US$ 149,81 mil MM en 2030 (CAGR 47,9 %) | [MarketsandMarkets, jul-2025](https://www.marketsandmarkets.com/Market-Reports/digital-twin-market-225269522.html) | [V] |
| Gemelos digitales, global | US$ 328,51 mil MM al 2033 (CAGR 31,1 % en 2026-2033) | [Grand View Research, dic-2025](https://www.grandviewresearch.com/press-release/global-digital-twin-market) | [V] |
| Servicios de gemelos urbanos, global | US$ 8,2 mil MM en 2026 → US$ 28,5 mil MM en 2034 (CAGR 16,8 %) | [Stratistics MRC vía GII, 11-6-2026](https://www.giiresearch.com/report/smrc2075039-urban-digital-twin-services-market-forecasts.html) | [V] |
| Gemelos de ciudades, global | US$ 1,5 a 2,2 mil MM en 2026 → US$ 10,1 a 14,8 mil MM en 2036 (CAGR ~21 %) | [Meticulous Research](https://www.meticulousresearch.com/meticulous-next/city-digital-twins-outlook-2026-2036) | [I] |
| Gemelos digitales, Latinoamérica | US$ 2,82 mil MM en 2025 (CAGR 38,1 %) | [MarketDataForecast](https://www.marketdataforecast.com/market-reports/latin-america-digital-twin-market) | [I] |
| Gemelos digitales, Brasil | US$ 492,6 MM en 2025 (CAGR 23,6 %) | [IMARC](https://www.imarcgroup.com/brazil-digital-twin-market) | [I] |
| Software de simulación de tránsito | US$ 2,7 mil MM en 2024 → US$ 6,3 mil MM en 2034 (CAGR 8,9 %); otras firmas dan entre US$ 1,8 y 4 mil MM | [Market.us](https://market.us/report/traffic-simulation-systems-market/) | [I] |
| Gemelos digitales, Chile | No encontramos cifras | — | — |

Las definiciones cambian mucho entre firmas: conviene citar el rango y no una sola cifra.

### 1.8 Precios de comparables

| Producto | Precio | Fuente | Marca |
|---|---|---|---|
| Replica (poblaciones sintéticas) | US$ 55.600 al año, renovación de Fresno COG para 2026-2027 | [Order form de Fresno COG](https://agendas.fresnocog.org/wp-content/uploads/2026/06/Replica-Renewal-Fresno-COG-2026-2027-1.pdf) | [V] |
| Remix, de Via (planificación de transporte público) | US$ 27.500 al año, ciudad de Fresno, aprobado el 10-10-2024 | [Agenda de Fresno](https://agendas.fresno.gov/en/legislation/id-24-1308-18595) | [V] |
| StreetLight Data (analítica de tránsito) | US$ 363.000 al año, repartidos entre 17 jurisdicciones de San Mateo County (de US$ 7.013 a US$ 28.053 cada una) | [MOU de C/CAG, 2023](https://ccag.ca.gov/wp-content/uploads/2024/02/6-A1-3rd-Amended-and-Restated-Streetlight-MOU_2023-8-18-executed.pdf) | [V] |
| Archistar (revisión de permisos con IA) | Hoy a cotización; los precios promocionales, vencidos en agosto de 2026, eran de ~79, 288 y 496 al mes con pago anual (probablemente AUD) | [PricingSaaS, revisado el 30-11-2026](https://pricingsaas.com/companies/archistar) | [V] |
| Autodesk Forma (análisis de sitio) | ~US$ 1.460 al año por usuario | [TrustRadius](https://www.trustradius.com/products/autodesk-forma/pricing) | [I] |

### 1.9 Modelo de negocio propuesto

**Propuesta nuestra, por validar con clientes.** Los precios en UF son una hipótesis de trabajo, no un dato.

| Segmento | Qué compra | Cómo se cobra | Precio propuesto |
|---|---|---|---|
| Inmobiliarias y titulares (Patagónica, desarrolladores de colegios, clínicas y edificios) | Prefactibilidad vial de un terreno: categoría de IMIV, permisos con su norma, barrido de tamaños y accesos, informe en PDF | Por proyecto | 25 UF por terreno evaluado |
| Consultoras IMIV (MHO, ITransporte, Urbano Proyectos y consultores independientes) | Herramienta de trabajo: escenarios, anexo digital y, desde 2027, el borrador del IMIV con agentes | SaaS por equipo | 30 UF al mes |
| Municipios (Dirección de Tránsito y DOM) | Revisar con datos los IMIV que les llegan y mostrarles a los vecinos el efecto de un proyecto | Licencia anual por comuna | Desde 150 UF al año; piloto gratis en comunas con menos recursos |

**SaaS o por estudio:** las dos cosas, según quién paga.

- **El titular** hace pocos proyectos al año, así que le conviene pagar por estudio.
- **La consultora** hace decenas al año, así que le conviene una suscripción.
- **El municipio** compra con presupuesto anual: una licencia.

**Por qué el titular pagaría:** como referencia, en licitaciones públicas un IMIV se pagó entre $2 y $28 MM (sección 1.3), y cada ronda de observaciones alarga una tramitación que ya tiene una mediana de 166 días en un IMIV Mayor (sección 1.2).

---

## 2. Impacto social

### 2.1 Cuánto cuesta la congestión

| Dato | Valor | Fuente | Marca |
|---|---|---|---|
| Santiago, horas perdidas | 125 horas al año en hora punta y 52,4 % de congestión (TomTom Traffic Index 2025) | [TomTom, Chile](https://www.tomtom.com/traffic-index/country/chile) y [Santiago](https://www.tomtom.com/traffic-index/city/santiago/), ed. ene-2026 | [V] |
| Santiago, edición anterior | 100 h y 36 %; TomTom cambió la metodología, así que no se compara con 125 h | [En Cancha, 15-1-2025](https://www.encancha.cl/enlahora/mundo/2025/01/15/chile-figura-en-el-ranking-estas-son-las-ciudades-con-el-peor-trafico-de-america-latina/) | [V] |
| Santiago, velocidad media | 18,5 km/h | TomTom, resumen de buscador | [I] |
| Santiago, velocidad de los buses Red | 16 km/h en 2025, contra 23 km/h en 2012: la más baja en 13 años, según el MTT | [The Clinic, 19-3-2026](https://www.theclinic.cl/2026/03/19/micros-en-santiago-son-cada-vez-mas-lentas-velocidad-promedio-bajo-a-16-km-h-y-ministro-de-grange-apunta-a-aumento-de-autos-y-menos-capacidad-vial-por-ciclovias/) y [Emol, 23-3-2026](https://www.emol.com/noticias/Nacional/2026/03/23/1195082/buses-red-de-grange-flota.html) | [I] |
| Santiago, costo por usuario de auto | Más de US$ 400 al año (2019) | [BID, Calatayud et al. 2021, Monografía 902](https://publications.iadb.org/es/metadata/29940/congestion-urbana-en-america-latina-y-el-caribe-caracteristicas-costos-y-mitigacion) (el PDF no cargó) | [I] |
| Bogotá, congestión | 7.ª ciudad más congestionada del mundo, 69,9 % de congestión (TomTom 2025) | [Portafolio, 30-1-2026](https://www.portafolio.co/economia/regiones/bogota-cada-ano-con-un-trafico-que-sigue-empeorando-nivel-de-congestion-en-la-ciudad-crecio-7-7-en-487350) | [I] |
| Bogotá, horas perdidas | 153 h según Portafolio y 117 h según [La República, 20-2-2026](https://www.larepublica.co/economia/cuatro-ciudades-colombianas-entre-las-20-de-mas-trafico-vehicular-en-el-mundo-en-2025-4331834); no cuadran entre sí | Ídem | [I] |
| Bogotá, costo | US$ 340 al año por usuario de auto y 0,9 % del PIB de la ciudad (2019) | BID, misma monografía | [I] |
| Bogotá, Encuesta de Movilidad 2023 | 12.143.325 viajes diarios: 35 % transporte público, 28 % a pie, 14 % auto, 7 % bicicleta y 7 % moto | [Alcaldía de Bogotá, 5-6-2024](https://bogota.gov.co/mi-ciudad/movilidad/movilidad-en-bogota-asi-se-movilizan-los-capitalinos-segun-encuesta) | [V] |
| INRIX | No encontramos la cifra de Santiago: los datos por ciudad están detrás de un formulario | [INRIX Scorecard](https://inrix.com/scorecard/) | — |

### 2.2 Emisiones

| Dato | Valor | Fuente | Marca |
|---|---|---|---|
| RM, NOx del transporte | El transporte aporta el 60 % del NOx, precursor del MP2,5; el 38,5 % del MP2,5 directo viene de la leña | [SMA, informe de avance del PPDA RM 2018, p. 4](https://transparencia.sma.gob.cl/doc/resoluciones/PPDA/InformeAvance/2018/InformeEstadoAvancePDARM2018.pdf) | [V] |
| RM, inventario de transporte en ruta 2022 | Unas 28.700 t/año de NOx; no da la participación sobre el total regional | [DICTUC para la Seremi de Medio Ambiente RM, dic-2023](https://airerm.mma.gob.cl/wp-content/uploads/2024/03/2023_Inventario-Transporte.pdf) | [V] |
| Bogotá, GEI del transporte | 41 % de los GEI de la ciudad (inventario 2022, 9,91 Mt CO2e) | [Alcaldía de Bogotá, 23-12-2024](https://bogota.gov.co/mi-ciudad/ambiente/inventario-de-gases-de-efecto-revela-reduccion-en-emisiones-de-bogota) | [V] |
| Bogotá, MP2,5 | Las fuentes móviles en vía aportan 28 % y el polvo resuspendido por el tráfico ~40 % (inventario 2023) | [Alcaldía de Bogotá, 28-10-2025](https://bogota.gov.co/mi-ciudad/ambiente/polvo-vias-y-transporte-de-carga-causa-del-aire-contaminado-en-bogota) | [V] |

### 2.3 Mitigaciones que se exigen y nunca se evalúan

- **Los aportes de la Ley 20.958 no se están gastando** (Consejo para la Transparencia, [informe de fiscalización publicado en jun-2025](https://www.consejotransparencia.cl/wp-content/uploads/2025/06/Informe-Aportes-de-Inmobiliarias.pdf)). **[V]**
  - El 36 % de 160 municipios urbanos o mixtos incumple la publicidad de sus permisos de edificación.
  - En una muestra de 24 municipios, 22 recaudaron $834 millones en aportes en 2022 que «no se han materializado en gastos» en movilidad o espacio público.
  - Solo 5 tenían un PIIMEP promulgado, y ninguno publica la rendición de cuentas que exige el art. 181 de la LGUC.
- **El DS 30 no tiene una etapa de seguimiento ex post.** Su Título IV regula ingreso, evaluación, silencio positivo, impugnación, publicidad y modificación. **[I]**: se revisaron los encabezados en Ley Chile, no el texto completo.
- **Crítica técnica** ([Hutt y Simonetti, ESE, 5-7-2022](https://ese.cl/Archivos/Comunicaciones/PDF/2022/2022%2007%20Rol%20y%20tratamiento%20del%20impacto%20vial_GHutt_CSimonetti.pdf)). **[V]**
  - La «visión amplia de ciudad no se ha logrado» y se vuelve a los criterios de los EISTU.
  - Cada funcionario interpreta la metodología según su sector, y cuesta coordinar a los organismos que deben pronunciarse.
- **Casos:**
  - **Mall de Cencosud en Vitacura:** la Seremi de Transportes inició la invalidación de su IMIV. Las microsimulaciones que encargó el municipio proyectan hasta 270 % más tiempo de viaje en punta, incluso con las mitigaciones ([Pauta, 25-8-2025](https://www.pauta.cl/ciudad/2025/08/25/aumentaria-el-transito-y-congestiones-por-que-el-nuevo-mall-de-cencosud-en-vitacura-genera-reparos-de-alcaldes.html)). **[V]**
  - **Mall Vivo Santiago Etapa II (Ñuñoa):** la Corte Suprema anuló la aprobación de su DIA por omitir la participación ciudadana ([Diario Constitucional, 21-10-2020](https://www.diarioconstitucional.cl/2020/10/21/cs-acogio-un-recurso-de-proteccion-y-ordeno-la-apertura-de-un-procedimiento-de-participacion-ciudadana-como-parte-de-la-declaracion-de-impacto-ambiental-del-proyecto-centro-comercial-mall-vivo-santi/)). **[V]**
  - **Mall Plaza Los Dominicos:** en enero de 2016 sus mitigaciones (túneles) seguían sin fecha de inicio ([DF](https://www.df.cl/empresas/retail/nuevo-retraso-en-mall-plaza-los-dominicos-ahora-se-dilatan-las-obras-de)). **[V]**
  - **Costanera Center:** en 2012 se le exigieron 54 mitigaciones, por hasta US$ 35 MM, y una obra vial está detenida desde noviembre de 2021 por hallazgos arqueológicos ([Ex-Ante, ago-2024](https://www.ex-ante.cl/el-retraso-en-las-obras-de-mitigacion-del-costanera-center-por-hallazgos-como-botellas-y-un-boton-plastico/)). **[I]**
  - **Antecedente del régimen EISTU:** los proyectos se fraccionaban en 149 o 249 estacionamientos para no pasar los umbrales de 150 y 250 ([P. Herman, CIPER, 10-7-2013](https://www.ciperchile.cl/?p=46506)). **[V]**, columna de opinión.
- **No encontramos:** informes de Contraloría ni de CIPER sobre la fiscalización de mitigaciones IMIV o EISTU, ni estudios que comparen los viajes predichos con los reales. Ese vacío también es el argumento.

### 2.4 Transparencia para vecinos y municipios

- **Los IMIV son públicos por norma:** los arts. 4.2.8 y 4.3.8 del [DS 30/2017](https://www.bcn.cl/leychile/navegar?idNorma=1131679) obligan a dejarlos con sus resoluciones «a disposición permanente del público». **[V]**
- **No hay un portal para vecinos:** el SEIM se usa con ClaveÚnica y está pensado para el titular ([ChileAtiende](https://www.chileatiende.gob.cl/fichas/100450-ingresar-al-sistema-de-evaluacion-de-impacto-en-la-movilidad-seim)). **[I]**
- **El procedimiento del IMIV no tiene participación ciudadana.** **[V]**, búsqueda en el texto del DS 30.
- **En una DIA, la participación es limitada** (art. 30 bis de la Ley 19.300). Solo procede si el proyecto genera cargas ambientales. La deben pedir 2 organizaciones con personalidad jurídica o 10 personas afectadas, dentro de 30 días (desde la Ley 21.449 de 2022), y dura 20 días ([SEA](https://www.sea.gob.cl/noticias/se-amplia-el-plazo-para-solicitar-participacion-ciudadana-en-las-declaraciones-de-impacto)). **[V]**

### 2.5 Comunas con menos capacidad técnica: Conchalí

Fuente: [BCN, Reportes Comunales 2026](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104), con datos del SINIM y la SUBDERE. **[V]**

| Comuna | Población (Censo 2024) | Pobreza por ingresos (Casen 2024) | Pobreza multidimensional | Peso del Fondo Común Municipal en sus ingresos | Presupuesto disponible por habitante (2025) |
|---|---|---|---|---|---|
| **Conchalí** | 121.587 | 15,8 % | 23,8 % | **25,9 %** | **$454 mil** |
| Santiago | 438.856 | 10,2 % | 17,9 % | 6,3 % | $400 mil (sobre residentes; atiende mucha población flotante) |
| Las Condes | 296.134 | 2,8 % | 4,9 % | 1,2 % | $1.334 mil |
| Vitacura | 86.420 | 0,8 % | 2,1 % | 1,8 % | $1.477 mil |

- **Vitacura dispone de unas 3,3 veces más presupuesto por habitante que Conchalí** (cálculo nuestro con la tabla).
- **No encontramos** cuántos profesionales de tránsito tiene cada municipio, ni un estudio de la SUBDERE o del CPLT sobre capacidades técnicas en tránsito.
- **Lo que significa para Inercia:** la comuna que recibe un mall como El Cortijo es la que menos recursos tiene para revisar su IMIV. Un gemelo que le muestre a la Dirección de Tránsito, y a los vecinos, por qué calles van a pasar los autos empareja esa cancha.

### 2.6 Áreas verdes en Conchalí: lo que muestra el modo público

Cifras que usa el modo público de Inercia, tomadas de `docs/interes-publico.md` del repo.

| Dato | Valor | Fuente | Marca |
|---|---|---|---|
| Población de Conchalí (Censo 2024) | 121.587 personas | [BCN, Reportes Comunales](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104) | [V] |
| Estándar de área verde | 10 m²/hab | CNDU, medido por el INE en el SIEDU ([INE, 16-10-2019](https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2019/10/16/ine-presenta-mapas-que-muestran-comunas-con-mejor-y-peor-acceso-a-%C3%A1reas-verdes-en-el-pa%C3%ADs)) | [V] |
| Estándar de cercanía | Una plaza a 400 m o menos; un parque a 3.000 m o menos | Mismo informe del INE | [V] |
| Área verde por habitante en Conchalí | ≈ 2,2 m²/hab: le faltan unas 95 ha para llegar a 10 | Cálculo del equipo: áreas verdes de OpenStreetMap de 450 m² o más dentro del límite comunal (26,8 ha), divididas por la población 2024 | [E] |
| Edificios residenciales a 400 m o menos de un área verde | 65,9 % de 645 | Cálculo del equipo con OpenStreetMap, en línea recta. El Gran Santiago está en 83 % según el INE (2019) | [E] |
| Valor social del tiempo urbano 2025 | 3.126 CLP por hora-pasajero en vehículo | [Precios Sociales 2025, SNI](https://sni.gob.cl/wp-content/uploads/Precios_Sociales_2025.pdf), tabla 2.1, p. 8 | [V] |

- **La corrida del deck (5-12-2026):** un parque de 1,82 ha cerca de -70,665 / -33,388 no genera autos, así que no requiere IMIV (DS 30/2017, art. 1.2.3 letra p). 215 edificios residenciales pasan a tener un área verde a 400 m o menos. La cercanía sube de 65,9 % a 99,2 %, y el área verde por habitante, de 2,2 a 2,4 m²/hab. **[E]**, resultado del modelo. Ojo: esos 215 edificios son casi todos de una villa que OpenStreetMap tiene muy bien mapeada.
- **Los «9 m²/hab de la OMS» no tienen fuente:** el [BID buscó el documento y no lo encontró](https://blogs.iadb.org/ciudades-sostenibles/es/la-ciudades-latinoamericanas-poseen-suficiente-espacio-verde-publico-que-es-suficiente-existe-un-minimo). No los usamos.

---

## 3. Partners posibles

### 3.1 En Chile

| Partner | Qué tiene que calce | Para qué nos sirve | Fuente |
|---|---|---|---|
| MTT: SEIM y RECIMIV | El SEIM categoriza y tramita los IMIV; los Intermedios y Mayores los firma un consultor inscrito en el RECIMIV | Precategorizar antes de ingresar al SEIM; los consultores RECIMIV son el canal de venta | [ChileAtiende, SEIM](https://www.chileatiende.gob.cl/fichas/100450-ingreso-al-sistema-de-evaluacion-de-impacto-en-la-movilidad-seim) y [RECIMIV](https://chileatiende.gob.cl/fichas/96027-solicitud-de-inscripcion-en-el-registro-de-consultores-de-informes-de-mitigacion-de-impacto-vial-recimiv) |
| SECTRA | Modelo estratégico ESTRAUS para Santiago, Valparaíso y Concepción (la versión documentada está calibrada a 2001, con matrices a 2005) | Validar la demanda de fondo | [MOP, mayo 2023](https://pre-planeamiento.mop.gob.cl/Carpeta/sites/3/2023/05/CAPITULO_6.pdf) |
| UOCT | Vende conteos por intersección (unas 7,36 UF por intersección en conteo continuo); recibe alertas de una plataforma de IA de ISCI, Entel Digital y el MTT | Conteos para calibrar el criterio del 85 % | [ChileAtiende](https://chileatiende.gob.cl/fichas/23628-solicitar-informacion-de-transito) y [CNN Chile, 12-6-2025](https://futuro360.cnnchile.com/santiago-estrena-plataforma-de-ia-que-anticipa-congestiones-y-optimiza-el-transito-en-tiempo-real) |
| DTPM | Publica el GTFS de Red; el feed vigente vale hasta el 31-12-2026 | Ya es nuestra fuente de buses | [DTPM, GTFS vigente](https://www.dtpm.cl/index.php/gtfs-vigente) |
| SEA | Reportes mensuales con la base e-SEIA | Filtro DIA o EIA de los proyectos grandes | [SEA, reporte de octubre de 2026](https://www.sea.gob.cl/sites/default/files/imce/archivos/2026/11/13/Reporte%20de%20proyectos%20octubre%202026.pdf) |
| MINVU: DOM en Línea | Plataforma de permisos de edificación, nacida de una alianza con la CChC, con unas 110 DOM adheridas | El informe de Inercia como antecedente del expediente | [MINVU](https://www.minvu.gob.cl/dom-en-linea/) y [En Cancha, 8-5-2025](https://www.encancha.cl/enlahora/nacional/2025/05/08/gobierno-de-chile-realizara-millonaria-inversion-de-1100-millones-en-plataforma-para-agilizar-este-tipo-de-tramites/) |
| OASI (Ley 21.770) | Oficina de Autorizaciones Sectoriales e Inversión y plataforma SUPER | Interlocutor para conectar un prechequeo de permisos con SUPER | [Minuta OGP, 23-1-2026](https://ogp.economia.cl/wp-content/uploads/2026/01/Minuta-Institucionalidad-LMAS-23.01.2026.pdf) |
| Municipalidad de Conchalí | Actualiza su Plan Regulador (anteproyecto de marzo de 2026) y mantiene postergados los permisos mientras se tramita | Simular el tránsito que generaría la densificación del nuevo plan | [Conchalí, mar-2026](https://conchali.cl/wp-content/uploads/2026/04/OL-PRC-DE-CONCHALI-Mar26-7.pdf) y [Diario Oficial, 7-4-2026](https://www.diariooficial.interior.gob.cl/publicaciones/2026/04/07/44418/01/2791146.pdf) |
| Municipalidad de Santiago | Hub Santiago, laboratorio de prototipos públicos; segunda actualización de su PIIMEP | Piloto en Santiago centro | [The Clinic, 22-11-2025](https://www.theclinic.cl/2025/11/22/de-impulsar-el-desarrollo-economico-a-renovar-el-paseo-bulnes-los-ambiciosos-objetivos-del-recientemente-inaugurado-hub-santiago/amp/) y [Diario Oficial, 8-10-2026](https://www.diariooficial.interior.gob.cl/publicaciones/2026/10/08/44569/01/2881509.pdf) |
| Gobierno de Santiago | Índice de Municipios Inteligentes y Academia Smart City, con 27 municipios | Llegar a varias comunas a la vez | [G5 Noticias, 21-7-2026](https://g5noticias.cl/2026/07/21/gobierno-de-santiago-lanzara-primer-indice-de-municipios-inteligentes-tecnologia-para-optimizar-recursos-reducir-impacto-ambiental-y-elevar-la-calidad-de-vida-urbana/) y [Pauta, 1-10-2026](https://www.pauta.cl/ciudad/2026/10/01/municipios-de-27-comunas-de-la-rm-preparan-proyectos-para-mejorar-su-gestion-con-tecnologia.html) |
| CChC | Revi (IA con CENIA para permisos en las DOM) y la aceleradora Construir Innovando, con ChileGlobal Ventures | Revi revisa el expediente; Inercia agrega la movilidad | [El Mostrador, 29-10-2025](https://www.elmostrador.cl/noticias/pais/2025/10/29/municipios-de-maipu-y-providencia-implementan-piloto-con-ia-para-acelerar-permisos-de-construccion/) y [Pauta, 31-7-2026](https://www.pauta.cl/actualidad/2026/07/31/cchcl-lanza-aceleradora-para-incoprorar-soluciones-tecnologicas-e-impulsar-la-innovacion-en-la-construccion.html) |
| Consultoras IMIV | MHO, ITransporte, Urbano Proyectos, DSS y Urbanit son las que más aparecen en el catálogo (sección 1.1) | Primeros clientes y pilotos | `data/imiv/catalogo.csv` |
| Corfo | Start-Up Chile BIG13 Ignite (CLP 30 M sin ceder participación; cerró el 24-11-2026, la próxima ronda sería en 2027); Bienes Públicos Metropolitana 2026 (IA para patentes municipales, hasta $120 M, cerró el 15-10-2026) como precedente de formato | Financiamiento | [Emol, 4-11-2026](https://www.emol.com/noticias/Economia/2026/11/04/1216042/startup-chile-convocatoria.html) y [Radio Agricultura, 15-9-2026](https://www.radioagricultura.cl/noticias/nacional/corfo-lanza-programa-de-bienes-publicos-para-el-desarrollo-de-soluciones-de-ia-que-agilicen-patentes-municipales_20260915/) |
| UChile | Proyecto Loica (Fondecyt 2026-2030): demanda origen-destino con bip! y telefonía, con DTPM, CENIA, Entel y la USM. Plataforma AURA de la FAU (simula usos de suelo, con el GORE y el MINVU) | Matrices origen-destino para la demanda de fondo | [UChile, 5-10-2026](https://uchile.cl/noticias/245463/proyecto-busca-estimar-la-demanda-de-transporte-publico-en-el-gran-santiago) y [UChile, 26-5-2026](https://uchile.cl/noticias/240589/lanzan-aura-la-innovadora-plataforma-cientifica-que-evalua-y-simula-0) |
| UC | Reporte de Movilidad Urbana del Departamento de Ingeniería de Transporte y Logística, con CEDEUS; ISCI en la plataforma de IA de la UOCT | Validación académica | [UC, 12-9-2022](https://www.uc.cl/noticias/lanzan-nuevo-portal-con-informacion-sobre-movilidad-urbana/) |
| UDD | Instituto Data Science, con trabajos de movilidad con datos de telefonía | Sede del evento y partner de datos | [UDD](https://www.udd.cl/?p=147893) |
| CENIA | Hizo Revi con la CChC y participa en Loica | Partner técnico del agente de normativa | Ver CChC y UChile |

**Antecedente:** el primer gemelo digital de Chile, en Punta Arenas, lo impulsó la CChC ([Construcción Industrializada, 10-7-2022](https://construccionindustrializada.cl/2022/07/10/lanzan-primer-gemelo-digital-de-chile-en-punta-arenas/)). No encontramos un «gemelo digital de Santiago» confirmado.

### 3.2 Afuera

| Partner | Qué tiene que calce | Fuente |
|---|---|---|
| TransMilenio | GTFS estático en su portal de datos abiertos y GTFS Realtime desde noviembre de 2026 | [Alcaldía de Bogotá, nov-2026](https://bogota.gov.co/mi-ciudad/movilidad/2026-11/transmilenio-conecta-la-operacion-del-sistema-con-tecnologia-bogota) y [datos abiertos](https://datosabiertos-transmilenio.hub.arcgis.com) |
| Secretaría Distrital de Movilidad de Bogotá | Su equivalente al IMIV son el Estudio de Tránsito y el EDAU, regulados por la Resolución 132490 de 2023; las tarifas están en la Resolución 1734969 de 2025. Inercia puede cambiar las reglas del DS 30 por las de Bogotá | [Res. 132490 de 2023](https://www.redjurista.com/Compilaciones2018/tablas_GacetasBogota/2023/05/7716/r_smovilidadbog_132490_2023.pdf) y [Res. 1734969 de 2025](https://www.redjurista.com/Compilaciones2018/tablas_GacetasBogota/2025/08/8393/r_smovilidadbog_1734969_2025.pdf) |
| Secretaría Distrital de Planeación de Bogotá | Piloto de gemelo digital en las estaciones 15 y 16 del Metro | [Pulzo, 11-10-2026](https://www.pulzo.com/nacion/bogota/gemelo-digital-en-bogota-innovacion-en-gestion-urbana-y-monitoreo-del-metro-PP5327556A) |
| BID | Cooperación técnica RG-T4704 con Corea (gemelos digitales y big data para planificación urbana en Latinoamérica; monto no confirmado); reporte de tecnología sobre gemelos digitales; BID Lab financia startups con la movilidad como vertical | [RG-T4704](https://www.iadb.org/es/proyecto/RG-T4704) y [reporte, sep-2024](https://publications.iadb.org/es/metadata/35565/reporte-de-tecnologia-gemelos-digitales) |
| CAF | Convocatoria de investigación TUMI Data sobre datos de movilidad (vigencia no confirmada) | [CAF](https://www.caf.com/media/3682528/convocatoria-proyectos-de-investigacion-caf_tumi.pdf) |
| Medellín | Gemelo digital de la Alcaldía sobre Esri ArcGIS, con movilidad y la malla vial del POT | [El Colombiano, 15-4-2025](https://www.elcolombiano.com/tecnologia/gemelo-digital-medellin-como-funciona-replica-virtual-ciudad-anticipacion-emergencias-planeacion-urbana-BA27144041) |
| Montevideo | Gemelo digital de Ciudad Vieja hecho con LiDAR | [Intendencia de Montevideo](https://www.montevideo.gub.uy/sites/default/files/Primer%20a%C3%B1o%20de%20gesti%C3%B3n.pdf) |

No confirmamos gemelos urbanos de movilidad en Ciudad de México, Buenos Aires ni São Paulo.

### 3.3 Referencias y competencia

| Empresa | Qué hace | Dato público | Fuente |
|---|---|---|---|
| PTV Group (Vissim, Visum, Model2Go) | Modelación de tránsito; Model2Go entrega un modelo Visum en alrededor de una semana | Precio no público | [PTV](https://www.ptvgroup.com/en/products/ptv-model2go) |
| Aimsun | Simulación de movilidad | Mundys compró Yunex Traffic, dueña de Aimsun, por € 950 MM (jul-2022) | [Aimsun](https://www.aimsun.com/2022/07/01/) |
| Bentley (OpenCities Planner, iTwin) | Gemelos 3D a escala de ciudad | — | [Bentley](https://bentley.com/software/opencities-planner) |
| Replica | Poblaciones sintéticas para planificación | Levantó unos US$ 52 MM; Arity (Allstate) acordó comprarla | [Dealroom](https://dealroom.co/news/169319-allstates-arity-to-acquire-mobility-data-firm-replica/) |
| StreetLight Data | Analítica de tránsito con big data | Jacobs la compró por unos US$ 190,8 MM (4-2-2022) | [10-Q de Jacobs](https://www.sec.gov/Archives/edgar/data/52988/000005298822000063/jec-20220701.htm) |
| Remix (Via) | Planificación de transporte público | Via la compró en 2021; Via salió a bolsa el 12-9-2025 | [TechCrunch, 12-9-2025](https://techcrunch.com/2025/09/12/via-shrugs-off-tepid-open-to-end-first-day-of-trading-slightly-above-ipo-price) |
| UrbanFootprint | Datos urbanos y climáticos | Serie B de US$ 25 MM (2022); LightBox la compró el 24-6-2025 | [GovTech](https://govtech.com/biz/urbanfootprint-raises-25m-as-need-for-climate-data-grows) |
| Archistar | Revisión de permisos con IA (AI PreCheck) | Austin la adoptó en octubre de 2024 con un contrato de 5 años | [GovTech, oct-2024](https://insider.govtech.com/texas/news/austin-gives-permitting-processes-an-ai-boost) |
| Autodesk Forma | Análisis de sitio en etapa temprana | ~US$ 1.460 al año por usuario [I] | [TrustRadius](https://www.trustradius.com/products/autodesk-forma/pricing) |
| Esri ArcGIS Urban | Escenarios 3D de zonificación con indicadores, entre ellos la generación de viajes | Se cotiza con ventas | [Esri](https://www.esri.com/en-us/arcgis/products/arcgis-urban) |
| Revi (CChC y CENIA) | IA que revisa permisos de edificación en las DOM | Piloto desde octubre de 2025 | Ver sección 3.1 |

**Conclusión:** no encontramos un producto, ni en Chile ni en Bogotá, que junte la categoría del IMIV (o del EDAU), los criterios de mitigación y la lista de permisos para quien desarrolla el proyecto. Los más cercanos cubren otros pedazos: Revi y Archistar la revisión de permisos, y PTV y Aimsun la modelación experta. Tampoco encontramos una startup chilena de gemelo urbano de tránsito.

---

## 4. Sponsors del concurso

**Cómo se verificó:** [hackinfrafuturo.cl](https://hackinfrafuturo.cl/) se arma con JavaScript, así que se leyeron sus bundles como texto, en tres rutas: `/` (sección «Auspician»), `/welcome` (presentación de apertura) y `/deck` (deck para sponsors). `platform.hackinfrafuturo.cl` pide entrar con Discord, así que no se revisó. No encontramos fuentes externas (Luma, LinkedIn, prensa) que listen sponsors.

### 4.1 Confirmados

| Sponsor | Nivel | Qué hace | Cómo Inercia le sirve o se integra |
|---|---|---|---|
| **Holding Patagónica** | Gold, «Simulaciones y transporte»; patrocina el Track 02 | Holding de retail, desarrollo inmobiliario, energía e infraestructura (DKo Home, Parque Industrial El Cortijo) | Es el cliente modelo: El Cortijo se dibuja, se simula y se prueba el acceso desde Vespucio Norte antes de ingresar el IMIV. Sirve igual para evaluar cada DKo nuevo. |
| **CChC** | Gold, «Ciudades y territorio»; patrocina el Track 01 | Gremio de la construcción; impulsa Revi y DOM en Línea | Complementa a Revi: Revi revisa el expediente en la DOM y Inercia agrega la movilidad antes de ingresarlo. Calza con la tarjeta del Track 01 «Tráfico, servicios, áreas verdes y riesgos de un proyecto». |
| **Payku** | Gold, «Pagos e infraestructura»; patrocina el Track 03 | Pasarela de pagos chilena: cobros, suscripciones y transferencias | Cobro por estudio a los titulares y suscripciones de consultoras y municipios con su API. |
| **Croma** | Silver | API de datos públicos para agentes de IA | La usamos para verificar normas en Ley Chile. El recolector de velocidad real de los buses en vivo (`apps/croma/collect.py`) está listo y corre apenas tengamos la key; todavía no hay lecturas reales. Inercia es un caso de uso de su API para agentes. |
| **CENIA** | Silver | Centro Nacional de Inteligencia Artificial | Hizo Revi con la CChC: partner técnico para el agente que lee la normativa y cita el artículo. |
| **Buk** | Silver | Software de RR.HH. y remuneraciones | Integración posible: con los domicilios agregados de los trabajadores, mostrar cuánto demoran en llegar a una oficina o bodega nueva antes de elegir el terreno. |
| **Mistral AI** | Silver; da un beneficio a los primeros 150 equipos | Modelos de IA open-weight | Modelo alternativo para los agentes que leen normativa. |
| **ElevenLabs** | Silver | Voz con IA | Narración del informe para vecinos (accesibilidad). |
| **Firecrawl** | Silver | API que convierte la web en datos | Bajar la normativa y los estudios públicos que no están en Croma. |
| **Markip** | Silver | Registro de marcas ante INAPI | Registrar la marca Inercia (es premio para los tres primeros lugares). |
| **Wispr Flow** | Silver | Dictado por voz para programar | Sin relación directa con el producto. |
| **Skyward AI** | Silver | Compliance y gestión de riesgo | Referencia: la lista de permisos es un problema de compliance. |
| **Smart Plus Robotics** | Silver | Robots autónomos para minería | Sin relación directa. |
| **Wallbit** | Silver | Cuenta en EE.UU. para pagos globales | Sin relación directa. |

**Organizadores, no sponsors:**

- **Velum Labs (YC P26):** aparece con «tokens infinitos», inferencia en GPU sobre modelos open source durante el evento.
- **Universidad del Desarrollo** (sede), **indies.cl** y **Alianza Emprende**.

### 4.2 Lo que sabíamos y no se confirmó

- **Grupo Patagónica:** en el sitio se llama «Holding Patagónica». El Track 02 dice «El Cortijo es opcional» y pregunta «¿El acceso desde Vespucio Norte alivia el nudo o traslada la fila?». No aparecen las palabras «mall» ni «Conchalí».
- **Velum Labs es organizador, no sponsor.** El modelo **Inkling no aparece en el sitio del evento**. Según [Hugging Face](https://huggingface.co/ThinkingMachines/Inkling) y [NVIDIA](https://build.nvidia.com/thinkingmachines/inkling/modelcard), Inkling es de Thinking Machines Lab. Si el equipo usa Inkling con tokens del evento, conviene confirmar con la organización quién lo provee antes de nombrarlo en el pitch.
- **Buk es Silver, no Gold.**

### 4.3 Lo que pide el Track 02 y la rúbrica

- **Track 02, «Digital Twins para la movilidad urbana»:**
  - Modelar un cruce, corredor o acceso.
  - Comparar el escenario actual con una propuesta, con la misma demanda.
  - Medir demora, filas y viajes.
  - Entregar una demo reproducible y una ficha breve.
  - Considerar «costos, permisos e incentivos de la concesión».
- **Rúbrica:** Impacto 35 %, Creatividad 25 %, Funcionalidad y Complejidad técnica 15 %. Primero hay un torneo en las mesas y después una final con pitch.
- **Premios:** USD 12.000 en total. USD 2.000 por track y USD 2.000 más para el gran ganador (hasta USD 4.000).

---

## 5. Lo que no encontramos

Conviene decirlo si el jurado pregunta:

- Honorarios de un IMIV en UF: hay que cotizarlos con dos o tres consultoras.
- Estadísticas oficiales del MTT o del SEIM: la fuente es la reconstrucción de SOCHITRAN.
- Número de consultores inscritos en el RECIMIV y presupuesto de SECTRA.
- Cifras de gemelos digitales para Chile.
- Horas perdidas en Santiago según INRIX, y costo de la congestión de Santiago en % del PIB con fuente verificable.
- Estudios ex post que comparen los viajes que predijo un IMIV con los que de verdad hubo.

---

## 6. Estimaciones propias [E]

Ninguna de estas cifras está verificada: son cálculos nuestros y se presentan así.

- **Tamaño del mercado de elaboración de IMIV en Chile.** Unos 600 a 730 IMIV al año × $2 a $28 MM por informe da entre **$1.200 MM y $20.000 MM al año**.
  - El rango es muy amplio.
  - No incluye las obras de mitigación, que paga el titular y valen bastante más.
  - Los precios de las licitaciones públicas pueden no representar los privados.
- **Ingresos posibles con el modelo propuesto, como orden de magnitud y no como proyección:**

  | Fuente | Supuesto de adopción | Ingreso anual |
  |---|---|---|
  | Titulares | 10 % de unos 635 informes al año pagando 25 UF por proyecto | Unas 1.600 UF |
  | Consultoras | 20 equipos pagando 30 UF al mes | 7.200 UF |
  | Municipios | 10 comunas pagando 150 UF al año | 1.500 UF |
  | **Total** | | **Unas 10.000 UF al año** |

  Todo esto es en Chile y solo con el IMIV. Bogotá (Estudio de Tránsito y EDAU) y las otras plantillas, como el desvío por obras, quedan aparte.
- **Brecha presupuestaria:** Vitacura tiene unas 3,3 veces más presupuesto por habitante que Conchalí ($1.477 mil frente a $454 mil, BCN 2026).
