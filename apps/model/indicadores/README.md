# Indicadores de movilidad

Calcula, sobre la simulación sin y con proyecto, qué cambia para los que ya circulan: autos del proyecto en calles locales, colas, demora de autos y buses, y duración de la congestión. El método y las fuentes de cada uno están en [docs/INDICADORES.md](../../../docs/INDICADORES.md).

## Entrada y salida

```
servidor.py simula el proyecto
  └─ Contexto(red, base, esc, periodos, criterios, recorridos, valor_tiempo, factor_bus)
       └─ calcular_movilidad(contexto)
            └─ {"desvio_local": …, "colas": …, "demora": …, "duracion": …}
                 └─ "movilidad" en la respuesta de POST /api/proyecto
```

`recorridos` sale una vez, al levantar el servidor, de emparejar el `buses.json` de la zona con la red. `valor_tiempo` sale del perfil del país, en `data/normativa/<pais>.json`, y `factor_bus`, del `factor_bus.json` de la zona.

## Módulos

| Módulo | Qué hace |
|---|---|
| `contexto.py` | Lo que recibe cada indicador |
| `parametros.py` | Valores externos al modelo que no dependen del país, cada uno con su fuente |
| `recorridos.py` | Empareja los recorridos de bus con los tramos |
| `factor_bus.py` | Lee el tiempo de bus sobre el tiempo de auto de la zona, por período |
| `desvio_local.py` | Calles locales con autos del proyecto y reparto por tipo de calle |
| `colas.py` | Colas en el tramo, detrás de él y en el rojo |
| `demora.py` | Veh·h de los autos que ya circulan y bus·h de cada recorrido |
| `duracion.py` | Horas sobre el tope de saturación, sin y con proyecto |

Cada indicador es un módulo con `CLAVE` y `calcular(contexto)`, registrado en `INDICADORES` de `__init__.py`.
