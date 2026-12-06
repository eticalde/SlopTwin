"""Lo que el modelo necesita de una zona del gemelo, leído del `zona.json` que está junto a su red.

La carpeta de cada zona sale de `apps/front/public/data/areas.json`. Las rutas de `zona.json` son relativas a la
raíz del repositorio; `paraderos` y `buses`, si faltan, son `stops.json` y `buses.json` de la carpeta de la zona.
"""

import json
from dataclasses import dataclass
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]
DATA_FRONT = RAIZ / "apps" / "front" / "public" / "data"
INDICE_AREAS = DATA_FRONT / "areas.json"
ARCHIVO_ZONA = "zona.json"
ARCHIVO_RED = "network.json"
ARCHIVO_PARADEROS = "stops.json"
ARCHIVO_BUSES = "buses.json"
ZONA_POR_DEFECTO = "conchali"
# Funciones del modelo que dependen de datos opcionales de la zona, y los campos de zona.json que necesitan.
BIENESTAR = "bienestar"
GRILLA = "grilla"
FUNCION_A_CAMPOS = {BIENESTAR: ("limite", "mapa_base", "poblacion"), GRILLA: ("limite",)}


@dataclass(frozen=True)
class Zona:
    """Una zona del gemelo: su red, su país y los datos opcionales que habilitan funciones del modelo."""

    id: str
    nombre: str
    pais: str
    red: Path
    paraderos: Path
    buses: Path
    limite: Path | None
    mapa_base: Path | None
    poblacion: int | None
    fuente_poblacion: str | None

    def faltan(self, funcion):
        """Datos de la zona que le faltan a una función opcional del modelo.

        Args:
            funcion: una clave de `FUNCION_A_CAMPOS`.

        Returns:
            Lista de lo que falta: el campo de zona.json si no viene, o la ruta si viene y el archivo no existe.
            Vacía si la función puede usarse.
        """
        faltantes = []
        for campo in FUNCION_A_CAMPOS[funcion]:
            valor = getattr(self, campo)
            if valor is None:
                faltantes.append(f"«{campo}» en {ARCHIVO_ZONA}")
            elif isinstance(valor, Path) and not valor.exists():
                faltantes.append(str(valor.relative_to(RAIZ)))
        return faltantes


def _ruta(valor):
    return RAIZ / valor if valor else None


def cargar_zona(zona_id):
    """Lee la configuración de una zona.

    Args:
        zona_id: id de la zona en areas.json, por ejemplo "conchali" o "santa-lucia".

    Returns:
        La `Zona`. Lanza ValueError si la zona no existe o no trae su zona.json.
    """
    areas = {a["id"]: a for a in json.loads(INDICE_AREAS.read_text())["areas"]}
    if zona_id not in areas:
        raise ValueError(f"No existe la zona «{zona_id}»; las zonas son: {', '.join(areas)}")
    carpeta = DATA_FRONT / areas[zona_id]["path"]
    ruta_zona = carpeta / ARCHIVO_ZONA
    if not ruta_zona.exists():
        raise ValueError(f"La zona «{zona_id}» no tiene {ruta_zona.relative_to(RAIZ)}")
    datos = json.loads(ruta_zona.read_text())
    poblacion = datos.get("poblacion") or {}
    return Zona(
        id=datos["id"],
        nombre=datos["nombre"],
        pais=datos["pais"],
        red=carpeta / ARCHIVO_RED,
        paraderos=_ruta(datos.get("paraderos")) or carpeta / ARCHIVO_PARADEROS,
        buses=_ruta(datos.get("buses")) or carpeta / ARCHIVO_BUSES,
        limite=_ruta(datos.get("limite")),
        mapa_base=_ruta(datos.get("mapa_base")),
        poblacion=poblacion.get("habitantes"),
        fuente_poblacion=poblacion.get("fuente"),
    )
