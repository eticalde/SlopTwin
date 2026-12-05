# apps/croma

Recolecta los buses Red que vienen llegando a paraderos clave, en vivo, desde la API de Croma, y calcula su velocidad real. Es la velocidad medida con la que se calibra el gemelo.

## Por qué solo llegadas en vivo

Lo demás de Red Movilidad en Croma (paraderos, recorridos, horarios) es el mismo GTFS de la DTPM que ya está en `data/raw/`. Lo único propio de Croma es `stop-arrivals`: patente y metros que le faltan a cada bus para llegar.

## Límites (importante)

- Cada consulta en vivo cuesta **10 créditos**.
- Cada endpoint acepta **100 consultas cada 24 horas** por organización. El cupo se comparte con las consultas hechas por MCP desde Claude.
- `collect.py` lleva la cuenta en `data/croma/live/usage.json`, se niega a pasar de 100 consultas en 24 horas y para si los créditos bajan de la reserva (`--reserve`, 100 por defecto).

Con los 16 paraderos de `stops.json` y 2 lecturas cada uno, una ronda son 32 consultas (320 créditos). Alcanza para tres rondas al día.

## Cómo usarlo

1. Crea una API key de la organización en https://platform.usecroma.com (la que tiene los créditos del hackathon) y guárdala en un archivo `.env` en la raíz del repo. No se versiona:

   ```
   CROMA_API_KEY=croma_live_...
   ```

2. Revisa el plan sin gastar nada:

   ```bash
   python3 apps/croma/collect.py --dry-run
   ```

3. Corre una ronda: lee cada paradero, espera 90 segundos y lo vuelve a leer.

   ```bash
   python3 apps/croma/collect.py
   ```

   Para gastar menos: `--only PB1604 PA168` o `--reads 2 --gap 120`.

   Para dejarlo corriendo solo, una ronda cada 8 horas que se sube a `main` al terminar (espera a que exista la key):

   ```bash
   bash apps/croma/run_rounds.sh 8
   ```

4. Calcula las velocidades (necesita el GTFS en `data/raw/`; se baja con `npm run data:fetch` en `apps/front`):

   ```bash
   python3 apps/croma/process.py
   ```

## Qué produce

| Archivo | Qué trae |
|---|---|
| `data/croma/live/AAAA-MM-DD/HHMMSS_<paradero>.json` | Respuesta cruda de cada lectura, con la hora exacta de la consulta y los créditos que quedaban |
| `data/croma/bus_speeds.csv` | Una fila por bus visto en dos lecturas seguidas: recorrido, patente, distancias, velocidad en km/h |
| `data/croma/bus_speeds.geojson` | Lo mismo como líneas sobre el mapa: el tramo que recorrió el bus entre las dos lecturas |

La velocidad es la diferencia de `distance_m` entre dos lecturas dividida por el tiempo entre ellas. El tramo se ubica sobre el trazado GTFS del recorrido, contando hacia atrás desde el paradero. Los buses que no se movieron (casi siempre esperando en el terminal) quedan con `stopped = true`.

## Bogotá: buses de TransMilenio en la Av. Caracas

`collect_vehicles.py` lee la posición GPS de todos los buses (troncales y zonales) en tres círculos de 1,5 km sobre la Caracas, entre la Calle 26 y la Calle 72 (`bogota_points.json`). Es otro endpoint de Croma, con su propio cupo de 100 consultas al día; la cuenta va en `data/croma/bogota/usage.json`. Con 3 lecturas separadas por 40 segundos se puede sacar la velocidad de cada bus por patente. `run_rounds.sh` lo corre en cada ronda junto con Santiago.

```bash
python3 apps/croma/collect_vehicles.py --dry-run
python3 apps/croma/collect_vehicles.py --reads 3
```

## Paraderos

`stops.json` tiene paraderos de dos zonas, marcadas en el campo `area`.

**Conchalí**: los de más recorridos en cada corredor de la comuna: Independencia (en ambos sentidos frente a Metro Conchalí, más la esquina H. de Iquique hacia el sur y Metro Los Libertadores hacia el norte), Américo Vespucio, Barón de Juras Reales, Cardenal José María Caro y Fermín Vivaceta. Se eligieron con el GTFS, contando los recorridos de servicio laboral que paran en cada paradero dentro del límite de la comuna (`data/conchali_limite.geojson`, de OSM). Cada lectura trae hasta dos buses por recorrido, que pueden estar hasta 12 km antes del paradero, así que un paradero cubre varios kilómetros de calle.

**Santa Lucía**: los de más recorridos a menos de 700 m del cerro, en la Alameda (Metro Santa Lucía y Universidad Católica, en ambos sentidos) y en las calles del centro que cruzan hacia el norte (San Antonio, Agustinas, Mac-Iver).

Ojo: el hackathon es sábado y domingo, así que lo que se mida estos días es tránsito de fin de semana. Algunos servicios no corren el fin de semana; conviene repetir una ronda un día laboral.
