# Normativa

Textos vigentes al 5 de diciembre de 2026, bajados de Ley Chile (BCN) y de la base de dictámenes de Contraloría. El DS 30 viene de la copia de Croma (versión del 22-11-2022), porque la exportación de Ley Chile falla para ese decreto.

## Leyes y decretos (`leyes/`)

| Archivo | Qué regula |
|---|---|
| `Ley-20958_aportes-espacio-publico.pdf` | Crea el IMIV y los aportes al espacio público |
| `DS-30-2017-MTT_reglamento-IMIV.pdf` | Reglamento del IMIV: categorías, tasas, metodología, evaluación |
| `Ley-21284_prorroga-mitigaciones.pdf` | Posterga la entrada en vigencia del IMIV (COVID) |
| `DS-47-2020-MTT_registro-consultores-IMIV.pdf` | Registro de consultores que firman un IMIV |
| `DS-12-2020-MINVU_transicion-EISTU.pdf` | Transición desde el EISTU al IMIV |
| `DS-13-2019-MINVU_cauciones-EISTU.pdf` | Garantías en EISTU e informes viales básicos |
| `DFL-458-1975_LGUC.pdf` | Ley General de Urbanismo y Construcciones (arts. 168 a 172: mitigaciones) |
| `DS-47-1992-MINVU_OGUC.pdf` | Ordenanza General de Urbanismo y Construcciones |
| `Ley-19300_bases-medio-ambiente.pdf` | SEIA: DIA, EIA y efectos del art. 11 |
| `DS-40-2012-MMA_reglamento-SEIA.pdf` | Reglamento del SEIA (art. 7: tiempos de desplazamiento como impacto) |
| `DS-17-2025-MMA_modifica-RSEIA.pdf` | Modificación de 2026 al reglamento del SEIA |
| `DS-31-2016-MMA_PPDA-Santiago.pdf` | Plan de descontaminación de Santiago, incluye compensación de emisiones |
| `DS-38-2011-MMA_norma-ruido.pdf` | Norma de emisión de ruido |

## Dictámenes de Contraloría (`dictamenes/`)

| Archivo | Qué dice |
|---|---|
| `OF207758N26.pdf` | Las construcciones provisorias también deben cumplir con el IMIV (2026) |
| `D502N26.pdf` | Respalda el rechazo de un IMIV Intermedio por la SEREMITT de Los Lagos (2026) |
| `E370766N23.pdf` | Los municipios pueden convenir aportes voluntarios de mitigación fuera de la Ley 20.958 (2023) |
| `E311545N23.pdf` | Venció el plazo para tramitar con EISTU; todo pasa al IMIV (2023) |
| `010005N01.pdf` | La inmobiliaria paga los semáforos que exige su estudio de impacto vial (2001) |

## Tablas del DS 30 (`ds30_tablas.json`)

Los cuadros del DS 30 son imágenes, así que `pdftotext` no los trae. Están transcritos a mano en `ds30_tablas.json`:

- Umbrales de categoría del IMIV (art. 1.2.6): transporte privado en veh/h y otros modos en viajes/h.
- Tasas de inducción de flujos (art. 1.2.3) de entrada y salida, por período, para comercio, educación, salud y departamentos.

Faltan las demás clases (casas, deporte, culto, servicios y otras); el archivo dice en qué páginas están.

## Perfiles de país (`<pais>.json`)

El modelo de `apps/model/` evalúa cada zona con el perfil de su país: criterios de cumplimiento, períodos, valor social del tiempo, costos de obras y tablas de tasas de viajes. `cl.json` trae los valores de Chile. `co.json` (Colombia) está vacío y marcado como incompleto, así que el modelo se niega a evaluar con él. Los campos están en [apps/model/README.md](../../apps/model/README.md#agregar-un-país).
