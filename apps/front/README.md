# apps/front

Mapa del gemelo digital: muestra la velocidad de cada calle y los autos y buses moviéndose durante un día, en Conchalí. Está hecho con d3.js sobre canvas, sin teselas externas, así que funciona sin internet y se ve nítido hasta zoom 21.

## Cómo correrlo

```bash
cd apps/front
npm install
npm run dev
```

Abre http://localhost:5173.

| Acción | Cómo |
|---|---|
| Moverse y acercar | Arrastrar y rueda del mouse |
| Reproducir o pausar | Botón o barra espaciadora |
| Cambiar la hora | Arrastrar la cinta del día, o flechas izquierda y derecha (15 min) |
| Ver el detalle | Clic en una calle o en un paradero; Escape cierra |

Los autos y buses aparecen desde z15 aproximadamente; con menos zoom se ve solo la velocidad por calle.

## Datos

Los archivos que lee el mapa están en `public/data/` y vienen en el repo. Para regenerarlos:

```bash
npm run data:fetch   # baja el GTFS y la red OSM a data/raw/ (no se versiona)
npm run data         # arma public/data/ a partir de data/raw/
```

El tránsito de autos es **sintético** (`scripts/build_demo_data.py`): una demanda por hora con punta mañana hacia el centro de Santiago y punta tarde hacia la periferia, y velocidad con una curva BPR. La red, los edificios, los recorridos de buses, sus frecuencias y los paraderos son reales (OSM y GTFS DTPM de noviembre 2026).

### Contrato para el modelo

Para conectar un modelo (por ejemplo `apps/model` con SUMO o UXsim), basta con que escriba `network.json` con este formato. El mapa no necesita saber cómo se calculó.

```jsonc
{
  "bin_s": 900,                     // duración de cada intervalo, en segundos
  "segments": [
    {
      "id": "238960724-fwd",        // único; recomendado: id OSM + sentido
      "osm_id": 238960724,
      "name": "Avenida Apoquindo",
      "cls": "primary",             // motorway, trunk, primary, secondary, tertiary, residential, unclassified, link
      "dir": "fwd",                 // fwd o bwd respecto del dibujo OSM
      "oneway": false,              // false: el mapa lo dibuja desplazado a la derecha del sentido
      "lanes": 3,                   // pistas en este sentido
      "vf": 50,                     // velocidad de flujo libre, km/h
      "coords": [-70.59, -33.41, ...], // lon, lat alternados, en el sentido de circulación
      "speed": [48.9, ...],         // km/h por intervalo (86400 / bin_s valores)
      "flow": [120, ...]            // vehículos por hora por intervalo, total del sentido
    }
  ]
}
```

Los autos se dibujan a partir de `speed` y `flow`: entran al tramo a la tasa del flujo y avanzan a la velocidad del intervalo, así que la densidad (flujo dividido por velocidad) sale sola y los tacos se ven como autos apretados. Un escenario «con medida» es otro `network.json` con los mismos `id`.

Los otros archivos:

| Archivo | Qué trae |
|---|---|
| `meta.json` | Área, centro, intervalos y la curva de velocidad media de la red (`profile`) que pinta la cinta del día |
| `buses.json` | Trazados GTFS recortados al área, con buses por hora en cada intervalo (`bph`) |
| `stops.json` | Paraderos y estaciones de Metro del área |
| `base.json` | Edificios (con pisos), áreas verdes, agua y calles menores para el mapa base |

## Estructura

```
src/
  data.ts          carga y prepara los datos (proyección, pistas, flujos)
  geo.ts           Mercator, líneas desplazadas y búsqueda sobre polilíneas
  scale.ts         paleta y escala de velocidad
  sim/stream.ts    posición de cada vehículo a partir de velocidad y flujo
  sim/clock.ts     reloj del día (reproducir, pausar, velocidad)
  map/render.ts    dibujo en canvas: mapa base, velocidad, vehículos, etiquetas
  map/MapCanvas.tsx  zoom con d3-zoom, capas y selección
  ui/              paneles: capas, cinta del día, inspector y leyenda
```

El mapa usa cuatro canvas superpuestos para no redibujar todo en cada cuadro: el mapa base cambia solo con el zoom, la velocidad por calle cada 15 minutos simulados y los vehículos en cada cuadro.
