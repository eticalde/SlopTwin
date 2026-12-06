# Gemelo digital del tránsito de Santiago

Proyecto para el Hack Infra Futuro 2026, track «Digital Twins para la movilidad urbana»: ¿cómo reducir la congestión sin mover el taco a otra calle?

## Estructura

Cada servicio vive en su propia carpeta dentro de `apps/`, con su propio README y sus dependencias. Se comunican por archivos o APIs con formato documentado, no por código compartido.

```
apps/
  front/     mapa en d3.js: velocidad por calle, autos y buses en el día
  croma/     recolector de buses en vivo (Croma) y cálculo de su velocidad
  model/     modelo rápido: simula escenarios y proyectos dibujados, y calcula los indicadores del IMIV
  imiv/      catálogo de IMIV aprobados en Chile y descarga de sus documentos
  agent/     (por venir) agentes que verifican permisos y redactan el borrador del IMIV
data/
  croma/     lecturas en vivo de buses desde Croma
  imiv/      catálogo de IMIV aprobados
  normativa/ leyes, decretos y dictámenes del IMIV y del SEIA
  raw/       descargas pesadas (GTFS, OSM, documentos de IMIV); no se versiona
docs/
  PROBLEMA_Y_MVP.md  problema de Patagónica en El Cortijo, solución, MVP y demo
  IMIV.md            qué exige el IMIV y cómo lo arman los agentes
  INDICADORES.md     cálculo, datos y fuentes de los indicadores de movilidad
  GENERALIZACION.md  cómo el MVP se vuelve una herramienta para otros problemas
  FUENTES.md         datos disponibles, en detalle
  BRAINSTORM.md      ideas a partir de los datos
```

Para agregar un servicio, crea `apps/<nombre>/` con un README que diga cómo correrlo y qué produce o consume. El contrato que espera el mapa está en [apps/front/README.md](apps/front/README.md#contrato-para-el-modelo).

## Partir rápido

```bash
cd apps/front
npm install
npm run dev
```

El mapa parte con el proyecto nuevo: dibujas un terreno y se simula en vivo. Para eso levanta también el modelo en otra terminal:

```bash
python3 apps/model/servidor.py
```

**El flujo de la herramienta:** dibujas el terreno, dices qué es (mall, clínica, jardín, colegio o edificio), ves qué te van a exigir y con qué KPIs, simulas y juegas con las características. Está explicado en [docs/GENERALIZACION.md](docs/GENERALIZACION.md#2-el-flujo-del-terreno-a-los-kpis), y el estado y el plan en [docs/PROBLEMA_Y_MVP.md](docs/PROBLEMA_Y_MVP.md#5-plan-hasta-el-domingo-1300).
