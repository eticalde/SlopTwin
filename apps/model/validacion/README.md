# Validación del modelo

Scripts que miden las métricas de [docs/VALIDACION_MODELO.md](../../../docs/VALIDACION_MODELO.md) con los datos del repositorio. Cada uno escribe un JSON y muestra un resumen. Usan solo la biblioteca estándar de Python, igual que el modelo.

| Script | Métricas | Entradas | Salida |
|---|---|---|---|
| `reservas.py` | M6 (P2, P3 y P4), S1 y S2 | `data/imiv/informes_<zona>.csv`, `impacto_<zona>.csv` y, con `--asistido`, la lectura asistida de `data/imiv/asistido/`; la red de cada zona | `reservas.json`: lo declarado y lo simulado por informe, y el resumen |
| `banco.py` | P5 y P6 | `network.json` de Conchalí y `tipologias.json` | `banco.json`: costo y veredicto de cada proyecto del banco en cada corrida, y el resumen |
| `conteos.py` | M2 y M3 | `data/imiv/conteos_`, `accesos_` y `cruces_<zona>.csv`; `network.json` de cada zona; `apps/front/scripts/build_demo_data.py` | `conteos.json`: razón modelo/conteo por estudio, M2 y M3 |
| `buses.py` | M4 y su techo | `celdas_<corte>.csv` de las etapas bip! (ver abajo); la red de cada zona | `buses.json`: factor por zona y período, y la parte de rutas dentro de tolerancia por corte |

## Correr

```bash
python3 apps/model/validacion/reservas.py --asistido data/imiv/asistido            # punto que imprime el informe
python3 apps/model/validacion/reservas.py --asistido data/imiv/asistido --punto catalogo
python3 apps/model/validacion/banco.py
python3 apps/model/validacion/conteos.py
python3 apps/model/validacion/buses.py --celdas data/raw/adatrap/celdas
```

`--salida` cambia el archivo de salida; por defecto se escribe en la carpeta desde donde se corre.

## Qué hace cada uno

**`reservas.py`.** Por zona, carga el modelo con `zona.cargar_zona` y simula cada informe como un terreno chico en el punto que imprime el informe (o el del catálogo), con el tipo de uso que declara, en su año de corte. La superficie es la que da los autos que declara el informe en su período más cargado; sin autos, en vivienda es la superficie residencial de `usos` y en el resto la del informe. Los informes cuyo punto queda lejos de toda calle de la red se listan como `sin_simular`. Plaza Premium solo cuenta en P4.

**`banco.py`.** Simula 17 proyectos de cuatro tipos en ocho sitios de Conchalí (el punto de la demo y siete celdas de 250 m elegidas al azar una vez), con la superficie por defecto de cada tipo, en siete corridas: la de referencia, la demanda de hoy ×0,95 y ×1,05, el flujo de saturación y la capacidad por clase ×1,1 y ×0,9, y el horizonte uno y dos años después del año base. P5 cuenta los proyectos y corridas de ±5 % de demanda cuyo veredicto difiere del de referencia. P6 cuenta, por proyecto y trío de corridas ordenado de menos a más carga, los casos en que el costo social máximo baja más de 0,1 puntos de una corrida a la siguiente. Como el modelo no expone esos cambios, el script cambia las constantes de capacidad de `red.py` y la demanda de cada tramo mientras dura cada corrida.

**`conteos.py`.** Por cada estudio IMIV, vuelve a calibrar el flujo de hoy de su zona sin sus conteos, con `hourly_counts`, `calibrate` y `finish_segments` de `build_demo_data.py` y el método de la zona en `areas.json`, y compara el flujo de sus tramos con lo que contó. La demanda estimada sale de pasar los tramos de `network.json` por `build_segments` con la semilla de la construcción; al partir, el script informa cuántos tramos reconstruidos dan el flujo publicado.

**`buses.py`.** Une los pares de paraderos en rutas de 3 a 15 km, ajusta el factor de bus por zona y período en un corte (`--ajuste`, noviembre 2025 por defecto) y cuenta en cada corte las rutas dentro de 15 % o 1 minuto del tiempo observado. El techo usa como predicción el tiempo observado de los mismos pares en el corte de ajuste.

## Datos bip!

Las etapas de bus vienen de las tablas de etapas de ADATRAP que publica DTPM en https://www.dtpm.cl/descargas/modelos_y_matrices/ (por ejemplo, `Etapas-2026-04.zip`). Pesan unos 2 GB por corte; se guardan en `data/raw/adatrap/`, que no se versiona. Ni las etapas ni las celdas se suben al repositorio.

`buses.py` lee una carpeta con un `celdas_<corte>.csv` por corte, una fila por par de paraderos y período:

| Columna | Qué trae |
|---|---|
| `zona` | Id de la zona del gemelo |
| `trazado`, `recorrido` | Trazado GTFS y servicio |
| `k0`, `k1` | Posición del primer y del último paradero del par en el trazado |
| `periodo` | `07-09`, `11-14`, `18-20` o `21-23` |
| `etapas` | Etapas del par en el período; solo entran celdas con 10 o más |
| `tiempo_s` | Mediana del tiempo de viaje entre los paraderos, ponderada por el factor de expansión |
| `dist_m` | Largo del trazado entre los paraderos |
| `tramos` | Tramos de `network.json` bajo el par, como `id:metros;id:metros` |

Para armarlas, por cada corte:

1. Filtra las etapas de bus en día laboral con bajada inferida y subida o bajada dentro de las zonas. No guardes el identificador de tarjeta ni filas por tarjeta.
2. Empareja cada servicio con un trazado GTFS por la geometría de sus paraderos y ubica la subida y la bajada en el trazado.
3. Calza cada par de paraderos consecutivos sobre los tramos de `network.json`: puntos cada 10 m del trazado, al tramo más cercano a 15 m o menos y en el mismo sentido. Un par entra si sus tramos cubren el 90 % de su largo.
4. Agrupa las etapas por trazado, par y período, y escribe las columnas de arriba.

Ese procesamiento usa DuckDB, polars y pyproj y todavía no está en el repositorio.
