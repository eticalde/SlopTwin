# apps/imiv

Catálogo de los IMIV, EISTU e IVB aprobados en Chile y descarga de sus documentos para las zonas del gemelo.

La fuente es el [mapa de estudios aprobados de Consultores ITM](https://www.consultoresitm.cl/mapa.html), que enlaza cada informe a su carpeta pública en la Biblioteca Digital de Transportes del MTT.

```bash
python3 apps/imiv/fetch.py                     # catálogo + descarga de Conchalí y Santa Lucía
python3 apps/imiv/fetch.py --no-download       # solo catálogo y listas de archivos
python3 apps/imiv/fetch.py --zones conchali
python3 apps/imiv/publish_docs.py              # copia lo útil a data/imiv/docs/ para versionarlo
```

## Qué produce

| Archivo | Se versiona | Qué trae |
|---|---|---|
| `data/imiv/catalogo.csv` | Sí | Todos los informes del país: nombre, tipo, comuna, dirección, titular, consultora, fecha, carpeta, coordenadas |
| `data/imiv/archivos_<zona>.csv` | Sí | Cada archivo de los informes de la zona, con su id de Drive, estado de descarga y tamaño |
| `data/raw/imiv/<zona>/` | No (pesa más de 1 GB) | Todo lo descargado, incluidos los archivos de modelación (SATURN, Transyt) y los planos CAD |
| `data/imiv/docs/<zona>/` | Sí | Solo los PDF, Excel y Word de menos de 45 MB: informes, oficios, láminas y mediciones. Lo copia `publish_docs.py` |

Las zonas están en `ZONES` dentro de `fetch.py`: Conchalí usa el mismo recuadro que el mapa y Santa Lucía un radio de 1 km alrededor del cerro. Los `.rar`, `.zip` y `.7z` (en general archivos de modelación) se listan pero no se bajan.

Lo más útil para el gemelo son las carpetas de **mediciones**: conteos de flujo por movimiento en cruces reales, hechos por consultoras para cada informe.

## Conteos de flujo

```bash
uv run --with openpyxl --with xlrd python3 apps/imiv/conteos.py   # ambas zonas
```

Lee las planillas de mediciones de `data/imiv/docs/<zona>/` y escribe `data/imiv/conteos_<zona>.csv`, con una fila por cruce, movimiento e intervalo. Reconoce dos formatos:

- **Tabla larga:** una fila por intervalo y movimiento, con columnas como `PC`, `INTERSECCION` o `LUGAR`, `FECHA`, `HORA` (o `Cuarto`, o un intervalo `07:00 - 07:15`), `MOV` y una columna por tipo de vehículo.
- **Láminas por movimiento:** un bloque de columnas por cada `MOVIMIENTO: 20` / `SENTIDO: S - N`, con la intersección y la fecha en el encabezado.

Criterios:

- `veh` suma los vehículos motorizados y deja fuera las bicicletas.
- `veh_eq` sale solo de la planilla. Si no lo trae, queda vacío.
- `acceso` es el origen del `SENTIDO`. Si no hay sentido, es el primer dígito de un movimiento de dos dígitos (la convención de los IMIV: 20, 21 y 22 salen del acceso 2).
- Cuando la misma medición aparece en varias hojas o discos, se deja una sola vez. Se ignoran las hojas marcadas como obsoletas.
- `minutos` es el largo del intervalo. Si la planilla no lo dice, es el paso entre conteos seguidos.

Lo que no calza con ninguno de los dos formatos va a `data/imiv/conteos_pendientes.csv` con el motivo: tablas de colas (dq y d2), bases de la UOCT y planillas resumidas por período.

## Ubicación de los cruces

```bash
python3 apps/imiv/ubicar.py   # después de conteos.py
```

- `data/imiv/cruces_<zona>.csv`: cada cruce con `lon` y `lat`, `metodo` y `confianza`. Normaliza los nombres de calle («Avda.», «Pdte.», iniciales como «A. Vespucio») y busca el nodo de OSM que comparten las dos calles. Si no comparten nodo, usa el par de vértices más cercano a menos de 40 m. Cuando hay varios candidatos, elige el más cercano al proyecto del catálogo y descarta los que están a más de 2,5 km. Los que no aparecen quedan con `metodo=sin_ubicar`, y casi todos están fuera del recuadro de la zona.
- `data/imiv/accesos_<zona>.csv`: el tramo de `network.json` por el que entra cada acceso. El acceso numérico sigue la convención de los IMIV (1 norte, 2 sur, 3 poniente, 4 oriente), confirmada contra las láminas que traen `SENTIDO`. El tramo elegido llega al cruce desde ese lado y, si puede, lleva el nombre de una de las calles del cruce.
