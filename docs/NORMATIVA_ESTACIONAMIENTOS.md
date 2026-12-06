> **Origen y uso en el modelo.** Este documento lo generó Gemini (6-12-2026) y no está verificado contra el texto del PRMS. El optimizador (`apps/model/servidor.py`) usa de aquí la elasticidad (0,2), quién decide cada obra y los costos en UF (punto medio de cada rango).
>
> **Discrepancia con fuentes primarias:** este documento dice que la zona D exige 1 estacionamiento cada **50** m² útiles. Dos estudios aprobados en `data/imiv/docs/conchali/` usan 1 cada **75** m²: el IMIV Mayor «Plaza Premium Panamericana» (Conchalí, 2025, figura 2-3) y el EISTU «Hiper Lo Marcoleta» (Quilicura, zona D, cuadro 3.2, citando el PRMS art. 7.1.2.9). El modelo usa 75 (`m2_util_por_estacionamiento_minimo` en `apps/model/tipologias.json`) hasta revisar el texto del PRMS.

# Normativa de Estacionamientos y Mitigaciones Viales (IMIV) – Comuna de Conchalí, Santiago

Este documento consolida el análisis normativo, técnico y referencial de costos aplicable al desarrollo de centros comerciales en la comuna de Conchalí, Región Metropolitana, Chile.

---

## 1. Normativa aplicable en Conchalí y zona del PRMS

* **Instrumento que rige:** Lo fija el **Plan Regulador Metropolitano de Santiago (PRMS), art. 7.1.2.9**. El Plan Regulador Comunal (PRC) vigente de Conchalí (Decreto Exento N° 292 de 2013) remite explícitamente los estándares mínimos de estacionamiento para todos los usos —excepto vivienda— a los artículos 7.1.2.1 al 7.1.2.9 del PRMS. *(Nota: El municipio tramita una actualización del PRC cuyo anteproyecto propone incorporar una tabla propia para comercio sobre 500 m², pero mientras no se promulgue rige el PRMS).*
* **Zona del PRMS:** Conchalí pertenece íntegramente a la **Zona D** del PRMS (junto con comunas como Huechuraba, Recoleta, Quilicura, Renca, San Joaquín, Peñalolén, entre otras).

---

## 2. Dotación mínima según el art. 7.1.2.9 del PRMS

* **Exigencia en Zona D:** Para equipamiento de comercio en la categoría *"Supermercados, Mercados, Grandes Tiendas, Centros Comerciales de todo tamaño y Agrupaciones Comerciales"*, el estándar para la **Zona D** es de **1 estacionamiento cada 50 m² de superficie útil** (con un mínimo base de 3 estacionamientos).
* **Base de cálculo:** Se calcula sobre **superficie útil** (excluyendo circulaciones, salas de máquinas, bodegas técnicas o áreas comunes no destinadas a la atención o venta, según definición de la OGUC), no sobre superficie bruta construida.
* **Exigencias adicionales del mismo artículo:**
  * **Carga y descarga:** Estacionamientos de camiones/buses de 30 m² cada uno según tramos de superficie útil (ej. 5 espacios sobre 12.000 m² útiles).
  * **Bicicletas:** Por normativa vigente de la Ordenanza General de Urbanismo y Construcciones (OGUC), se exige además 1 estacionamiento de bicicleta por cada 2 estacionamientos de automóviles.

---

## 3. Máximos de estacionamiento y mecanismos de reducción

* **¿Existe un máximo?** **No.** Ni el PRMS ni el PRC de Conchalí fijan techos o límites máximos de estacionamientos para comercio; ambos operan exclusivamente con estándares mínimos.
* **Normas para reducir el mínimo exigido:**
  * **OGUC art. 2.4.1 bis y artículo transitorio (D.S. N° 109 / DDU 288):** Sí permite rebajar el mínimo de automóviles. El proyecto puede descontar **hasta un tercio (33,3%)** de los estacionamientos exigidos para autos reemplazándolos por estacionamientos adicionales para bicicletas, a razón de **1 cupo de auto menos por cada 3 cupos de bicicleta adicionales**.
  * **Ley N° 20.958 (Ley de Aportes al Espacio Público) y su reglamento (D.S. N° 30):** **No** permite reducir la dotación mínima de estacionamientos exigida por el instrumento de planificación a cambio de obras o pagos. Su foco es mitigar el impacto en la movilidad externa (mediante un IMIV) y compensar la densificación (mediante cesiones o aportes monetarios al municipio).

---

## 4. Dotación real en centros comerciales de Santiago

En la práctica comercial en Santiago, los desarrolladores suelen construir **por encima del mínimo legal** en malls periféricos o con acceso por autopista (para evitar saturación en fechas punta como Navidad), y más cerca del mínimo en ubicaciones hiperconectadas al Metro.

| Centro Comercial | Zona PRMS | Superficie Arrendable (GLA) aprox. | Estacionamientos aprox. | Ratio real (cajones / 100 m² GLA) | Estándar mínimo PRMS de su zona |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Mallplaza Norte** (Huechuraba) | D | ~125.000 m² | ~5.000 – 5.500 | **~4,0 – 4,4 cada 100 m²** | 2,0 cada 100 m² (1 c/50 m²) |
| **Mallplaza Vespucio** (La Florida) | C | ~165.000 m² | ~6.000 – 6.500 | **~3,6 – 3,9 cada 100 m²** | 2,5 cada 100 m² (1 c/40 m²) |
| **Cenco Costanera** (Providencia) | B | ~135.000 m² *(mall)* / ~680.000 m² *(complejo)* | ~5.700 *(complejo total)* | **~2,8 – 3,2 cada 100 m²** *(estimado sector retail)* | 2,85 cada 100 m² (1 c/35 m²) |

*(Nota: Los reportes financieros de operadoras como Mallplaza y Cenco Malls publican superficie arrendable o GLA, que equivale aproximadamente al 85%–90% de la superficie útil normativa).*

---

## 5. Evidencia y elasticidad de viajes en auto frente a menor oferta de estacionamientos

* **Medición empírica directa en Chile:** **No existen estudios públicos econométricos específicos** en Chile que aíslen la elasticidad cruzada de viajes a centros comerciales respecto de la oferta física de estacionamientos (la literatura local se ha concentrado en elasticidad-precio de tarifas de parquímetros en centros urbanos, como estudios de SECTRA/MTT y tesis de la PUC/U. de Chile).
* **Evidencia internacional de referencia (usada en modelación de transporte):** La literatura estándar en ingeniería de transporte (ej. Todd Litman / Victoria Transport Policy Institute y Donald Shoup) estima que la **elasticidad de los viajes en automóvil respecto de la disponibilidad de estacionamiento** en destinos comerciales se mueve entre **0,1 y 0,3** (una reducción del 10% en cupos disponibles disminuye entre 1% y 3% la demanda de viajes en auto). En malls con estación de Metro integrada en Santiago (como Costanera Center o Plaza Vespucio), la restricción de capacidad y el cobro por minuto desplazan parte de la demanda hacia el transporte público, aunque en horarios valle el efecto se atenúa porque la ocupación raramente llega al 100%.

---

## 6. Gobernanza y ejecución de las mitigaciones de un IMIV

* **¿Quién decide las medidas?**
  1. **Propuesta:** El consultor del desarrollador propone un paquete de medidas en el Informe de Mitigación de Impacto Vial (IMIV) ingresado al sistema **SEIM**.
  2. **Aprobación e imposición:** La **SEREMITT** (vía SEIM) aprueba, observa o exige medidas adicionales vinculantes para compensar los impactos relevantes detectados en las modelaciones. En materia de semáforos, la **UOCT** (Unidad Operativa de Control de Tránsito) tiene la última palabra técnica sobre justificación, tiempos de ciclo, desfase y sintonía fina.
* **¿Cuáles puede ejecutar el desarrollador por su cuenta?**
  En todos los casos de obra física en el espacio público, el desarrollador **financia y contrata la construcción a su costo**, pero **nunca puede ejecutarlas libremente sin aprobación sectorial previa** (ingeniería de detalle aprobada por SERVIU, Dirección de Tránsito municipal y/o UOCT, más boletas de garantía):
  * **Semáforo nuevo en su acceso:** Lo contrata y paga el desarrollador con una empresa instaladora autorizada, pero su diseño, equipamiento controlador y conexión a fibra óptica deben ser aprobados y recepcionados por la **UOCT** y el municipio.
  * **Reprogramación / sintonía fina de semáforos:** El consultor del desarrollador realiza el estudio de modelación (ej. TRANSYT/SIDRA) y propone la programación, pero **solo la UOCT** (o una empresa mandatada bajo su supervisión directa) carga los planes en el sistema centralizado.
  * **Pistas de viraje y ensanche de calzada:** Los diseña y construye la constructora contratada por el desarrollador, previa aprobación del proyecto de pavimentación y aguas lluvias por el **SERVIU Metropolitano** (en vías estructurantes/colectoras) y la **Dirección de Obras/Tránsito Municipal**, siempre que exista faja pública disponible (si requiere expropiación, el proceso se vuelve complejo y requiere gestión municipal/SERVIU).

---

## 7. Costos aproximados de mitigaciones viales en Chile (en UF)

Los valores referenciales en proyectos urbanos de la Región Metropolitana (incluyendo ingeniería de detalle, obras civiles, permisos y recepción) se sitúan en los siguientes rangos:

| Medida de mitigación | Rango aproximado en UF | Qué incluye habitualmente |
| :--- | :---: | :--- |
| **Semáforo nuevo** *(intersección completa)* | **1.800 – 3.500 UF** *(~$70M – $140M CLP)* | Postes, lámparas LED, controlador homologado UOCT, espiras/sensores, canalización subterránea, empalme eléctrico y enlace de comunicaciones. |
| **Reprogramación / Sintonía fina** *(por cruce o eje corto)* | **150 – 450 UF** *(~$6M – $18M CLP)* | Mediciones de flujo continuo, modelación de red, ingreso de planes horarios ante UOCT y ajustes en terreno post-puesta en marcha. |
| **Pista de viraje adicional** *(tramo de 100 m, ancho ~3,5 m)* | **1.500 – 3.000 UF** *(~$60M – $120M CLP)* | Demolición de acera/bandejón, excavación, base granular, pavimento asfáltico u hormigón (350 m²), soleras, demarcación termoplástica y relocalización menor de sumideros. *(Sube fuertemente si hay que mover postes de alta tensión o cámaras de servicios).* |
| **Ensanche de calzada** *(por cada 100 m lineales de pista)* | **2.500 – 5.500 UF** *(~$100M – $220M CLP)* | Todo lo anterior más reconstrucción completa de vereda nueva, accesibilidad universal, traslado de postación eléctrica/telecomunicaciones, modificación de red de aguas lluvias y eventualmente adquisición de faja afecta a utilidad pública. |