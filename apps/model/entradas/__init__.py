"""Entradas opcionales: archivos de la zona que mejoran la red de hoy cuando existen y que el modelo no necesita.

Cada entrada es un módulo con:

- `CLAVE`: su nombre en la respuesta.
- `ARCHIVO`: el nombre del archivo en el directorio de datos de la zona (junto a `network.json`).
- `cargar(ruta)`: los datos del archivo, o None si no está o no tiene la forma esperada. No lanza errores por un archivo
  que falta.
- `fuente(datos)`: de dónde salen los datos y qué cambian, en una frase para `supuestos`.

y, solo si la necesita, alguna de estas funciones, que el modelo llama en puntos fijos:

- `ajustar_capacidad(red, datos)`: al leer la red, antes de calcular la situación de hoy. Cambia `factor_capacidad` o
  `pistas` de los tramos y devuelve los índices de los tramos que cambió.
- `ajustar_demanda_base(red, datos)`: en el mismo momento, después de `ajustar_capacidad`. Cambia `demanda_base` (ya
  crecida hasta `red.horizonte`) y devuelve los índices de los tramos que cambió.
- `crecimiento(datos)`: tasa anual de crecimiento del tránsito de hoy hasta el horizonte, en vez de la del perfil del
  país.

Para agregar una entrada, crea su módulo y súmalo a ENTRADAS.
"""

from pathlib import Path

from . import crecimiento, transito

ENTRADAS = (transito, crecimiento)


def cargar_entradas(directorio):
    """Lee las entradas registradas que tienen archivo en el directorio.

    Args:
        directorio: directorio de datos de la zona.

    Returns:
        Lista de `(módulo, datos)` de las entradas que se pudieron leer, en el orden de ENTRADAS.
    """
    leidas = []
    for entrada in ENTRADAS:
        datos = entrada.cargar(Path(directorio) / entrada.ARCHIVO)
        if datos is not None:
            leidas.append((entrada, datos))
    return leidas


def ajustar_red(red, entradas):
    """Aplica a la red los ajustes de capacidad y luego los de demanda de hoy de las entradas leídas.

    Args:
        red: la red, con sus tramos ya leídos y antes de calcular la situación de hoy.
        entradas: lo que devuelve `cargar_entradas`.

    Returns:
        Los índices de los tramos que cambiaron.
    """
    cambiados = set()
    for gancho in ("ajustar_capacidad", "ajustar_demanda_base"):
        for entrada, datos in entradas:
            if hasattr(entrada, gancho):
                cambiados |= getattr(entrada, gancho)(red, datos)
    return cambiados


def tasa_crecimiento(entradas, por_defecto):
    """Tasa anual de crecimiento del tránsito: la de la primera entrada que la da, o la del perfil del país.

    Args:
        entradas: lo que devuelve `cargar_entradas`.
        por_defecto: la tasa del perfil del país.

    Returns:
        La tasa anual como fracción (0,04 es 4 % al año).
    """
    for entrada, datos in entradas:
        if hasattr(entrada, "crecimiento"):
            return entrada.crecimiento(datos)
    return por_defecto


def resumen(entradas, directorio):
    """Las entradas usadas, para la respuesta.

    Args:
        entradas: lo que devuelve `cargar_entradas`.
        directorio: directorio de datos de la zona.

    Returns:
        Por cada entrada usada, `{clave, archivo, fuente}`.
    """
    return [
        {"clave": entrada.CLAVE, "archivo": str(Path(directorio) / entrada.ARCHIVO), "fuente": entrada.fuente(datos)}
        for entrada, datos in entradas
    ]


__all__ = ["ENTRADAS", "ajustar_red", "cargar_entradas", "resumen", "tasa_crecimiento"]
