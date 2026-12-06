# SlopTwin pitch data

Every figure that can support the Hack Infra Futuro 2026 pitch (Track 02, «Digital Twins para la movilidad urbana»), grouped by the question it answers, each with its source. Compiled on 6 December 2026 from [investigacion.md](investigacion.md), the market report in `reports/`, the evaluator reviews in `research_notes/` and new searches.

**Marks:**

- **[V]** read in the cited source.
- **[I]** indirect: press citing another source, a search summary or a paywalled report read only from its landing page.
- **[E]** our own estimate; the formula is given.
- **[OWN]** our own reproducible count over `data/imiv/catalogo.csv`.

Only [V] and [OWN] figures go on slides as facts. [E] figures go on slides only labelled as estimates.

**Currency:** UF = CLP 39,727.96 and US$1 = CLP 911.18 ([MDSF, Precios Sociales 2026](https://sni.gob.cl/wp-content/uploads/Precios-Sociales-2026.pdf)), so 1 UF ≈ US$43.6. At the December 2026 market rate of CLP 1,035 per dollar, US$ figures converted from CLP are about 12 % lower.

Tables with a Date column come from the searches of 6 December 2026; tables without one come from earlier research and their dates are in the source names.

**Suggested slide** refers to the current deck: 1 cover, 2 problem, 3 solution, 4 demo, 5 why now, 6 opportunity, 7 social impact, 8 business model, 9 competition, 10 partners, 11 roadmap, 12 closing, 13 backup.

## Contents

1. [The 15 strongest numbers](#1-the-15-strongest-numbers)
2. [Opening-line candidates](#2-opening-line-candidates)
3. [The problem: how impact studies work today](#3-the-problem-how-impact-studies-work-today)
4. [The sponsor's case: El Cortijo, Vespucio Norte and the concession](#4-the-sponsors-case-el-cortijo-vespucio-norte-and-the-concession)
5. [Santiago mobility headlines](#5-santiago-mobility-headlines)
6. [Public opinion and neighbour conflict](#6-public-opinion-and-neighbour-conflict)
7. [Construction and city change](#7-construction-and-city-change)
8. [High-impact projects beyond El Cortijo](#8-high-impact-projects-beyond-el-cortijo)
9. [Market size and buyers in Chile](#9-market-size-and-buyers-in-chile)
10. [Legislation and timing: why now](#10-legislation-and-timing-why-now)
11. [Impact on residents](#11-impact-on-residents)
12. [Quality of life and government demand (mobility only)](#12-quality-of-life-and-government-demand-mobility-only)
13. [Digital twins that delivered measurable results](#13-digital-twins-that-delivered-measurable-results)
14. [Moat evidence](#14-moat-evidence)
15. [Competition and benchmarks](#15-competition-and-benchmarks)
16. [International markets](#16-international-markets)
17. [Use with care, or not at all](#17-use-with-care-or-not-at-all)
18. [Not found yet](#18-not-found-yet)

---

## 1. The 15 strongest numbers

| # | Figure | Source | Mark | Slide |
|---|---|---|---|---|
| 1 | ~635 IMIV approved a year in Chile (2,538 in 2022-2025) | Own count over the MTT digital library via [Consultores ITM](https://www.consultoresitm.cl/mapa.html) | [OWN] | 6 |
| 2 | IMIV Mayor median of 166 days; 74.7 % over the legal deadline; 75.7 % resubmitted | [SOCHITRAN, 7-5-2026](https://www.sochitran.cl/wp-content/uploads/2026/06/Presentacion_SOCHITRAN_LGS.pdf) | [V] | 2 |
| 3 | Only 49.9 % of 890 SEIM projects met legal deadlines (Jul-Dec 2025) | [SOCHITRAN, 30-6-2026](https://www.sochitran.cl/2026/06/30/el-seim-que-viene/) | [V] | 2 |
| 4 | DS 30 pass/fail tests: network social cost at most +5 %, saturation at most 85 % per arc | [DS 30/2017, Ley Chile](https://www.bcn.cl/leychile/navegar?idNorma=1131679) | [V] | 3, 5 |
| 5 | Cencosud cancelled a US$125 MM mall in Vitacura after its IMIV was invalidated (Nov-Dec 2025) | [Cencosud](https://www.cencosud.com/centro-de-medios/inversionistas/cenco-malls-proyecto-centro-comercial-vitacura) | [V] | 2, 13 |
| 6 | Permitting is 12.2 % of a home's price (488 UF on a 4,000 UF home) | [Colliers via DF, 9-6-2025](https://www.df.cl/empresas/construccion/estudio-detecta-que-la-llamada-permisologia-ha-encarecido-los-precios-de) | [V] | 2, 6 |
| 7 | Permitting delays cost Chile US$2,960 MM in 2025 (0.9 % of GDP) | [ICEP USS via CNN Chile](https://www.cnnchile.com/negocios/permisologia-costo-chile-3-mil-millones-2025-empleos-bloqueados/) | [V] | 5 |
| 8 | 557 consultants signed IMIV in 2022-2025; 26 signed 20 or more | Own count, same catalogue | [OWN] | 8 |
| 9 | Only 49 of 345 communes have a PIIMEP; Las Condes collected CLP 2,435 MM in aportes in 2025 and spent CLP 0 | [BCN, jul-2026](https://obtienearchivo.bcn.cl/obtienearchivo?id=repositorio%2F10221%2F38587%2F1%2FBCN__Aportes_al_espacio_publico__DEFINITIVO.pdf) | [V] | 7 |
| 10 | Santiago congestion cost US$1,046 M in 2019 (1.04 % of city GDP), US$409 per car traveller | [IDB](https://publications.iadb.org/publications/spanish/document/Congestion-urbana-en-America-Latina-y-el-Caribe-Caracter%C3%ADsticas-costos-mitigacion.pdf) | [V] | 7 |
| 11 | 1,507 road deaths in Chile in 2025; official value of a statistical life 60,000 UF | [CONASET](https://www.conaset.cl/programa/observatorio-datos-estadistica/); [MDSF](https://sni.gob.cl/wp-content/uploads/Precios-Sociales-2026.pdf) | [V] | 7 |
| 12 | 843,837 people in Gran Santiago live at or above 65 dBA by day | [MMA](https://ruido.mma.gob.cl/wp-content/uploads/2024/04/Minuta_Mapa_de_Ruido_Gran_Santiago_DRLO_MMA_2024.pdf) | [V] | 7 |
| 13 | Vitacura has 3.3 times Conchalí's municipal budget per resident | [BCN Reportes Comunales](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104) | [V] | 7 |
| 14 | Austin's AI pre-check cut zoning review time ~50 %; the city budgets ~US$1 M a year for it | [KXAN](https://www.kxan.com/news/local/austin/city-of-austin-rolling-out-new-ai-system-speeding-up-zoning-review-process-for-developers/) | [V] | 5 |
| 15 | 2nd Tribunal Ambiental filings +67 % in 2025 (102 cases) | [Cuenta Pública 2025](https://tribunalambiental.cl/wp-content/uploads/2026/03/2026.01.15-Cuenta_Publica_2025_Segundo_Tribunal_Ambiental.pdf) | [V] | 5 |

---

## 2. Opening-line candidates

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| "At 6 pm, driving 10 km in Santiago takes 35 minutes, twice as long as at night." | 34 min 53 s evening rush versus about 17 min at 2 am | 2025 | [TomTom, Santiago](https://www.tomtom.com/traffic-index/city/santiago/) | [V] time, [E] ratio | 2 |
| "Santiago makes 6.1 million car trips a day, 2 million more than in 2012." | 4,149,491 to 6,164,667 (+48.6 %) | 2012-2024 | [La Tercera](https://www.latercera.com/nacional/noticia/es-materia-de-preocupacion-uso-del-automovil-aumenta-en-la-rm-mientras-que-el-del-transporte-publico-disminuye/UIM3DJQKC5G7ZIZJRCKDZRLSEI/) | [V] values, [E] growth | 2 |
| "Every day, Vespucio Norte, the highway beside El Cortijo, records about 845,000 gantry passes, and two malls worth US$65 MM are planned at its junction." | 308.2 M passes in 2025; US$25.2 MM + US$40 MM | 2025-2026 | [MOP VNE](https://concesiones.mop.gob.cl/uploads/sites/4/2026/11/Diptico_VNE_2026_09.pdf); [El Dínamo](https://www.eldinamo.cl/economia/negocios-economia/2026/08/05/asi-sera-el-nuevo-centro-comercial-de-fashions-park-en-conchali-contempla-inversion-de-us40-millones/) | [E] | 2 |
| "When Santiago redesigned Plaza Baquedano, the morning queue did not disappear: it moved to Costanera Norte, 30 % slower." | −30.1 % morning-peak speed on Costanera Norte | Jul 2026 | [UDP CiDS](https://ingenieriayciencias.udp.cl/cms/wp-content/uploads/2026/08/CiDS_PlazaBaquedano_Julio2026.pdf) | [V] | 2 |
| "Three in four Chileans worry about road safety where they live, tied for the highest share among 31 countries." | 74 % | Apr 2026 | [Ipsos](https://www.ipsos.com/sites/default/files/ct/news/documents/2026-04/CP%20-%20Monitor%20de%20movilidad%20Ipsos%202026.pdf) | [V] | 7 |

- The Baquedano line answers the track's own question ("relieves the node or moves the queue?") with a Santiago case, so it fits best as the hook before the El Cortijo demo.
- The "845,000 passes" line counts gantry passes across the whole concession, not vehicles at El Cortijo; say "on Vespucio Norte", not "at El Cortijo", if pressed.
- TomTom's own page now gives 18.5 km/h as the 2025 rush-hour speed, so the team can upgrade that figure in its earlier research from [I] to [V].

---

## 3. The problem: how impact studies work today

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Median IMIV review time by category | 110 days (Básico), 148 (Intermedio), 166 (Mayor) | [SOCHITRAN, 7-5-2026](https://www.sochitran.cl/wp-content/uploads/2026/06/Presentacion_SOCHITRAN_LGS.pdf) | [V] | 2 |
| Mitigation measures per IMIV | 14.2 Básico, 19.3 Intermedio, 26.6 Mayor; 52 % of Mayor require a new traffic signal | Same | [V] | 2 |
| Approval rate by regional transport office | 62 % (Los Ríos) to 97 % (Antofagasta) | Same | [V] | 2 |
| SEIM projects waiting for a positive-silence certificate | Some waited more than 426 days | [SOCHITRAN, 30-6-2026](https://www.sochitran.cl/2026/06/30/el-seim-que-viene/) | [V] | 2 |
| IMIV fee in public tenders | CLP 2.2 MM (housing committee) to CLP 28 MM (hospital) | [todolicitaciones](https://www.todolicitaciones.cl/licitacion/1057499-5-LE23/informe-de-mitigacion-de-impacto-vial-al-sistema-de-movilidad-imiv-proyecto-normalizacion-hospital-barros-luco-trudeau-codigo-bip-30264723-0) | [V] | 6 |
| Cost of a new traffic signal | CLP 50-120 MM per intersection in municipal tenders | [El Día, 17-11-2026](https://www.diarioeldia.cl/noticias/2026/11/17/157140-instalar-un-semaforo-en-la-serena-puede-costar-hasta-120-millones) | [V] | 2 |
| Designing the IMIV mitigation works for 5,676 homes (SERVIU Antofagasta) | CLP 85-100 MM | [MINVU](https://documentos.minvu.cl/server/api/core/bitstreams/f2c114fc-f6e7-4b57-bb6f-1d09ead56d89/content) | [V] | 6 |
| Costanera Center mitigation | 54 measures, up to US$35 MM | [Infraestructura Pública](https://www.infraestructurapublica.cl/?p=30609) | [I] | 2 |
| Housing project cycle | 1,905 days, of which 468 days in permits | [Colliers via Portal360](https://www.portal360inmobiliario.com/noticias/-permisologa-retrasa-proyectos-habitacionales-en-chile-se-suman-ms-de-555-das-al-tiempo-de-ejecucin) | [V] | 2 |
| Cost of each extra day across delayed SEIA projects | US$1.5 MM per day (89 projects, whole portfolio, not one IMIV) | [SOFOFA, jul-2026](https://www.sofofa.cl/wp-content/uploads/2026/08/MIP-Julio-2026-v1.pdf) | [V] | 5 |
| Microsimulation of the Cencosud Vitacura mall | Up to +270 % peak travel time even with mitigation | [Pauta, 25-8-2025](https://www.pauta.cl/ciudad/2025/08/25/aumentaria-el-transito-y-congestiones-por-que-el-nuevo-mall-de-cencosud-en-vitacura-genera-reparos-de-alcaldes.html) | [V] | 2 |
| Clínica Alemana mental-health centre in Lo Barnechea | Rejected in 2026 after municipal departments answered the SEREMITT late | [DF, 2-12-2026](https://www.df.cl/empresas/salud/el-reves-municipal-que-tiene-en-jaque-al-nuevo-centro-de-salud-mental-de) | [V] | 2 |

- The US$1.5 MM per day covers the whole SEIA portfolio; do not attribute it to one IMIV.
- About half the delay sits with reviewers, not developers: a developer tool alone does not fix it.

### How studies are produced today

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Hours for a small microsimulation study (I-35, Forest Lake, MN; 154 nodes) | 540 hours: 40 data collection, 140 base model and calibration, 280 alternatives, 40 documentation, 40 management | Mar 2014 | [FHWA-HRT-13-026, ch. 1](https://www.fhwa.dot.gov/publications/research/operations/13026/002.cfm) | [V] | 2 problem |
| Hours for a medium microsimulation study (I-5 Tacoma; TH 100, MN) | 1,600 and 2,061 hours; base model and calibration alone took 560 and 597 hours | Mar 2014 | [FHWA-HRT-13-026, ch. 1](https://www.fhwa.dot.gov/publications/research/operations/13026/002.cfm) | [V] | 2 problem |
| Hours for a large microsimulation study (I-5 San Diego; 659 nodes) | 10,080 hours, of which 2,000 went to data collection and 2,500 to the base model and calibration | Mar 2014 | [FHWA-HRT-13-026, ch. 1](https://www.fhwa.dot.gov/publications/research/operations/13026/002.cfm) | [V] | 13 backup |
| Share of effort by task | Base model and calibration 27-31 %; data collection 8-16 %, up to 30 % where no archived counts exist | Mar 2014 | [FHWA-HRT-13-026, ch. 1](https://www.fhwa.dot.gov/publications/research/operations/13026/002.cfm) | [V] | 3 solution |
| Share of effort spent on testing alternatives | 25-52 % of total hours across the four FHWA case studies (2,520 of 10,080 to 280 of 540) | Mar 2014 | Computed from [FHWA-HRT-13-026, ch. 1](https://www.fhwa.dot.gov/publications/research/operations/13026/002.cfm) | [E] | 3 solution |
| Calendar time implied by a medium study | 1,600-2,061 hours equal about 13-17 weeks for a three-person team at 40 hours a week, or 40-52 weeks for one modeller | — | Computed from FHWA hours | [E] | 2 problem |
| How consultants budget these studies | 6 of 12 surveyed agencies and consultants use no guide to set budget and schedule; consultants estimate bottom-up by task; data gaps are a main cause of overruns | Mar 2014 | [FHWA-HRT-13-026, ch. 2](https://www.fhwa.dot.gov/publications/research/operations/13026/003.cfm) | [V] | 2 problem |
| Typical network size | About 15 miles of freeway with crossing arterials; some arterial studies include several hundred intersections | Mar 2014 | [FHWA-HRT-13-026, ch. 2](https://www.fhwa.dot.gov/publications/research/operations/13026/003.cfm) | [V] | 13 backup |
| Scope of a São Paulo (CET) study | CET's macroscopic city model plus Vissim microsimulation, covering one morning peak hour with a 30-minute warm-up | 2023 | [World Bank project document P173414](https://documents1.worldbank.org/curated/en/099050223104533948/text/P173414-3cdf220d-4f25-42cf-b414-7789d8f60882.txt) | [I] | 13 backup |

- The FHWA figures are US freeway and arterial studies from 2014. A Chilean IMIV Intermedio is smaller, so present them as an international benchmark for modelling effort, not as Chilean fees.
- No new public price per intersection count turned up beyond the UOCT's 7.36 UF already in the repo.

### Early simulation and the cost of late design changes

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Direct cost of design changes after contract award | 5.1-7.6 % of total project cost, from change orders on projects rated successful; the authors expect the real figure to be considerably larger | 1999 | [Cox et al., Construction Management and Economics 17(4)](https://ideas.repec.org/a/taf/conmgt/v17y1999i4p427-439.html) | [V] | 2 problem |
| Field rework measured by a contractor's quality managers | 0.38 % of contract value before completion and 0.76 % including post-completion fixes (range 0.02-7.34 %); rework was under-reported by 300 % | 22-1-2026 | [ASCE Civil Engineering Source on Love, JCEM](https://www.asce.org/publications-and-news/civil-engineering-source/article/2026/01/22/how-much-does-field-rework-in-construction-actually-cost) | [V] | 13 backup |
| Rework when change orders and quality issues are combined | Up to 12.4 % of contract value (CII, civil and heavy industrial projects); 2.4 % on standard industrial projects | CII, older study | [ENR](https://enr.com/articles/print/2338-contractors-confront-the-growing-costs-of-rework); [ASCE](https://www.asce.org/publications-and-news/civil-engineering-source/article/2026/01/22/how-much-does-field-rework-in-construction-actually-cost) | [I] | 2 problem |
| Share of deviation costs that originate in design | About 80 % from design deviations (changes, errors, omissions) against about 20 % from construction | CII, 1989 | Cited in [University at Albany paper](https://archives.albany.edu/description/catalog/ua435aspace_f8f321ada846340eafc34ffaf8ea92c3) | [I] | 2 problem |
| Rework in the construction phase of design-and-build projects | 10-15 % of the contract price | Cited figure, older work | [University at Albany paper](https://archives.albany.edu/description/catalog/ua435aspace_f8f321ada846340eafc34ffaf8ea92c3) | [I] | 13 backup |
| "Cost of change" curve (MacLeamy 2004; first drawn by Paulson, 1976) | The cost of a design change rises and the ability to influence the outcome falls as a project advances. Nobody has measured the curve for buildings; the shape is a diagram, not data | Blog last amended after 2014 | [Daniel Davis, "MacLeamy"](https://danieldavis.com/macleamy/) | [V] | 3 solution |
| Seattle: value of testing scenarios before acting | Simulation compared 10 %, 30 % and 50 % rerouting shares before the city chose a policy; the chosen policy saved 7 minutes per vehicle | 19-12-2023 | [Google Research blog](https://www.research.google/blog/simulations-illuminate-the-path-to-post-event-traffic-flow/) | [V] | 3 solution |
| Alternatives analysis: streamlined against excessive | In FHWA's worked example (100 hours per analysis box), a streamlined set of alternatives takes about 1,400 hours, an exhaustive one about 3,200 hours and an incomplete one about 200 hours | Mar 2014 | [FHWA-HRT-13-026, ch. 7](https://www.fhwa.dot.gov/publications/research/operations/13026/008.cfm) | [V] | 3 solution |

- Rework estimates vary by method by more than tenfold (0.4 % to 12.4 % of contract value). Use the 5.1-7.6 % design-change figure, which is a peer-reviewed measurement, and present the curve as a widely used diagram.
- We found no case where a traffic study changed a project's access or size with numbers attached (see `### Not found`). The Chilean cases already in the repo (Vitacura mall) remain the best local story.

---

## 4. The sponsor's case: El Cortijo, Vespucio Norte and the concession

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| A second mall at the same node: "Plaza Premium Panamericana" (Fashion's Park owners, Inmobiliaria e Inversiones Panguipulli), Av. Pdte. Eduardo Frei Montalva 5951, Conchalí, "a few blocks from the junction of the Américo Vespucio Norte and Central highways" | About US$40 MM; four-level retail and services building plus three warehouses | Aug 2026 | [El Dínamo, 5-8-2026](https://www.eldinamo.cl/economia/negocios-economia/2026/08/05/asi-sera-el-nuevo-centro-comercial-de-fashions-park-en-conchali-contempla-inversion-de-us40-millones/); [DF, 12-11-2023](https://www.df.cl/empresas/retail/firma-ligada-a-fasion-s-park-lidera-nuevo-proyecto-de-centro-comercial) | [V] | 2 |
| Plaza Premium Panamericana: size | 40,633 m² new construction, 49,297 m² total, on a 55,379 m² lot | Aug 2026 | [El Dínamo, 5-8-2026](https://www.eldinamo.cl/economia/negocios-economia/2026/08/05/asi-sera-el-nuevo-centro-comercial-de-fashions-park-en-conchali-contempla-inversion-de-us40-millones/) | [V] | 2 |
| Plaza Premium Panamericana: building permit | Approved by the Conchalí DOM on 24-9-2025 | Aug 2026 | [El Dínamo](https://www.eldinamo.cl/economia/negocios-economia/2026/08/05/asi-sera-el-nuevo-centro-comercial-de-fashions-park-en-conchali-contempla-inversion-de-us40-millones/); [BioBioChile, 5-8-2026](https://www.biobiochile.cl/noticias/economia/negocios-y-empresas/2026/08/05/revelan-que-los-duenos-de-fashions-park-estudian-construir-un-mall-en-conchali.shtml) | [V] | 5 |
| Retail investment announced around the Vespucio Norte and Autopista Central junction (US$25.2 MM El Cortijo + US$40 MM Plaza Premium Panamericana) | About US$65 MM in two projects | Dec 2026 | Sum of the two figures above and the Patagónica figure in the team's docs | [E] | 2 |
| Plan Seccional "Zona de Remodelación Sector El Cortijo" by the SEREMI MINVU RM: two lots on the Panamericana Norte caletera (Nos. 5600-5800), between Ruta 5, Av. Frei Montalva and Av. Cardenal José María Caro, to add residential (social housing) use | 30,511 m² net (9,858 m² + 20,654 m²); 68 existing homes inside the area | Nov 2023 | [SEREMI MINVU RM, Memoria Explicativa, EAE portal](https://eae.mma.gob.cl/storage/documents/04_Anteproyecto-Memoria_PS_Conchalí-El%20Cortijo.pdf.pdf) | [V] | 5 |
| Vespucio Norte Express: gantry transactions in 2025 | 308,239,393 | Sep 2026 report | [MOP, Díptico VNE septiembre 2026](https://concesiones.mop.gob.cl/uploads/sites/4/2026/11/Diptico_VNE_2026_09.pdf) | [V] | 2 |
| Vespucio Norte: transactions per day in 2025 (308,239,393 / 365) | About 844,500 gantry passes a day | 2025 | Same report | [E] | 2 |
| Vespucio Norte: growth 2024 to 2025 (308.24 M / 296.52 M) | +4.0 %; 2025 is the highest year of 2022-2025 | 2025 | Same report | [E] | 5 |
| Vespucio Norte: September 2026 | 26,525,585 transactions, +4.51 % on September 2025; 87.3 % light and 12.7 % heavy vehicles | Sep 2026 | Same report | [V] | 5 |
| Vespucio Norte: January to September 2026 versus the same months of 2025 (232.17 M / 227.35 M) | +2.1 % | Sep 2026 | Same report | [E] | 5 |
| Vespucio Norte: concession basics | 28.5 km, 17 free-flow gantries, investment UF 21,794,860 (US$857 MM), 30-year concession from 23-4-2003; shareholders Globalvía (34 %), Infraestructura Alpha (33 %), Apoquindo (33 %) | Sep 2026 | Same report | [V] | 10 |
| Vespucio Norte: concession end (23-4-2003 + 30 years) | About April 2033 | n/a | Same report | [E] | 10 |
| Vespucio Norte: toll revenue 2025 | 3,312,577 UF | 2025 | Same report | [V] | 6 |
| Vespucio Norte: crashes 2025 | 680 crashes, 291 with injuries, 7 deaths, 437 victims | 2025 | Same report | [V] | 7 |
| Vespucio Norte: crashes per day in 2025 (680 / 365) | About 1.9 | 2025 | Same report | [E] | 7 |
| Vespucio Norte: roadside assistance | 754 assists in September 2026; 58.9 % were stopped vehicles | Sep 2026 | Same report | [V] | 13 |
| Conchalí: area and density (121,587 inhabitants / 10.7 km²) | About 11,360 inhabitants per km² | Census 2024 | [BCN Reportes Comunales, Conchalí](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104) | [E] | 7 |
| Conchalí: population change and profile | −4.2 % from 2017 to 2024; 15.8 % aged 65 or more; 14.5 % born abroad (7.7 % in 2017) | Census 2024 | [BCN Reportes Comunales](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104) | [V] | 7 |
| Conchalí: municipal revenue from circulation permits | CLP 1,352.9 MM | 2025 | [BCN Reportes Comunales](https://www.bcn.cl/siit/reportescomunales/comunas_v.html?idcom=13104) | [V] | 13 |
| Public transport within 500 m of Metro Los Libertadores (Line 3 terminal, about 350 m from DKo) | 28 Red bus routes plus Metro Line 3 | GTFS as of 16-11-2026 | DTPM GTFS read through Croma Red Movilidad; [DTPM, GTFS vigente](https://www.dtpm.cl/index.php/gtfs-vigente) | [V] | 4 |
| Stop "Barrio Industrial El Cortijo" (PB519, on the Vespucio caletera): scheduled buses per hour at 18:00 on weekdays (sum of 3600 / headway over its 11 routes) | About 56 to 66 buses per hour per direction, roughly one a minute; 11 routes, 12,430 trips a week | GTFS as of 16-11-2026 | Same GTFS | [E] | 4 |
| Route B37 "(M) Los Libertadores - Parque Industrial" | 255 trips a week: a dedicated feeder to the industrial park | GTFS as of 16-11-2026 | Same GTFS | [V] | 4 |

- The press disagrees on Plaza Premium Panamericana's environmental status: El Dínamo says the SEA found no SEIA entry was required, BioBioChile says the project is in the SEIA. DF (2023) gives a different area split (58,356 m² total). Cite the investment and the permit date, not the m².
- Vespucio Norte counts gantry passes on the whole 28.5 km concession. They are transactions, not distinct vehicles, and the monthly report does not publish the gantry next to El Cortijo or Independencia.
- We found no public figure for the Patagónica mall's m², opening date or permit beyond what the team's docs already hold.

### The Vespucio Norte concession

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Vespucio Norte Express toll revenue, 2025 | 3,312,577 UF (about US$144 M) over 17 gantries | [MOP díptico VNE, abril 2026](https://concesiones.mop.gob.cl/uploads/sites/4/2026/06/Diptico_VNE_2026_04.pdf) | [V] | 13 |
| Revenue per billable pass | About CLP 487 (283,356 UF over 23.09 M billable passes in April 2026) | Same | [V] | 13 |
| Concession term | 30 years from 23-4-2003, so it ends around 2033 unless extended | Same | [V] | 13 |
| Roadworks occupying traffic lanes | 818 in January-April 2026 | Same | [V] | 13 |
| Waze for Cities eligibility | Government agencies and private road operators; a startup on its own is not eligible | [Google, Apply for Waze for Cities](https://support.google.com/waze/partners/answer/10453062?hl=en) | [V] | 13 |
| Model limitation | The model rejects motorways and ramps as accesses for drawn projects (`SIN_ACCESO` in `apps/model/servidor.py`), so a direct link to Vespucio Norte needs an explicit added segment | Repo code | [OWN] | 4 |

- The brief asks about «costos, permisos e incentivos de la concesión»: the concessionaire and the MOP's DGC decide on any link to the motorway.
- Waze data reaches SlopTwin only through a partner (a municipality or the concessionaire), under their terms.

### What the current model shows

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| El Cortijo access comparison at equal demand, current model with synthetic base traffic (20,000 m² mall, 500 veh/h) | Julio Parra Santos: +3.1 % social cost, 52 segments over 85 %, 25 % of project cars on local streets. Vespucio Norte: +3.1 %, 70, 6.4 %. Vespucio caletera: +3.2 %, 58, 3.3 % | Hackathon judge's run of `apps/model`, `research_notes/SlopTwin evaluation/hackathon_judge.md` | [E] | 4 |

- Headline: the Vespucio accesses keep traffic out of the villa but load the corridor. Present it as a comparison, not absolute values.

### Proposed node scenario: both malls at once (not built yet)

Today `apps/model/escenarios/el_cortijo.json` models one project: Patagónica's mall, assumed at 20,000 m² on a site next to DKo. The file marks the site as «terreno supuesto». Its four scenarios share the same background demand: no mall, access through Julio Parra Santos into the villa, access from the Vespucio caletera, and the caletera access with mitigations.

The proposal adds Plaza Premium Panamericana, so the comparison covers the node and not one project:

| Scenario | Projects included |
|---|---|
| Base | None |
| A alone | Patagónica's mall, with each access option |
| B alone | Plaza Premium Panamericana (40,633 m² new, Av. Frei Montalva 5951, on the Autopista Central side road, permit approved 24-9-2025) |
| A + B together | Both malls at the same background demand |
| A + B with A's access option | Whether A's access choice still works once B is open |

The MINVU housing rezoning at the same node, up to about 1,500 residents [E: 3.05 ha × 500 hab/ha], can enter later as a third generator.

**Why it matters for the pitch:**

- Each developer files its own IMIV, so nobody publishes the combined effect of both malls on the caletera and the Vespucio junction. That combined effect decides whether the node holds or the queue moves.
- DS 30 art. 3.4.1 requires Patagónica's IMIV to include Plaza Premium in its base situation, because that project already has its permit ([DS 30/2017](https://www.bcn.cl/leychile/navegar?idNorma=1131679)) [V]. The scenario shows the moat line on screen: «Cada IMIV hereda los anteriores».

**What has to change in the model:**

- The model accepts several generators per scenario, but all of them share the scenario's single site in `apps/model/simular.py`. That site is used to find each access street within 500 m (`_generador`) and to split trips by compass direction (`_asignar`). Each generator needs its own optional site, defaulting to the scenario's: about 10-20 lines, plus the new scenarios in the JSON and a rerun of `correr.py`.
- The map does not show precomputed scenarios today: the El Cortijo scenario view was removed from the front end (commit `2f83291`). Showing the comparison needs that view back or a comparison table in the results panel.

**Assumptions to settle before showing numbers:**

| Assumption | Why it matters | How to settle it |
|---|---|---|
| Plaza Premium's exact location and access streets | The press only says "a few blocks" from the junction | Place it from the address and its approved plans |
| Its trip rate | The model uses an assumed 2.5 cars per hour per 100 m² because the official DS 30 rates are not transcribed. At that rate 40,633 m² generates about 1,000 cars per hour at peak [E: 40,633 / 100 × 2.5], which would dominate the result | Take the rate from Plaza Premium's own IMIV if the catalogue has it, or show a range |
| The base traffic is synthetic | Absolute values are not reliable | Present the result as a comparison between scenarios |

**The ramp onto Vespucio Norte is a separate change.** The model has no intervention that adds a new road segment; today it has `generador` and `editar_tramo`, among others. The server also bars drawn projects from attaching to the motorway (`SIN_ACCESO` in `apps/model/servidor.py`). A direct-ramp scenario needs a new "add segment" intervention.

**Suggested build order:** (1) a site per generator plus the A + B scenarios, with a comparison table in the results; (2) the queue estimate; (3) the ramp, if time allows.

---

## 5. Santiago mobility headlines

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Circulation permits in Chile | 6,969,639 (6,827,279 motorised), +3.6 % on 2024 | 2025 (published Dec 2026) | [Pauta citing INE, 1-12-2026](https://www.pauta.cl/actualidad/2026/12/01/permisos-de-circulacion-crecen-un-36-en-2025-y-vehiculos-electrificados-registran-un-alza-del-698.html) | [V] | 5 |
| Circulation permits in the RM | 2,534,879, 36.4 % of the country | 2025 | Same | [V] | 2 |
| RM permit growth (2,534,879 / 2,476,153 in 2024) | +2.4 % | 2024-2025 | Same; [INE, 14-8-2025](https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2025/08/14/permisos-de-circulaci%C3%B3n-crecieron-un-2-9-en-2024) | [E] | 5 |
| Vehicles per 1,000 people, RM (2,534,879 permits / 7,400,741 census residents) | About 343 | 2025 | Pauta above; [INE, Censo 2024](https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2025/03/27/primeros-resultados-del-censo-2024-18.480.432-personas-fueron-censadas-en-chile-manteni%C3%A9ndose-la-tendencia-de-envejecimiento-de-la-poblaci%C3%B3n) | [E] | 2 |
| Motorised vehicles per 1,000 people, Chile (6,827,279 / 18,480,432) | About 369 | 2025 | Same | [E] | 13 |
| Electrified vehicles (electric and hybrid) | 57,478, +69.8 % on 2024, still 0.8 % of motorised vehicles | 2025 | [Pauta citing INE](https://www.pauta.cl/actualidad/2026/12/01/permisos-de-circulacion-crecen-un-36-en-2025-y-vehiculos-electrificados-registran-un-alza-del-698.html) | [V] | 13 |
| Daily trips in Gran Santiago (Encuesta de Movilidad de Santiago 2024, CEDEUS) | 19,443,886 a day | Apr-May 2024 | [La Tercera, 22-8-2024](https://www.latercera.com/nacional/noticia/es-materia-de-preocupacion-uso-del-automovil-aumenta-en-la-rm-mientras-que-el-del-transporte-publico-disminuye/UIM3DJQKC5G7ZIZJRCKDZRLSEI/) | [V] | 2 |
| Car share of trips | 27.9 % (EOD 2012) to 31.7 % (2024); bus 13.8 % to 9.1 %; bikes and scooters 7.8 % in 2024 | 2012-2024 | Same | [V] | 2 |
| Car trips per day (6,164,667 / 4,149,491) | +48.6 % in 12 years | 2012-2024 | Same | [E] | 2 |
| Daily trips by mode, 2012 to 2024 | Metro about 740 k to 1.4 M; bikes and scooters 670 k to 1.5 M; bus 2.0 M to 1.7 M | 2012-2024 | [Emol, 22-8-2024](https://www.emol.com/noticias/Nacional/2024/08/22/1140510/uso-medios-de-transporte-santiago.html) | [V] | 13 |
| Mode to work, Gran Santiago (Census 2024, Territorio Sig analysis) | 54 % public transport, 29 % car, 8 % walking, 3 % bike; car above 50 % only in Vitacura, Lo Barnechea, Las Condes, La Reina and Huechuraba | Census 2024 | [The Clinic, 22-12-2025](https://www.theclinic.cl/2025/12/22/la-fuerte-brecha-que-revela-el-censo-2024-solo-en-cinco-comunas-del-gran-santiago-predomina-ir-a-trabajar-en-auto-mientras-la-mayoria-usa-el-transporte-publico/) | [V] | 7 |
| Workers who commute to another commune | 3,323,771 in Chile (+77.2 % since 2002); 63.2 % of workers in Gran Santiago; Quilicura, Huechuraba and Pudahuel emerge as new job hubs | Census 2024 (published Nov 2026) | [Radio Agricultura citing INE, 16-11-2026](https://www.radioagricultura.cl/noticias/nacional/censo-2024-mas-de-33-millones-de-personas-trabajan-en-una-comuna-distinta-a-donde-viven_20261116/) | [V] | 2 |
| Red bus validations | 686,139,302, +37.9 % since 2022 | 2025 | [Radio Agricultura citing DTPM, 8-1-2026](https://www.radioagricultura.cl/noticias/nacional/usuarios-de-buses-red-aumentan-las-transacciones-en-38-desde-2022_20260108/) | [V] | 13 |
| Record day of public transport validations since October 2019 (buses, Metro and Nos train) | 5,043,677 on 2-4-2025 | Apr 2025 | [Red Movilidad, 8-4-2025](https://www.red.cl/en/red-communicates/viajes-en-buses-red-alcanzan-record-desde-la-pandemia/) | [V] | 13 |
| Bus fare evasion | 37.4 % in H1 2026, against 34.9 % in H2 2025 | Sep 2026 | [Pauta, 24-9-2026](https://www.pauta.cl/actualidad/2026/09/24/evasion-en-buses-sube-a-374-que-explica-el-quiebre-de-cinco-semestres-consecutivos-a-la-baja.html) | [V] | 13 |
| Metro trips in 2025 (sum of the twelve INE monthly figures, 48.0 + 39.3 + ... + 55.2 M) | About 661 M | 2025 | [INE monthly releases, e.g. December 2025](https://www.ine.gob.cl/sala-de-prensa/prensa/general/noticia/2026/02/02/personas-transportadas-por-metro-de-santiago-alcanzaron-un-total-de-55-2-millones-en-diciembre-de-2025) | [E] | 13 |
| Metro and urban highways in October 2026 | Metro 59.8 M passengers (−3.8 % year on year); RM urban highways 138.9 M passes (−3.7 %) | Oct 2026 | [Pauta citing INE, 1-12-2026](https://www.pauta.cl/actualidad/2026/12/01/metro-de-santiago-transporto-a-598-millones-de-pasajeros-en-octubre-cifra-cayo-un-38-anual.html) | [V] | 13 |
| TomTom 2025: 10 km in the evening rush hour | 34 min 53 s (110.6 % congestion, 17.2 km/h); morning rush 30 min 9 s | 2025 | [TomTom Traffic Index, Santiago](https://www.tomtom.com/traffic-index/city/santiago/) | [V] | 2 |
| TomTom 2025: average 10 km trip | 23 min 54 s, 39 s more than in 2024; highway speed 65.3 km/h | 2025 | Same | [V] | 2 |
| TomTom 2025: worst day | Thursday 8 May 2025: 86 % average congestion, 167 % at 6 pm, 3.3 km driven in 15 minutes | 2025 | Same | [V] | 2 |
| Evening rush versus night for the same 10 km (34 min 53 s / about 17 min at 2 am, TomTom hourly table) | About 2 times as long | 2025 | Same | [E] | 2 |
| Response to the March 2026 fuel price rise (Waze, City Lab Biobío) | Santiago congestion fell only 0.4 %, against a 5 % national average; the study calls metropolitan travel patterns "more rigid" | May 2026 | [Emol, 13-5-2026](https://www.emol.com/noticias/Nacional/2026/05/13/1199816/estudio-impacto-movilidad-alza-combustibles.html) | [V] | 5 |

- No new official Encuesta Origen Destino (SECTRA) after 2012 turned up. The 2024 CEDEUS survey has 2,217 respondents and excludes people under 18, so its shares are less precise than a full EOD.
- Permits count vehicles where they pay the permit, not where owners live: Peñalolén leads the RM with 181,580 permits. The per-1,000 rates are approximate.
- The Metro 2025 total sums INE release titles; Metro's own annual report was not opened.

---

## 6. Public opinion and neighbour conflict

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Chileans who worry about road safety in their area (Ipsos Mobility Monitor, 31 countries) | 74 %, tied first with Colombia; global average 55 % | Apr 2026 | [Ipsos Chile, Monitor de Movilidad 2026](https://www.ipsos.com/sites/default/files/ct/news/documents/2026-04/CP%20-%20Monitor%20de%20movilidad%20Ipsos%202026.pdf) | [V] | 7 |
| Support for congestion charges | 52 % in Chile, 6 points above the 31-country average (46 %) | Apr 2026 | Same | [V] | 5 |
| Support for pedestrian priority over cars in commercial areas | 75 % | Apr 2026 | Same | [V] | 7 |
| Support for exclusive bike lanes; support for stricter traffic laws | 77 % (global 67 %); 78 % (global 66 %) | Apr 2026 | Same | [V] | 13 |
| Chileans who say it is "impossible" to live without a car | 24 %, against a 43 % global average; the car is still the preferred mode | Apr 2026 | Same | [V] | 13 |
| Plaza Baquedano redesign, 1 km radius, weekdays 2024 versus 2026 (UDP data science centre, Azure Maps speeds) | All-day speed +6.4 %, but −8.2 % in the morning peak and −4.3 % in the evening peak | Jul 2026 | [UDP CiDS, M. Marechal, Jul-2026](https://ingenieriayciencias.udp.cl/cms/wp-content/uploads/2026/08/CiDS_PlazaBaquedano_Julio2026.pdf) | [V] | 4 |
| Plaza Baquedano: where the queue went | Costanera Norte −30.1 % speed in the morning peak; Condell −18.3 % in the evening peak; the plaza itself −67 % in the morning peak | Jul 2026 | Same | [V] | 4 |

- Ipsos surveyed about 500 people in Chile, online and mostly urban; treat it as indicative.
- The UDP study cannot isolate the works from other 2024-2026 changes, such as return-to-office rates. It still answers the track's question with real data: a node redesign relieved the node off-peak and moved the peak queue to nearby roads.
- We found no Cadem, CEP or Santiago Cómo Vamos result ranking congestion, and no new neighbour campaign with numbers. The Encuesta Bicentenario UC 2026 has no traffic question.

---

## 7. Construction and city change

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Metro Line 7: size | 26 km, 19 stations, 8 communes (Renca to Vitacura); 37 minutes end to end; 1.6 M people benefited | Feb 2026 | [CNN Chile, 3-2-2026](https://www.cnnchile.com/pais/linea-7-de-metro-alcanza-40-de-avance-y-se-estima-que-abrira-a-fines-de-2028/) | [V] | 5 |
| Metro Line 7: progress | 40 % overall; 16 of 26 km of tunnel dug by end January 2026; opening estimated for late 2028 | Feb 2026 | Same | [V] | 5 |
| Line 7, Puente Cal y Canto station | 60 % progress; a continuous 1.7 km tunnel of Section 2 connected; heavy works due by Q1 2027; the minister says it saves "up to one hour" per trip | Mar 2026 | [BioBioChile, 18-3-2026](https://www.biobiochile.cl/noticias/nacional/region-metropolitana/2026/03/18/estacion-cal-y-canto-de-linea-7-de-metro-tiene-un-60-de-avance-y-se-conecto-un-tunel-continuo.shtml) | [V] | 5 |
| Line 7 trains | Testing started in Brazil; first units arrive in Chile in Q1 2027 | Sep 2026 | [The Clinic, 9-9-2026](https://www.theclinic.cl/2026/09/09/inician-pruebas-de-los-primeros-trenes-de-la-futura-linea-7-del-metro-primeras-unidades-llegaran-a-chile-en-2027/) | [I] | 13 |
| Plaza Baquedano works (Nueva Alameda) | October 2024 to March 2026; roundabout removed, east-west lanes cut from 2 to 1 between Seminario and Irene Morales, bike lane added | Jul 2026 | [UDP CiDS](https://ingenieriayciencias.udp.cl/cms/wp-content/uploads/2026/08/CiDS_PlazaBaquedano_Julio2026.pdf) | [V] | 5 |
| Lane closures on Vespucio Norte: share of roadside assists for "works occupying the carriageway" | 22.6 % of 754 assists | Sep 2026 | [MOP, Díptico VNE septiembre 2026](https://concesiones.mop.gob.cl/uploads/sites/4/2026/11/Diptico_VNE_2026_09.pdf) | [V] | 13 |

- None of the Line 7 sources lists traffic detours or affected streets. Ask Metro or the UOCT before citing any.
- The Line 7 train item comes from a search summary; The Clinic blocked the fetch.

---

## 8. High-impact projects beyond El Cortijo

Scored 1-5 on real-world impact, model fit, Track 02 fit, commercial value and data availability by the high-impact projects review (`research_notes/SlopTwin evaluation/high_impact_projects.md`). Scores are reviewer estimates [E].

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Plaza Baquedano after the remodel (Azure Maps speeds, 2024 vs 2026) | Area within 1 km 6.4 % faster over the day but 8.2 % slower at AM peak; node speed −67 % at AM peak; Costanera Norte −30 %, Bilbao −39.4 %, Condell −18 % | [UDP CiDS, Jul-2026](https://ingenieriayciencias.udp.cl/cms/wp-content/uploads/2026/08/CiDS_PlazaBaquedano_Julio2026.pdf) | [V] | 2, 5 |
| Metro Line 8 | 19 km, 14 stations, about US$1.8-1.9 bn; environmental approval 6-5-2026, works from 2027 on Los Leones, Macul and La Florida, opening 2032-2033; about 1.9 M inhabitants served | [BioBioChile, 6-5-2026](https://www.biobiochile.cl/noticias/nacional/region-metropolitana/2026/05/06/aprueban-estudio-de-impacto-ambiental-de-linea-8-de-metro-en-2033-conectara-providencia-y-puente-alto.shtml); [DF](https://www.df.cl/empresas/medio-ambiente/autoridad-ambiental-aprueba-linea-8-del-metro-que-involucra-us-1-900) | [V]/[I] | 11, 13 |
| Américo Vespucio Oriente II | 5.2 km, two tunnels; works began 2-1-2024; opening moved to late 2029; surface bus lanes on Ossa planned | [MOP DGC, Informe Ejecutivo AVO II, jun-2026](https://concesiones.mop.gob.cl/uploads/sites/4/2026/08/Informe-Ejecutivo_AVOII-junio2026.pdf); [The Clinic, 4-9-2026](https://www.theclinic.cl/2026/09/04/se-vuelve-a-retrasar-avo-ii-puesta-en-marcha-se-extiende-a-fines-de-2029-tras-encargo-del-mop-por-mejores-obras-para-evitar-filtraciones-de-agua/) | [V]/[I] | 13 |
| Ranking of cases (score out of 25) | El Cortijo node 20; Plaza Baquedano lane restoration 19; AVO II surface works 19; Bogotá Metro Line 1 traffic plans 18; Metro L8 detours 17 | High-impact projects review | [E] | 11, 13 |

- Show Plaza Baquedano as observed evidence, not as a live simulation: the model does not yet reroute background traffic.
- Baquedano is politically charged (an outgoing government's flagship; funding later cut), so present the data, not a verdict.

---

## 9. Market size and buyers in Chile

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Project owners filing IMIV, 2022-2025 | 1,542; 391 filed two or more, 68 filed five or more; ~1,150 filed once | Own count | [OWN] | 8 |
| Mix of IMIV by project type, 2022-2025 | 47.2 % housing, 10.0 % commerce, 7.2 % education, 4.1 % logistics or industry, 1.8 % health | Own count | [OWN] | 6 |
| Top five IMIV consultancies' share | ~29 % of reports (MHO 350, ITransporte 214, Urbano Proyectos 209, DSS 115, Urbanit 113) | Own count | [OWN] | 8 |
| Developers tracked by TOCTOC; concentration | 290 developers; the 30 largest launch 80 % of new projects | [DF, 31-3-2025](https://www.df.cl/empresas/construccion/crisis-inmobiliaria-acelera-la-concentracion-del-mercado-grandes-empresas) | [V] | 6 |
| Housing units authorised in 2025 | 69,058 units, 8.8 M m², lowest since 1992 | [BioBioChile citing CChC/INE, 12-2-2026](https://www.biobiochile.cl/noticias/economia/actualidad-economica/2026/02/12/alarmante-gremio-de-la-construccion-advierte-que-permisos-de-edificacion-tocaron-minimos-historicos.shtml) | [V] | 5 |
| Construction outlook | Investment +5.8 % and new-housing sales +20.3 % (56,111 units) in 2027 | [Pauta, 16-11-2026](https://www.pauta.cl/actualidad/2026/11/16/cchc-proyecta-repunte-de-la-construccion-en-2027-impulsado-por-inversion-productiva-y-recuperacion-de-la-vivienda.html) | [V] | 5 |
| Commerce investment pipeline | 55 projects, US$2,164 MM; distribution centres +370.7 % YoY | [CNC, dic-2025](https://cnc.cl/wp-content/uploads/2020/09/Catastro-de-Inversiones-Comercio-Diciembre-2025.pdf) | [V] | 6 |
| Mall pipeline | US$1,700 MM | [Emol, 6-7-2026](https://www.emol.com/noticias/Economia/2026/07/06/1204776/centros-comerciales-chile.html) | [V] | 6 |
| Real estate in the CBC 2026-2030 catastro | US$7,107 MM in 241 projects | [Emol, 19-10-2026](https://www.emol.com/noticias/Economia/2026/10/19/1214578/inversion-inmobiliaria-proyectos.html) | [V] | 6 |
| Concession plan 2026-2030 | 41 projects; 11 tenders worth US$3,357 MM in 2026 | [Consejo de Concesiones, 30-6-2026](https://concesiones.mop.gob.cl/uploads/sites/4/2026/07/Acta-Sesion-del-Consejo-de-Concesiones-30.06.26.pdf) | [V] | 6 |
| Municipalities with budget and staff | 84 of 345 (SUBDERE groups 1-2) | [SUBDERE Res. 19/2024](https://www.sinim.gov.cl/desarrollo_local/figem/archivos/RES19-24SUBDERE.pdf) | [V] | 8 |
| Communes updating their Plan Regulador | 183 of 346 (200 processes); contracts CLP 75-508 MM | [Portal360 citing DF, 15-8-2025](https://www.portal360inmobiliario.com/noticias/chile-reescribe-sus-ciudades-ms-de-la-mitad-de-las-comunas-cambiarn-sus-reglas-del-juego-urbano) | [I] | 6 |
| Microsimulation licence bought by Providencia | US$8,150 (~187 UF) | [todolicitaciones](https://www.todolicitaciones.cl/licitacion/1056854-7-LE21/adquisicion-de-licencia-de-software-de-microsimulacion-vial) | [V] | 8 |
| Chile study-spend market (TAM) | US$22-77 M a year | Market report, `reports/` | [E] | 6 |
| Chile software market at proposed prices (SAM) | US$1.7-8.5 M a year; the investor's stricter recount gives US$2-3.5 M | Market report; `startup_investor.md` | [E] | 6 |
| Three-year target (SOM) | ~10,300 UF (US$0.45 M) a year base case | Market report | [E] | 6 |

- Use the stricter US$2-3.5 M on stage: it survives questioning better.
- Prices (25 UF per plot, 30 UF a month per team, 150 UF a year per commune) are hypotheses to validate.

---

## 10. Legislation and timing: why now

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| IMIV in force | Since 18-11-2021 (Ley 20.958, postponed by Ley 21.284) | [MINVU](https://www.minvu.gob.cl/ley-de-aportes-al-espacio-publico/) | [V] | 5 |
| DS 30 amendment | About 78 changes, consulted 15-6 to 1-7-2026; shorter first reviews; not yet published | [Subtrans](https://www.subtrans.gob.cl/participacion-ciudadana/modificacion2026-ds30de2017/) | [V] | 5 |
| SEIA real-estate thresholds in saturated zones | 300 dwellings, 7 ha, 5,000 people or 1,000 parking spaces | [DS 40/2012](https://www.bcn.cl/leychile/navegar?idNorma=1053563) | [V] | 13 |
| Travel time as an environmental effect | DS 40 art. 7 b; Corte Suprema upheld an unfavourable rating on travel times (Toro Mazotte, Rol 7610-2019) | [DS 40](https://www.bcn.cl/leychile/navegar?idNorma=1053563) | [V] | 13 |
| Ley 21.770 (sectoral authorisations) | Creates OASI and the SUPER platform; executive committed at least 30 % less time | [BCN](https://www.bcn.cl/leychile/navegar?idNorma=1216930) | [V] | 5 |
| Ley 21.180 (digital state) | Every municipality must run electronic files by 31-12-2027 | [BCN](https://www.bcn.cl/leychile/navegar?idNorma=1138479) | [V] | 5 |
| Ley 21.807 (planning instruments) | Indicator monitoring report every two years; first reports ~February 2027 | [MINVU DDU, 10-9-2026](https://www.minvu.gob.cl/wp-content/uploads/2026/09/Exposicion-DDU_Municipios-ley-21.807_10.09.2026.pdf) | [V] | 5 |
| DS 14/2026 MMA (noise) | Covers construction sites; applies to new SEIA projects from ~August 2027 | [BCN](https://www.bcn.cl/leychile/navegar?idNorma=1221783) | [V] | 13 |
| Contraloría 2026 rulings | IMIV extends to provisional buildings; rejected letting SERVIU replace the IMIV | [OF207758N26](https://www.contraloria.cl/pdfbuscador/dictamenes/OF207758N26/html); [OF186904N26](https://www.contraloria.cl/pdfbuscador/dictamenes/OF186904N26/html) | [V] | 5 |
| Revi (CChC and CENIA) | AI permit review pilot in Maipú and Providencia since 29-10-2025; Google agreement 26-6-2026 | [El Mostrador](https://www.elmostrador.cl/noticias/pais/2025/10/29/municipios-de-maipu-y-providencia-implementan-piloto-con-ia-para-acelerar-permisos-de-construccion/); [Pauta](https://www.pauta.cl/actualidad/2026/06/26/acuerdo-entre-google-y-la-cchc-busca-agilizar-permisos-de-construccion-con-inteligencia-artificial.html) | [V] | 5 |
| IMIV records are public by law | DS 30 arts. 4.2.8 and 4.3.8 | [DS 30](https://www.bcn.cl/leychile/navegar?idNorma=1131679) | [V] | 5 |

### AI in permitting: new evidence

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Extract (England), AI that turns planning documents into data | A task that takes officers up to 2 hours takes about 2 minutes. Free for every council in England; 34 planning authorities tested it, 50 were active at launch, and they processed more than 1,000 documents in the first weeks; about two-thirds of outputs needed only minor edits | 17-6-2026 | [MHCLG Digital blog](https://mhclgdigital.blog.gov.uk/2026/06/17/extract-is-here-ai-powered-planning-data-for-every-council-in-england/) | [V] | 5 why now |
| AI support for householder planning decisions (Barnet, Camden, Dorset) | Goal of halving processing time from 8 weeks to 4; alpha since May 2026; 9 more councils for 12 months if results hold; possible rollout in 2027 | 19-6-2026 | [MHCLG Digital blog](https://mhclgdigital.blog.gov.uk/2026/06/19/using-ai-to-support-planning-decisions-what-it-means-for-planners-and-residents/) | [V] | 5 why now |
| Planning officer workload | Householder and similar applications make up about 70 % of an officer's workload | 19-6-2026 | [MHCLG Digital blog](https://mhclgdigital.blog.gov.uk/2026/06/19/using-ai-to-support-planning-decisions-what-it-means-for-planners-and-residents/) | [V] | 2 problem |
| RIBA survey of architecture practices, cited by MHCLG | 80 % faced significant delays from planning backlogs; more than 10 % abandoned projects | Late 2025 | Cited in [MHCLG Digital blog](https://mhclgdigital.blog.gov.uk/2026/06/19/using-ai-to-support-planning-decisions-what-it-means-for-planners-and-residents/) | [I] | 2 problem |
| Planning applications per year in England | More than 500,000 applications a year; England consults on its first mandatory application data standard | 18-11-2026 | [MHCLG Digital blog](https://mhclgdigital.blog.gov.uk/2026/11/18/data-driven-development-management-consulting-on-englands-first-mandatory-application-data-standard/) | [V] | 6 opportunity |
| AI analysis of local plan consultation responses | Pilot extended to five more planning authorities | 30-7-2026 | [MHCLG Digital blog](https://mhclgdigital.blog.gov.uk/2026/07/30/using-ai-to-support-faster-local-plan-consultation-analysis/) | [V] | 7 social impact |
| Open Digital Planning (PlanX, BOPS) community | 43 local planning authorities joined by 2024 | 2024 | [Open Digital Planning](https://opendigitalplanning.org/) | [V] | 9 competition |
| US plan-review automation | MyGovernmentOnline adds Blitz AI's automated plan pre-check to its government cloud; no time savings published | 20-10-2026 | [GovTech](https://www.govtech.com/biz/ai-partnership-aims-to-automate-parts-of-permitting-reviews) | [V] | 9 competition |

- The England figures are government targets and early usage; none reports a measured cut in decision times yet. Quote "2 hours to 2 minutes" as a per-document task time, not a permit time.
- England's 500,000 applications a year counts received applications; the repo's 300,600 counts decisions in 2025. Do not mix them on one slide.
- We found no new 2025-2026 figures for Spain or Brazil (see `### Not found`).

---

## 11. Impact on residents

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Hours lost in Santiago at peak | 125 hours a year; 52.4 % congestion (TomTom 2025) | [TomTom](https://www.tomtom.com/traffic-index/city/santiago/) | [V] | 7 |
| Red bus speed | 16 km/h in 2025 against 23 km/h in 2012 | [The Clinic, 19-3-2026](https://www.theclinic.cl/2026/03/19/micros-en-santiago-son-cada-vez-mas-lentas-velocidad-promedio-bajo-a-16-km-h-y-ministro-de-grange-apunta-a-aumento-de-autos-y-menos-capacidad-vial-por-ciclovias/) | [I] | 7 |
| Road crashes 2025 | Chile: 1,507 deaths, 41,705 injured, 400 pedestrians killed. RM: 350 deaths | [CONASET](https://www.conaset.cl/programa/observatorio-datos-estadistica/) | [V] (RM [I]) | 7 |
| Night noise in Gran Santiago | 1.03 M people (15 %) above 55 dBA; Conchalí 13 % by day, 18 % at night | [MMA](https://ruido.mma.gob.cl/wp-content/uploads/2024/04/Minuta_Mapa_de_Ruido_Gran_Santiago_DRLO_MMA_2024.pdf) | [V] | 7 |
| Transport share of NOx in the RM | 60 % | [SMA, PPDA 2018](https://transparencia.sma.gob.cl/doc/resoluciones/PPDA/InformeAvance/2018/InformeEstadoAvancePDARM2018.pdf) | [V] | 7 |
| New PM2.5 standard | 1,466 fewer deaths a year, US$1,039 M a year in benefits | MMA, AGIES 2025 (impact notes) | [V] | 7 |
| Official value of travel time | CLP 3,338 per person-hour (urban); 6,676 for walking and waiting | [MDSF 2026](https://sni.gob.cl/wp-content/uploads/Precios-Sociales-2026.pdf) | [V] | 7 |
| Social carbon price | CLP 71,801 per tonne (US$78.8) | Same | [V] | 7 |
| Value of saving 1-1.5 months on a 300-unit project | 800-2,775 UF (US$35-121k) | Impact notes, formula: months × capital tied up × rate ÷ 12 | [E] | 6 |
| Better access design at one mall | ~US$2.85 M present value over 20 years | Impact notes, MDSF time value | [E] | 7 |

---

## 12. Quality of life and government demand (mobility only)

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| SIEDU mobility standards | Transit stop within 400 m; 90 % of residents within 500 m of a bus stop or 800 m of Metro; morning-peak commute 60 min or less | SIEDU (INE matrix), `research_notes/SlopTwin quality of life KPIs/` | [V] | 7 |
| SIEDU distances measured | Only once, for 2018 | Same | [V] | 7 |
| Green area per inhabitant, 2024 (SIET-Chile) | Vitacura 19.1 m², La Pintana 3.8, Independencia 1.4 | Same | [V] | 7 |
| Santiago regional green and blue plan (1-12-2026) | More than CLP 80,000 MM; 3.5 M people more than 1 km from a 2 ha park; names no modelling tool | Same | [V] | 10 |

- Use the mobility half (accessibility and traffic effects) for Track 02; leave parks and heat out of the pitch.

### Transparency and community trust

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| UK low-traffic neighbourhood review: engagement and survival | Schemes with good engagement were more likely to last and meet their objectives; the guidance asks councils to assess journey times on boundary roads and traffic displacement, and to use professional polling for contested schemes | 17-3-2024 (withdrawn 17-7-2026 for a new Manual for Streets) | [DfT, Implementing low traffic neighbourhoods](https://www.gov.uk/government/publications/implementing-low-traffic-neighbourhoods/implementing-low-traffic-neighbourhoods) | [V] | 7 social impact |
| UK low-traffic neighbourhood review: resident opinion | 45 % support and 21 % opposition on average in four trial areas (London, Birmingham, Wigan, York); 58 % did not know they lived in one | Mar 2024 | Wikipedia citing [The Guardian, 8-3-2024](https://www.theguardian.com/uk-news/2024/mar/08/low-traffic-neighbourhoods-generally-popular-report-ordered-by-sunak-finds) | [I] | 7 social impact |
| Court ruling on poor consultation | The High Court declared a Dulwich low-traffic scheme unlawful because of failings in pre-implementation consultation | 2024-2025 | [Wikipedia, Low traffic neighbourhood](https://en.wikipedia.org/wiki/Low_traffic_neighbourhood) citing The i Paper | [I] | 7 social impact |
| UK public attitudes to connected places (37 residents, DSIT) | Most participants raised transparency concerns and wanted to be involved; 95 % were concerned about cyber security and 87 % about privacy; participants found the visual explainers clear and educational | Fieldwork 2023; report Jan 2024; published 5-3-2025 | [DSIT and Pye Tait](https://assets.publishing.service.gov.uk/media/67c6dc01b0bb6528ee866da0/Public-Attitudes-to-Connected-Places-Research-Report.pdf) | [V] | 7 social impact |
| Rotterdam digital twin, governance study | The twin platform improves coordination and data sharing among stakeholders (qualitative) | 2025 | [Rotterdam School of Management](https://www.rsm.nl/discovery/2025/modelled-with-digital-twins/) | [I] | 13 backup |

- We found no study with numbers that shows that sharing a traffic simulation with residents reduces opposition or litigation. The UK review links engagement to scheme survival, but it does not isolate simulation or visualisation.
- The DSIT sample of 37 people is qualitative; do not present its percentages as national opinion.

---

## 13. Digital twins that delivered measurable results

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Tees Valley (UK) traffic digital twin, average travel time (vendor claim) | 13.7 % less average travel time across about 600 strategy deployments at hotspots; delay for all traffic down nearly 14 %. Modelled against a no-action counterfactual | Trial Jul-Sep 2025; published Nov 2025 | [Aimsun, Tees Valley press release](https://www.aimsun.com/latest/press-release-tees-valley-digital-twin/) | [V] | 5 why now |
| Tees Valley, bus speed recovery after an incident (vendor claim) | Bus segment speed rose from about 4.3 mph to 15.9 mph within 15 minutes of activating a strategy. Measured with on-street bus probe data (BODS) | Jul-Sep 2025 | [Aimsun, Tees Valley press release](https://www.aimsun.com/latest/press-release-tees-valley-digital-twin/) | [V] | 13 backup |
| Stockton A66/A135 junction, Tees Valley twin (vendor claim) | Average daily delay down almost a third; afternoon peak waits down 54 % | 2025 | [Aimsun, bus reliability in Tees Valley](https://www.aimsun.com/latest/digital-twin-improves-bus-reliability-in-tees-valley/) | [I] | 13 backup |
| Seattle stadium events, simulated rerouting tested on the street (vendor claim, with SDOT) | Average saving of 7 minutes per vehicle leaving the stadium area when 30 % of traffic was rerouted by two ramp policies; checked over several events, Aug-Nov 2023 | 19-12-2023 | [Google Research blog](https://www.research.google/blog/simulations-illuminate-the-path-to-post-event-traffic-flow/) | [V] | 3 solution |
| Calibrating city-scale traffic twins (vendor research) | Demand calibration error 44 % lower on average than the standard SPSA method, up to 80 %, on highway networks of 6,600 to 18,600 road segments in six US metros (Seattle, Denver, Philadelphia, Boston, Orlando, Salt Lake City) | 10-2-2025 | [Google Research blog](https://www.research.google/blog/urban-mobility-solutions-calibrating-digital-twins-at-scale/) | [V] | 13 backup |
| Google Project Green Light, AI signal timing (vendor claim) | Up to 30 % fewer stops and up to 10 % fewer emissions at intersections; 70 intersections in 12 cities, about 30 million car rides a month. Emissions are modelled | 10-10-2023 | [Google blog](https://blog.google/outreach-initiatives/sustainability/google-ai-reduce-greenhouse-emissions-project-greenlight/) | [V] | 5 why now |
| Green Light scale and independent view | Live in 18 cities on four continents (May 2025); Boston at 114 intersections. Scientific American notes that results rest on 70 intersections and optimise a single variable (car stops) | 2024-2025 | [Scientific American](https://www.scientificamerican.com/article/googles-project-green-light-uses-ai-to-take-on-city-traffic/); [Google, Boston expansion](https://blog.google/outreach-initiatives/sustainability/project-green-light-boston-expansion/) | [I] | 13 backup |
| Shanghai police AI congestion model, citywide | Average vehicle speed up 12.9 % at 360 intersections; target of 1,800 intersections. Pilot at Changhai Rd and Hengren Rd: flow up 19.1 %, speed up 51.2 % (17.5 to 26.4 km/h) | 16-1-2026 | [Shanghai government](https://english.shanghai.gov.cn/en-Latest-WhatsNew/20260116/0c7abee5852c49138bc2ae7d2fdc389c.html) | [V] | 5 why now |
| Shanghai intersection retiming with a simulation module that pre-assesses measures | Wanhangdu Rd and Yuyuan Rd: speed up 14.4 %, stops per vehicle down 10.6 %, with volume up 3.3 %. The platform covers 33,000 intersections | 22-7-2025 | [Shanghai government](https://english.shanghai.gov.cn/en-Latest-WhatsNew/20250722/0befacf8afdc4b22a89698c7cb970768.html) | [V] | 13 backup |
| Beijing Tongzhou autonomous signal control (ITU case study) | Average travel time on major urban roads down 32.5 %; average speed up 15.6 % | 2026 (ITU U4SSC series; page undated) | [ITU](https://www.itu.int/hub/publication/t-joint-u4ssc-2026-9/) | [V] | 13 backup |
| Chattanooga digital twin of the MLK Smart Corridor | Traffic flow improved by up to 30 % in congestion experiments run on the twin (as cited by Capgemini) | 15-6-2022 | [Construction Dive on the Capgemini report](https://www.constructiondive.com/news/digital-twin-construction-sustainability-capgemini-report/625448/) | [V] | 5 why now |
| Chattanooga signal timings from the twin (NREL, ORNL, UTC) | Up to 16 % energy reduction at selected signals; the city kept the new timings. A UTC deck reports 43.8 % less stop delay in a PM-peak simulation | 2023 | [NREL news](https://www.nrel.gov/news/program/2023/digital-twin-project-green-lights-traffic-congestion-improvements.html) (did not load); [DOE final report, OSTI 2497339](https://www.osti.gov/biblio/2497339) | [I] | 13 backup |
| ACCIONA M80 Ring Road, Melbourne, AUD 3.8 bn (vendor claim, Bentley) | 4D planning time cut 75 %; 176 risks identified; AUD 105.8 M of savings projected (not realised) | 28-10-2025 | [Bentley blog](https://www.bentley.com/en/blog/yii-project-profile-acciona-sets-new-standard-for-digital-twin-infrastructure-with-melbournes-m80-ring-road/) | [V] | 13 backup |
| Pau (France) citywide twin (vendor claim, Bentley) | More than EUR 200,000 a year of video production avoided; information-access costs down 95 %; used to simulate traffic scenarios | 2025 | Bentley case study (link returned 404; seen in search results only) | [I] | 13 backup |
| McKinsey estimate for public infrastructure | Digital twins can improve capital efficiency, service access and operating performance of public investments by 20 to 30 % | 3-7-2025 | [McKinsey](https://www.mckinsey.com/industries/public-sector/our-insights/digital-twins-boosting-roi-of-government-infrastructure-investments) (page timed out; figure from search summary) | [I] | 6 opportunity |
| Capgemini survey of 1,000 organisations | 80 % run a digital twin programme; 79 % cite cost savings as a benefit; adopters report an average 16 % improvement in sustainability metrics | 15-6-2022 (survey 2021) | [Construction Dive](https://www.constructiondive.com/news/digital-twin-construction-sustainability-capgemini-report/625448/) | [V] | 5 why now |
| ABI Research forecast | Digital twins for urban planning save cities US$ 280 bn by 2030 | 28-7-2021 | [ABI Research](https://www.abiresearch.com/press//use-digital-twins-urban-planning-yield-us280-billion-cost-savings-2030?hsLang=en) | [V] | 6 opportunity |
| UK connected-places maturity (188 managers, mostly councils) | 27 % had a strategy and managed connected-place technology; 26 % managed it with no strategy; 39 % planned to; 8 % had no plan | Survey 2022, cited Jan 2024 | [DSIT and Pye Tait, Public Attitudes to Connected Places](https://assets.publishing.service.gov.uk/media/67c6dc01b0bb6528ee866da0/Public-Attitudes-to-Connected-Places-Research-Report.pdf) | [V] | 5 why now |
| PTV Vissim in Marrakesh (vendor claim) | About 20 % less congestion after a simulation-led redesign | Undated | [PTV success stories](https://www.ptvgroup.com/en/resources/success-stories) | [I] | 13 backup |

- Almost every outcome comes from the vendor or the operator. The only external checks we found are the Scientific American critique of Green Light and the DOE/OSTI report on Chattanooga, and that report's abstract gives no numbers.
- The large city twins on the brief (Virtual Singapore, Helsinki, Rotterdam, Las Vegas, Dublin, Zurich, Medellín, Bogotá) publish purposes and costs, not measured traffic outcomes. Say "operational traffic twins report 10-30 % gains", not "city twins proved X".
- Shanghai and Beijing describe AI signal control with a simulation module; neither source uses the words "digital twin".

---

## 14. Moat evidence

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Every IMIV inherits the ones before it | DS 30 art. 3.4.1: the base situation of an Intermedio or Mayor IMIV must include private projects already under construction, "y sus correspondientes medidas de mitigación", and their induced demand | [DS 30/2017](https://www.bcn.cl/leychile/navegar?idNorma=1131679), local copy in `data/normativa/leyes/` | [V] | 13 |
| IMIV records stay public | IMIV and their resolutions stay "a disposición permanente del público" | [LGUC art. 174](https://www.bcn.cl/leychile/navegar?idNorma=13560) | [V] | 13 |
| Mitigation commitments last years | An approving resolution lasts 3 years, extendable to 10 for recepción; works can be guaranteed by a bank boleta or insurance policy paid on the DOM's certificate | LGUC arts. 172-173, same source | [V] | 13 |
| The official models are deposited | Approved IMIV folders include SATURN networks: El Olivo 441 files and Hellens College 456 (Conchalí), Pedro de Valdivia 186 (Santa Lucía) | `data/imiv/archivos_conchali.csv`, `data/imiv/archivos_santa-lucia.csv` | [OWN] | 13 |
| IMIV approved in Conchalí, 2022-2025 | 13, including two IMIV Mayor for schools | `data/imiv/catalogo.csv` | [OWN] | 4, 13 |
| A cumulative node with no cumulative study | Three projects at El Cortijo, each filed by a different developer: Patagónica's mall, Plaza Premium Panamericana and the MINVU Plan Seccional | Section 4 sources | [V] | 4, 13 |

- Pitch line: «Cada IMIV hereda los anteriores: nosotros guardamos el nodo completo.»
- The model files are listed in the indexes but not downloaded in this checkout; that they hold UOCT signal timings is an inference from DS 30's requirement to model current signal programming [I].

---

## 15. Competition and benchmarks

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Yunex Traffic (Aimsun owner) | Sold for €950 MM (2022) | [Aimsun](https://www.aimsun.com/2022/07/01/) | [I] | 9 |
| StreetLight Data | Jacobs paid ~US$190.8 M (2022) | [Jacobs 10-Q](https://www.sec.gov/Archives/edgar/data/52988/000005298822000063/jec-20220701.htm) | [V] | 9 |
| Spacemaker (now Autodesk Forma) | Acquired for US$240 M (2020) | [TechCrunch](https://techcrunch.com/2020/11/17/spacemaker-ai-software-for-urban-development-is-acquired-by-autodesk-for-240m/) | [I] | 9 |
| Iteris | Almaviva paid ~US$335 M (2024) | [Business Wire](https://www.businesswire.com/news/home/20241031254240/en/iteris-completes-transaction-with-almaviva/) | [I] | 9 |
| Replica | US$55,600 a year (Fresno COG) | [Order form](https://agendas.fresnocog.org/wp-content/uploads/2026/06/Replica-Renewal-Fresno-COG-2026-2027-1.pdf) | [V] | 8 |
| ComunidadFeliz (Chilean proptech) | Sold to Visma for ~US$70 M, ~6× ARR | [Grupo Colibrí](https://www.grupocolibri.cl/blog/proptech-chile-2026) | [I] | 9 |
| Waze for Cities | Free traffic data for ~3,000 government partners | [Waze](https://support.google.com/waze/partners/answer/10618477) | [V] | 13 |
| Google Environmental Insights Explorer | Free transport-emission and tree-canopy data for cities | [Google](https://sustainability.google/working-together/tools/environmental-insights-explorer) | [V] | 13 |
| Digital twin market, global | US$21.14 bn (2025) to US$149.81 bn (2030) | [MarketsandMarkets](https://www.marketsandmarkets.com/Market-Reports/digital-twin-market-225269522.html) | [V] | 6 |
| Urban digital twin services | US$8.2 bn (2026) to US$28.5 bn (2034) | [Stratistics MRC via GII](https://www.giiresearch.com/report/smrc2075039-urban-digital-twin-services-market-forecasts.html) | [V] | 6 |

- Publishers define these markets differently: quote ranges, never one figure as "the market".

### Funding and investment signals

| Figure | Value | Date | Source | Mark | Suggested slide |
|---|---|---|---|---|---|
| Global proptech venture capital | US$ 16.7 bn tracked in 2025; US$ 4.53 bn across 231 rounds in H1 2026, median round US$ 6.75 M | 2026 | [CRETI](https://www.creti.org/) | [V] | 5 why now |
| Construction robotics venture funding | About US$ 1.6 bn across 30 rounds in 2026 (to 29 Oct), more than 4 times the US$ 389 M of 2025 and 3 times the 2021 peak | 5-11-2026 | [Crunchbase News](https://news.crunchbase.com/venture/sector-snapshot-2026-construction-robotics-funding-soars-bedrock/) | [V] | 5 why now |
| Construction tech exits | Procore bought DroneDeploy for about US$ 845 M in cash (closed Sep 2026); EquipmentShare raised about US$ 747 M in its IPO (Jan 2026) | 2026 | [Crunchbase News](https://news.crunchbase.com/venture/sector-snapshot-2026-construction-robotics-funding-soars-bedrock/) | [V] | 6 opportunity |
| PermitFlow, permit automation for builders | US$ 31 M (Feb 2024) after US$ 5.5 M (May 2023) | 2023-2024 | [TechCrunch](https://techcrunch.com/2024/02/21/this-yc-alum-just-raised-31m-to-build-the-turbotax-for-construction-permitting/) | [V] | 9 competition |
| Govtech rounds | Cloverleaf AI (public procurement) raised US$ 8 M; SenseNet (wildfire detection) raised US$ 43 M | Aug and Nov 2026 | [GovTech, Cloverleaf](https://www.govtech.com/biz/procurement-firm-cloverleaf-ai-reveals-8m-funding-round); [GovTech, SenseNet](https://www.govtech.com/biz/sensenet-raises-43m-to-expand-wildfire-detection-tech) | [V] | 13 backup |
| Latin American proptech round | Palomma (Colombia, rent payments) raised a Series A led by Cometa; the article says US$ 10 M and the headline says US$ 14 M | 11-11-2026 | [Crunchbase News](https://news.crunchbase.com/fintech/nubank-alum-colombia-startup-palomma-ai-rental-services/) | [V] | 13 backup |
| Latin American private capital activity | 636 disclosed private capital transactions and 78 Latin America-dedicated funds closed in 2025 | 2026 | [LAVCA, 2026 Industry Data & Analysis](https://www.lavca.org/research/2026-industry-data-analysis/) | [V] | 5 why now |

- The CRETI and LAVCA headline numbers come from summary pages; the full reports sit behind a login, and LAVCA's 636 transactions cover all private capital, not only venture capital.
- Construction robotics money shows investor appetite for construction technology, not for permitting or simulation software. Three companies took 83 % of the 2026 total.
- We found no IDB, CAF or World Bank programme for digital twins or permitting reform in Latin America beyond the two IDB grants already in the repo.

---

## 16. International markets

| Figure | Value | Source | Mark | Slide |
|---|---|---|---|---|
| Bogotá developer traffic studies, 2024 | 48 Estudios de Tránsito and 13 EDAU for planning instruments, 73 for road projects; 755 Planes de Manejo de Tránsito | [SDM, Informe de Gestión 2024](https://www.movilidadbogota.gov.co/sites/default/files/Paginas/10-02-2025/anexo_8._informe_de_gestion_2024.pdf) | [V] | 11 |
| Bogotá pays reviewers | COP 48-59 MM (US$13.7-16.9k) per reviewer for six months | [SECOP](https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.10807658&isFromPublicArea=True&isModal=true&asPopupView=true) | [V] | 11 |
| Colombian public twin contracts | Yumbo US$241k; Metro de Bogotá US$134k | [SECOP](https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.9072389&isFromPublicArea=True&isModal=true&asPopupView=true) | [V] | 11 |
| Mexico City trigger | Mobility impact study above 10 dwellings or 250 m² non-residential | [Reglamento Ley de Movilidad CDMX, art. 35](https://prontuario.cdmx.gob.mx/pdf/REGLAMENTO%20DE%20LA%20LEY%20DE%20MOVILIDAD%20DE%20LA%20CIUDAD%20DE%20M%C3%89XICO%2006052026.pdf) | [V] | 11 |
| Brazil | 2,452 of 5,562 municipalities have a neighbourhood-impact (EIV) law, including 45 of 49 above 500k | [IBGE SIDRA 5883](https://sidra.ibge.gov.br/tabela/5883) | [V] | 11 |
| England | ~4,900 major residential and commercial approvals in 2025 | [MHCLG](https://www.gov.uk/government/statistics/planning-applications-in-england-october-to-december-2025/planning-applications-in-england-october-to-december-2025-statistical-release) | [V] | 11 |
| IDB digital twin cooperation | RG-T4704, US$133,000 (2025) | [IDB](https://www.iadb.org/en/project/RG-T4704) | [V] | 10 |

---

## 17. Use with care, or not at all

| Claim | Problem | What to say instead |
|---|---|---|
| "Calibrado con datos reales" | Base traffic is synthetic (`meta.json`: `synthetic_traffic: true`) | "Same demand, different access: the comparison holds; calibration with approved IMIV counts comes next" |
| "Tres zonas funcionando" | Only Conchalí simulates | "Conchalí simulates; Santiago centro and Bogotá show the base map" |
| "Permisos con su norma" | All but the IMIV are marked «por verificar» | "The IMIV is computed; other permits are listed for verification" |
| US$1.5 MM per day of delay | Covers the whole SEIA portfolio | Use it only as a portfolio figure |
| Agents that draft the IMIV | `apps/agent/` does not exist | Say they are next, and that they may not write a number the twin did not compute |
| Market reports of US$157-171 bn for "urban planning software" | Bundles unrelated consulting; larger than all AEC software | Use the narrow layers (traffic simulation software, US$2.7 bn) |
| Uber Movement status | Not confirmed whether it still runs | Do not cite it |

| Claim | Problem | What to say instead |
|---|---|---|
| "The Vespucio Norte access" in the current model | The model cannot attach a project to the motorway or its ramps; the judge's "Vespucio Norte" run used a surface segment | "A direct ramp needs an added segment; we compare the surface accesses today" |
| Cencosud as proof that approvals get reversed | Commentary says a 2026 reform cut the invalidation window from two years to one; not confirmed in the published law | Present it as a past case, not a recurring risk |
| Vendor outcome claims (Aimsun Tees Valley, Google Green Light) | Reported by the company that sells the tool | Say "reported by" the vendor |
| Plaza Premium Panamericana size | 40,633 m² of new construction, 49,297 m² total | Quote both with their meaning |
| "Waze and Google give us their data" (slide 13) | A startup alone cannot join Waze for Cities | "We access it through municipal or concession partners" |
| The El Cortijo node scenario with both malls | Not built yet (section 4) | Show it only once it runs; until then describe it as the next step |

---

## 18. Not found yet

### Local case and Santiago

- Patagónica's El Cortijo mall: m², parking, opening date and permit or SEIM status beyond the team's existing docs.
- Traffic counts or gantry data for the El Cortijo or Independencia exits of Vespucio Norte, and any announced expansion works on that stretch.
- Conchalí cars per household, average commute time and modal split. The Census 2024 microdata hold these, but no published table turned up.
- Average commute time in Santiago and the share of commutes over 60 minutes.
- CONASET crash data for the Vespucio, Independencia and El Cortijo junction, and press about crashes or traffic complaints there.
- A new official EOD for Santiago (2024-2026).
- Cadem, CEP or Santiago Cómo Vamos results on congestion as a problem.
- Neighbour petitions, juntas de vecinos or plebiscites against malls or towers over traffic, with numbers, other than the Vitacura case already in the team's files.
- Line 7 detours and the number of active construction sites or road works in Santiago.
- INRIX figures for Santiago.

The session's web search quota ran out partway through. The items above were not searched exhaustively, and a second pass could close several of them.

### Digital twin evidence

- Measured traffic outcomes (delay, hours, crashes) for Virtual Singapore or LTA, Helsinki, Rotterdam, Las Vegas (Cityzenith and Terbine), Dublin, Zurich (the Unjam project), Orlando, Medellín, Bogotá and São Paulo. Bogotá's 25 % travel-time cut from smart signals (El Tiempo) is an undated tender-era projection.
- A Connected Places Catapult survey with 2025 digital twin adoption rates; a 2025-2026 Capgemini or Deloitte update with city ROI figures.
- A documented case where a traffic study changed a project's access or size, with numbers.
- Consultant hours or calendar time to build a Vissim, Aimsun or Visum model in Chile; count prices per intersection from Chilean consultancies or US bid tabulations; the typical number of scenario iterations in an IMIV.
- 2025-2026 time savings from US e-permitting beyond Austin (Los Angeles wildfire rebuild, Honolulu), Spain, or Brazil (Aprova Digital).
- Numbers showing that sharing simulations with residents reduces opposition or litigation; the Barcelona superblock consultation turnout or approval rates; Helsinki participation figures linked to its twin.
- 2025-2026 rounds of urban-simulation startups; total Latin American venture capital for 2025; new IDB, CAF or World Bank amounts for digital twins or permitting reform.
