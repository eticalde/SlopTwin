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
