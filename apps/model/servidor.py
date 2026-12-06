import argparse
import functools
import json
from collections import OrderedDict
import math
import multiprocessing
import os
import threading
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs

from bienestar import Bienestar
from entradas import cargar_entradas, resumen as resumen_entradas, tasa_crecimiento
from indicadores import Contexto, calcular_movilidad, cargar_factor_bus, emparejar_recorridos
from indicadores.desvio_local import reparto_por_clase
from metricas import (
    BANDA_LIMITE,
    CUOTA_PROYECTO_MIN,
    CUOTA_TRAMO_DOMINANTE,
    PROYECTO_CHICO_VEH_H,
    area_influencia,
    categoria_imiv,
    metricas,
    metricas_periodo,
)
from mitigar import mitigar
from normativa import cargar_perfil
from red import ANO_BASE, PERDIDO_CICLO_S, Red, distancia_m, factor_horizonte
from simular import CICLO_SEMAFORO_NUEVO_S, SATURACION_MAX_DESVIO, Escenario
from tasas_ds30 import tasa_critica
from zona import BIENESTAR, ZONA_POR_DEFECTO, cargar_zona

AQUI = Path(__file__).parent
SIN_ACCESO = {"motorway", "motorway_link", "trunk_link"}
# Supuesto: el acceso por defecto es la calle terciaria o mayor más cercana a menos de RADIO_ACCESO_M; si no hay, la calle con nombre más cercana.
CLASES_ACCESO_PRINCIPAL = {"trunk", "primary", "secondary", "tertiary"}
RADIO_ACCESO_M = 350
ESCALAS_BARRIDO = (0.25, 0.5, 0.75, 1.0, 1.25, 1.5)
ACCESOS_BARRIDO = 3
# Optimizador. Fuentes en docs/NORMATIVA_ESTACIONAMIENTOS.md.
NIVELES_ESTAC = 4  # niveles entre lo que se quiere construir y el mínimo legal
UTIL_SOBRE_CONSTRUIDA = 0.8  # supuesto: el mínimo del PRMS se calcula sobre superficie útil
ELASTICIDAD_ESTAC = 0.2  # viajes en auto frente a cupos; literatura 0,1 a 0,3 (Litman, Shoup)
# Razón entre estacionamientos y su referencia dentro de la cual cambian los viajes en auto; fuera de ella el factor queda fijo.
RAZON_ESTAC_MIN = 0.25
RAZON_ESTAC_MAX = 1.2
PCT_SEMAFORO_NUEVO = 15
# Obras marcadas en el mapa que acepta un pedido.
MAX_SEMAFOROS_DIBUJADOS = 12
MAX_CALLES_DIBUJADAS = 6
MAX_CIERRES_DIBUJADOS = 6
MAX_PUNTOS_CALLE = 60
REDES_EN_MEMORIA = 8
# Años de horizonte que acepta el pedido, contados desde ANO_BASE.
HORIZONTE_MAX_ANOS = 30
TIPO_APROBADO_POR_DEFECTO = "mall"
CAMPOS_NUMERICOS_APROBADO = ("lon", "lat", "veh_h_punta")
MODELO = None


def plano(poligono):
    """Coordenadas en metros alrededor del primer vértice."""
    lon0, lat0 = poligono[0]
    kx = 111_320 * math.cos(math.radians(lat0))
    puntos = [((lon - lon0) * kx, (lat - lat0) * 110_540) for lon, lat in poligono]
    return puntos, lon0, lat0, kx


def area_y_centroide(poligono):
    puntos, lon0, lat0, kx = plano(poligono)
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(puntos, puntos[1:] + puntos[:1]):
        cruz = x0 * y1 - x1 * y0
        a += cruz
        cx += (x0 + x1) * cruz
        cy += (y0 + y1) * cruz
    a /= 2
    if abs(a) < 1:
        x = sum(p[0] for p in puntos) / len(puntos)
        y = sum(p[1] for p in puntos) / len(puntos)
    else:
        x, y = cx / (6 * a), cy / (6 * a)
    return abs(a), (lon0 + x / kx, lat0 + y / 110_540)


def calles_cercanas(red, sitio, radio_m=RADIO_ACCESO_M, maximo=6):
    """Calles con nombre por donde puede entrar un auto, con el acceso por defecto primero.

    Args:
        red: la red del modelo.
        sitio: (lon, lat) del centro del terreno.
        radio_m: distancia máxima del terreno a la calle.
        maximo: cuántas calles devolver.

    Returns:
        Nombres de calles: primero la colectora o arterial más cercana, si hay, y luego las demás de la más cercana a la
        más lejana.
    """
    distancia = {}
    distancia_principal = {}
    for tramo in red.tramos:
        if not tramo.nombre or tramo.cls in SIN_ACCESO:
            continue
        d = min(distancia_m(p, sitio) for p in tramo.puntos)
        if d <= radio_m and d < distancia.get(tramo.nombre, math.inf):
            distancia[tramo.nombre] = d
        if d <= radio_m and tramo.cls in CLASES_ACCESO_PRINCIPAL and d < distancia_principal.get(tramo.nombre, math.inf):
            distancia_principal[tramo.nombre] = d
    calles = sorted(distancia, key=distancia.get)
    if distancia_principal:
        principal = min(distancia_principal, key=distancia_principal.get)
        calles = [principal] + [c for c in calles if c != principal]
    return calles[:maximo]


def indicadores_situacion(metricas_de_periodo):
    """Resume las métricas de un período en el costo social y los tramos que no cumplen el criterio del 85 %.

    Args:
        metricas_de_periodo: métricas de un período, como las devuelve `metricas_periodo`.

    Returns:
        `costo_social_delta_pct` y `tramos_sobre_85`.
    """
    return {
        "costo_social_delta_pct": metricas_de_periodo["costo_social_delta_pct"],
        "tramos_sobre_85": len(metricas_de_periodo["arcos_sobre_85"]),
    }


def leer_horizonte(pedido):
    """Año de horizonte del pedido; sin `horizonte`, el año base.

    Args:
        pedido: cuerpo de `/api/proyecto`.

    Returns:
        El año como entero. Lanza ValueError si no es un año entre ANO_BASE y ANO_BASE + HORIZONTE_MAX_ANOS.
    """
    horizonte = pedido.get("horizonte", ANO_BASE)
    if isinstance(horizonte, bool) or not isinstance(horizonte, int) or not ANO_BASE <= horizonte <= ANO_BASE + HORIZONTE_MAX_ANOS:
        raise ValueError(f"horizonte debe ser un año entre {ANO_BASE} y {ANO_BASE + HORIZONTE_MAX_ANOS}")
    return horizonte


def es_numero(valor):
    """Si el valor es un número finito y no un booleano."""
    return not isinstance(valor, bool) and isinstance(valor, (int, float)) and math.isfinite(valor)


def validar_trazado(obra, nombre):
    """Revisa que una obra dibujada traiga un id y un trazado de 2 a MAX_PUNTOS_CALLE pares lon, lat.

    Args:
        obra: la calle o el cierre tal como viene en `obras_dibujadas`.
        nombre: cómo se llama la obra en el mensaje de error.

    Returns:
        `{"id", "puntos"}`. Lanza ValueError si no tiene esa forma.
    """
    puntos = obra.get("puntos") if isinstance(obra, dict) else None
    if not isinstance(puntos, list) or not isinstance(obra.get("id"), str) or not 2 <= len(puntos) <= MAX_PUNTOS_CALLE:
        raise ValueError(f"{nombre} necesita un id y su trazado")
    if any(not isinstance(p, list) or len(p) != 2 or not es_numero(p[0]) or not es_numero(p[1]) for p in puntos):
        raise ValueError(f"El trazado de {nombre.lower()} son pares lon, lat")
    return {"id": obra["id"], "puntos": puntos}


def validar_situacion_base(aprobados):
    """Revisa que la situación base sea una lista de proyectos con coordenadas y flujo numéricos.

    Args:
        aprobados: valor de `situacion_base` en el pedido.

    Returns:
        Nada. Lanza ValueError si el valor no tiene esa forma.
    """
    if not isinstance(aprobados, list):
        raise ValueError("situacion_base debe ser una lista de proyectos")
    for aprobado in aprobados:
        if not isinstance(aprobado, dict):
            raise ValueError("Cada proyecto de situacion_base debe ser un objeto")
        for campo in CAMPOS_NUMERICOS_APROBADO:
            valor = aprobado.get(campo)
            if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor):
                raise ValueError(f"situacion_base: «{campo}» debe ser un número")


def validar_accesos(marcados):
    """Revisa la entrada y la salida de autos marcadas en el terreno.

    Args:
        marcados: valor de `accesos_marcados` en el pedido, o None.

    Returns:
        `{"entrada": {"lon", "lat"}, "salida": {"lon", "lat"}}` con los lados que vengan. Lanza ValueError si el
        valor no tiene esa forma.
    """
    marcados = marcados or {}
    if not isinstance(marcados, dict):
        raise ValueError("accesos_marcados debe traer la entrada, la salida o las dos")
    numero = lambda v: not isinstance(v, bool) and isinstance(v, (int, float)) and math.isfinite(v)
    limpios = {}
    for lado in ("entrada", "salida"):
        p = marcados.get(lado)
        if p is None:
            continue
        if not isinstance(p, dict) or not numero(p.get("lon")) or not numero(p.get("lat")):
            raise ValueError(f"La {lado} marcada necesita lon y lat")
        limpios[lado] = {"lon": p["lon"], "lat": p["lat"]}
    return limpios


# Cache en memoria del optimizador: respuestas idénticas no se recalculan.
CACHE_OPTIMIZAR_MAX = 32
_CACHE_OPTIMIZAR = OrderedDict()
_CACHE_OPTIMIZAR_LOCK = threading.Lock()


def _canonico_optimizar(valor):
    if isinstance(valor, float):
        return round(valor, 6)
    if isinstance(valor, dict):
        return {k: _canonico_optimizar(v) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_canonico_optimizar(v) for v in valor]
    return valor


def _clave_optimizar(pedido):
    return json.dumps(_canonico_optimizar(pedido), sort_keys=True, separators=(",", ":"))


def _optimizar_cacheado(modelo, pedido, pool):
    clave = _clave_optimizar(pedido)
    with _CACHE_OPTIMIZAR_LOCK:
        cacheado = _CACHE_OPTIMIZAR.get(clave)
        if cacheado is not None:
            _CACHE_OPTIMIZAR.move_to_end(clave)
            return {**cacheado, "cache": True}
    respuesta = modelo.optimizar(pedido, pool)
    with _CACHE_OPTIMIZAR_LOCK:
        _CACHE_OPTIMIZAR[clave] = respuesta
        _CACHE_OPTIMIZAR.move_to_end(clave)
        while len(_CACHE_OPTIMIZAR) > CACHE_OPTIMIZAR_MAX:
            _CACHE_OPTIMIZAR.popitem(last=False)
    return respuesta


class Modelo:
    def __init__(self, zona, ruta_tipologias, ruta_red=None, dir_entradas=None):
        """Carga la red de la zona, las reglas de su país y los datos opcionales que traiga.

        Args:
            zona: la `Zona` que se simula.
            ruta_tipologias: catálogo de tipos de proyecto.
            ruta_red: network.json que reemplaza al de la zona, o None.
            dir_entradas: directorio de las entradas opcionales; sin él, el de `network.json`.

        Returns:
            Nada. Lanza ValueError si el país de la zona no tiene un perfil de normativa completo.
        """
        inicio = time.time()
        self.zona = zona
        self.perfil = cargar_perfil(zona.pais)
        ruta_red = Path(ruta_red or zona.red)
        self.ruta_red = ruta_red
        self.dir_entradas = Path(dir_entradas or ruta_red.parent)
        self.entradas = cargar_entradas(self.dir_entradas)
        self.tasa_crecimiento = tasa_crecimiento(self.entradas, self.perfil.crecimiento_horizonte.tasa_anual)
        self.red = Red(ruta_red, entradas=self.entradas)
        meta_path = ruta_red.with_name("meta.json")
        meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        self.transito_sintetico = meta.get("synthetic_traffic", True)
        tipologias = json.loads(Path(ruta_tipologias).read_text())
        self.catalogo = {**tipologias, "criterios": self.perfil.criterios, "periodos": self.perfil.periodos}
        for tipo in self.catalogo["tipos"]:
            if "ds30" in tipo:
                tipo["tasa_veh_h_100m2"], tipo["ds30"]["periodo_critico"] = tasa_critica(tipo["ds30"], self.perfil.tablas_tasas)
        self.tipos = {t["id"]: t for t in self.catalogo["tipos"]}
        ruta_agente = Path(__file__).resolve().parents[1] / "agent" / "permisos.json"
        self.permisos_agente = json.loads(ruta_agente.read_text()) if ruta_agente.exists() else {}
        centro = self.red.nodos[0]
        self.base = Escenario(self.red, {"sitio": {"lon": centro[0], "lat": centro[1]}}, {"intervenciones": []})
        self.horizonte_a_red = {ANO_BASE: (self.red, self.base)}
        self.horizonte_lock = threading.Lock()
        self.series_base_json = None
        self.sin_bienestar = zona.faltan(BIENESTAR)
        self.bienestar = None
        if not self.sin_bienestar:
            self.bienestar = Bienestar(
                zona.mapa_base, zona.limite, zona.paraderos, zona.poblacion, zona.fuente_poblacion, self.perfil.valor_tiempo
            )
        self.recorridos = emparejar_recorridos(self.red, zona.buses)
        self.factor_bus = cargar_factor_bus(zona.factor_bus)
        self.redes = {}
        self.redes_lock = threading.Lock()
        usadas = ", ".join(entrada.ARCHIVO for entrada, _ in self.entradas) or "ninguna"
        print(f"Modelo listo en {time.time() - inicio:.1f} s: {zona.nombre} ({zona.pais}), {len(self.red.tramos)} tramos; entradas opcionales: {usadas}")
        if self.sin_bienestar:
            print(f"Sin {BIENESTAR}: falta {', '.join(self.sin_bienestar)}")

    def preparar(self, pedido):
        """Lee el pedido y completa con valores del terreno y del tipo lo que no venga."""
        tipo = self.tipos[pedido["tipo"]]
        poligono = pedido["poligono"]
        if len(poligono) < 3:
            raise ValueError("El terreno necesita al menos tres vértices")
        terreno_m2, sitio = area_y_centroide(poligono)
        pedidas = pedido.get("caracteristicas", {})
        superficie = pedidas.get("superficie_m2")
        if superficie is None:
            superficie = max(100, round(terreno_m2 * tipo["constructibilidad"], -2)) if tipo["constructibilidad"] else 0
        area_verde = (pedidas.get("area_verde_m2") or round(terreno_m2)) if tipo["id"] == "parque" else 0
        promotor = pedido.get("promotor") if pedido.get("promotor") in tipo["promotor"] else tipo["promotor"][0]
        referencia = round(superficie * tipo["estacionamientos_por_100m2"] / 100)
        estacionamientos = pedidas.get("estacionamientos", referencia)
        calles = calles_cercanas(self.red, sitio)
        if not calles:
            raise ValueError("No hay calles cerca del terreno")
        acceso = pedidas.get("acceso") if pedidas.get("acceso") in calles else calles[0]
        factor_auto = factor_estacionamientos(estacionamientos, referencia)
        return {
            "tipo": tipo,
            "promotor": promotor,
            "poligono": poligono,
            "area_verde": area_verde,
            "sitio": sitio,
            "terreno_m2": terreno_m2,
            "superficie": superficie,
            "referencia": referencia,
            "estacionamientos": estacionamientos,
            "calles": calles,
            "acceso": acceso,
            "factor_auto": factor_auto,
            "obras": self.validar_obras(pedidas.get("obras", [])),
        }

    def intervenciones(self, tipo, superficie, factor_auto, acceso, marcados=None):
        generador = {
            "tipo": "generador",
            "superficie_m2": superficie,
            "tasa_veh_h_100m2": tipo["tasa_veh_h_100m2"],
            "perfil": tipo["perfil"],
            "accesos": [{"calle": acceso, "excluir_cls": sorted(SIN_ACCESO)}],
        }
        if "cuota_entrada" in tipo:
            generador["cuota_entrada"] = tipo["cuota_entrada"]
        generador.update(marcados or {})
        return [generador, {"tipo": "reparto_modal", "factor_auto": round(factor_auto, 3)}]

    def validar_obras(self, obras):
        """Revisa las obras que vienen del front: semáforos, pistas y cierres sobre tramos que existen.

        Args:
            obras: valor de `caracteristicas.obras` en el pedido.

        Returns:
            Las mismas obras. Lanza ValueError si alguna no está permitida o está fuera de rango.
        """
        for obra in obras:
            if obra.get("tipo") not in ("editar_semaforo", "editar_tramo", "cerrar_tramo"):
                raise ValueError(f"Obra no permitida: {obra.get('tipo')}")
            if any(t not in self.red.por_id for t in obra.get("tramos", [])):
                raise ValueError("Una obra apunta a un tramo que no existe")
            if obra["tipo"] == "cerrar_tramo" and not obra.get("tramos"):
                raise ValueError("Un cierre necesita la lista de tramos")
            if not -50 <= obra.get("capacidad_pct", 0) <= 50 or obra.get("pistas", 0) not in (0, 1):
                raise ValueError("Obra fuera de rango")
        return obras

    def validar_dibujadas(self, dibujadas):
        """Revisa las obras marcadas en el mapa: semáforos por su punto, calles nuevas y cierres por su trazado.

        Args:
            dibujadas: valor de `obras_dibujadas` en el pedido, o None.

        Returns:
            `{"semaforos": [{"id", "lon", "lat"}], "calles": [{"id", "puntos"}], "cierres": [{"id", "puntos"}]}`.
            Lanza ValueError si no tiene esa forma.
        """
        dibujadas = dibujadas or {}
        if not isinstance(dibujadas, dict):
            raise ValueError("obras_dibujadas debe traer listas de semáforos, calles y cierres")
        semaforos, calles, cierres = (dibujadas.get(k, []) for k in ("semaforos", "calles", "cierres"))
        if not all(isinstance(lista, list) for lista in (semaforos, calles, cierres)):
            raise ValueError("obras_dibujadas debe traer listas de semáforos, calles y cierres")
        if len(semaforos) > MAX_SEMAFOROS_DIBUJADOS or len(calles) > MAX_CALLES_DIBUJADAS or len(cierres) > MAX_CIERRES_DIBUJADOS:
            raise ValueError("Demasiadas obras marcadas en el mapa")
        limpios = []
        for semaforo in semaforos:
            if not isinstance(semaforo, dict) or not es_numero(semaforo.get("lon")) or not es_numero(semaforo.get("lat")):
                raise ValueError("Un semáforo marcado necesita lon y lat")
            limpios.append({"id": str(semaforo.get("id", len(limpios))), "lon": semaforo["lon"], "lat": semaforo["lat"]})
        limpias = []
        for calle in calles:
            limpia = validar_trazado(calle, "Una calle marcada")
            if f"{limpia['id']}-fwd" in self.red.por_id or any(c["id"] == limpia["id"] for c in limpias):
                raise ValueError("El id de una calle marcada ya está en uso")
            limpias.append(limpia)
        return {"semaforos": limpios, "calles": limpias, "cierres": [validar_trazado(c, "Un cierre marcado") for c in cierres]}

    def series_base(self):
        """Series de la red sin proyecto para que el mapa dibuje los autos de los tramos que el proyecto no cambia.

        Returns:
            `area`, `bin_s` y `segments`: por id de tramo, su `demand`, `capacity` y `queue_veh`, como en el overlay
            de `/api/proyecto`.
        """
        if self.series_base_json is None:
            base = self.base
            self.series_base_json = {
                "area": self.zona.id,
                "bin_s": self.red.bin_s,
                "segments": {t.id: base.series_cola(i) for i, t in enumerate(self.red.tramos)},
            }
        return self.series_base_json

    def red_en(self, horizonte):
        """Red y simulación sin proyecto con la demanda crecida hasta el año de horizonte; se arman una vez por año.

        Args:
            horizonte: año de evaluación.

        Returns:
            La red y el escenario sin proyecto de ese año.
        """
        with self.horizonte_lock:
            if horizonte not in self.horizonte_a_red:
                red = Red(self.ruta_red, factor_horizonte(horizonte, self.tasa_crecimiento), self.entradas, horizonte)
                centro = red.nodos[0]
                base = Escenario(red, {"sitio": {"lon": centro[0], "lat": centro[1]}}, {"intervenciones": []})
                self.horizonte_a_red[horizonte] = (red, base)
        return self.horizonte_a_red[horizonte]

    def red_con(self, calles, horizonte=ANO_BASE):
        """Red y situación sin proyecto del año de horizonte con las calles nuevas del proyecto.

        Args:
            calles: calles nuevas validadas por `validar_dibujadas`.
            horizonte: año de evaluación.

        Returns:
            La red y el escenario sin proyecto; sin calles, los de ese año. Guarda las últimas REDES_EN_MEMORIA
            combinaciones.
        """
        red, base = self.red_en(horizonte)
        if not calles:
            return red, base
        clave = (horizonte, json.dumps(calles, sort_keys=True))
        with self.redes_lock:
            if clave not in self.redes:
                nueva = red.con_calles(calles)
                centro = nueva.nodos[0]
                if len(self.redes) >= REDES_EN_MEMORIA:
                    self.redes.pop(next(iter(self.redes)))
                self.redes[clave] = (nueva, Escenario(nueva, {"sitio": {"lon": centro[0], "lat": centro[1]}}, {"intervenciones": []}))
            return self.redes[clave]

    def _spec(self, tipo, sitio, punta):
        """Arma la especificación del escenario del proyecto."""
        return {
            "sitio": {"lon": sitio[0], "lat": sitio[1]},
            "periodos": {p: self.catalogo["periodos"][p] for p in tipo["periodos"]},
            "criterios": self.catalogo["criterios"],
            "area_influencia_m": 1500,
            "umbral_veh_h": max(5, min(30, punta * 0.1)),
        }

    def spec_y_area(self, tipo_id, sitio, superficie, factor_auto, acceso):
        """Arma la especificación y el área de influencia del proyecto sin correr métricas; el escenario se descarta.

        Args:
            tipo_id: id del tipo de proyecto.
            sitio: (lon, lat) del terreno.
            superficie: superficie construida en m².
            factor_auto: factor de autos frente a referencia.
            acceso: calle de acceso.

        Returns:
            `(spec, area)`: la especificación del escenario y los tramos del área de influencia.
        """
        tipo = self.tipos[tipo_id]
        punta = superficie / 100 * tipo["tasa_veh_h_100m2"] * factor_auto
        spec = self._spec(tipo, sitio, punta)
        intervenciones = self.intervenciones(tipo, superficie, factor_auto, acceso)
        esc = Escenario(self.red, spec, {"intervenciones": intervenciones})
        area = area_influencia(self.red, spec, [esc])
        return spec, area

    def simular(self, tipo_id, sitio, superficie, factor_auto, acceso, obras=(), horizonte=ANO_BASE, red=None, base=None, marcados=None):
        tipo = self.tipos[tipo_id]
        if red is None:
            red, base = self.red_en(horizonte)
        punta = superficie / 100 * tipo["tasa_veh_h_100m2"] * factor_auto
        spec = self._spec(tipo, sitio, punta)
        intervenciones = self.intervenciones(tipo, superficie, factor_auto, acceso, marcados) + list(obras)
        esc = Escenario(red, spec, {"intervenciones": intervenciones})
        area = area_influencia(red, spec, [esc])
        resumen = metricas(red, spec, base, esc, area)
        return spec, intervenciones, esc, area, resumen

    def punto(self, tipo_id, sitio, superficie, factor_auto, acceso):
        """Resumen corto de una combinación, para el barrido."""
        _, _, esc, _, resumen = self.simular(tipo_id, sitio, superficie, factor_auto, acceso)
        periodos = resumen["periodos"].values()
        resultado = {
            "acceso": acceso,
            "superficie_m2": superficie,
            "viajes_auto_punta": resumen["viajes_auto_punta"],
            "costo_social_max": max(p["costo_social_delta_pct"] for p in periodos),
            "tramos_sobre_tope": max(len(p["arcos_sobre_85"]) for p in periodos),
            "tramos_nuevos": max(sum(f["tipo"] == "nuevo" for f in p["arcos_sobre_85"]) for p in periodos),
            "pct_local_max": max(p["pct_local"] for p in periodos),
            "reparto_pct": reparto_por_clase(self.red, esc),
            "cumple": resumen["cumple"],
        }
        return resultado

    def generador_aprobado(self, aprobado):
        """Arma el generador de un proyecto aprobado, con acceso por la calle con nombre más cercana que no sea autopista.

        Args:
            aprobado: proyecto de la situación base, con `id`, `nombre`, `lon`, `lat`, `veh_h_punta` y `tipo`.

        Returns:
            La intervención `generador` y el nombre de la calle de acceso.
        """
        sitio = (aprobado["lon"], aprobado["lat"])
        calles = calles_cercanas(self.red, sitio)
        if not calles:
            raise ValueError(f"No hay calles cerca de «{aprobado['nombre']}»")
        tipo = self.tipos.get(aprobado["tipo"], self.tipos[TIPO_APROBADO_POR_DEFECTO])
        generador = {
            "tipo": "generador",
            "sitio": {"lon": sitio[0], "lat": sitio[1]},
            "veh_h_punta": aprobado["veh_h_punta"],
            "perfil": tipo["perfil"],
            "accesos": [{"calle": calles[0], "excluir_cls": sorted(SIN_ACCESO)}],
        }
        if "cuota_entrada" in tipo:
            generador["cuota_entrada"] = tipo["cuota_entrada"]
        return generador, calles[0]

    def situacion_base(self, aprobados, spec, intervenciones, area, resumen, red, hoy):
        """Compara el proyecto dibujado con la red de hoy y con la situación base, que suma los proyectos aprobados.

        Usa el área de influencia y los períodos del proyecto dibujado en las tres comparaciones.

        Args:
            aprobados: proyectos aprobados de la situación base.
            spec: especificación del escenario del proyecto dibujado.
            intervenciones: intervenciones del proyecto dibujado.
            area: tramos del área de influencia del proyecto dibujado.
            resumen: métricas del proyecto dibujado sobre la red de hoy.
            red: red sobre la que se simuló, con las calles nuevas del proyecto si las tiene.
            hoy: situación sin proyecto de esa red.

        Returns:
            Los proyectos aprobados con su acceso y, por período, los indicadores de `solo_proyecto`
            (proyecto sobre hoy), `sobre_base` (proyecto sobre la base) y `acumulado` (base y proyecto sobre hoy).
        """
        generadores, proyectos = [], []
        for aprobado in aprobados:
            generador, acceso = self.generador_aprobado(aprobado)
            generadores.append(generador)
            proyectos.append({"id": aprobado["id"], "nombre": aprobado["nombre"], "veh_h_punta": aprobado["veh_h_punta"], "acceso": acceso})
        base = Escenario(red, spec, {"intervenciones": generadores})
        acumulado = Escenario(red, spec, {"intervenciones": intervenciones}, sobre=base)
        periodos = {}
        for periodo, horas in spec["periodos"].items():
            periodos[periodo] = {
                "solo_proyecto": indicadores_situacion(resumen["periodos"][periodo]),
                "sobre_base": indicadores_situacion(metricas_periodo(red, base, acumulado, area, horas, spec["criterios"])),
                "acumulado": indicadores_situacion(metricas_periodo(red, hoy, acumulado, area, horas, spec["criterios"])),
            }
        return {"proyectos": proyectos, "periodos": periodos}

    def proyecto(self, pedido):
        inicio = time.time()
        datos = self.preparar(pedido)
        if pedido.get("situacion_base"):
            validar_situacion_base(pedido["situacion_base"])
        tipo = datos["tipo"]
        horizonte = leer_horizonte(pedido)
        dibujadas = self.validar_dibujadas(pedido.get("obras_dibujadas"))
        marcados = validar_accesos(pedido.get("accesos_marcados"))
        red, hoy = self.red_con(dibujadas["calles"], horizonte)
        semaforos = [
            {"tipo": "editar_semaforo", "id": s["id"], "punto": s, "motivo": "Semáforo nuevo marcado en el mapa"} for s in dibujadas["semaforos"]
        ]
        cierres = [{"tipo": "cerrar_tramo", "id": c["id"], "puntos": c["puntos"], "motivo": "Cierre marcado en el mapa"} for c in dibujadas["cierres"]]
        obras = list(datos["obras"]) + cierres + semaforos
        spec, intervenciones, esc, area, resumen = self.simular(
            tipo["id"], datos["sitio"], datos["superficie"], datos["factor_auto"], datos["acceso"], obras, horizonte, red, hoy, marcados
        )
        puertas = efecto_accesos(red, hoy, esc, spec["periodos"]) if marcados else None
        entrada = puertas["entrada"] if puertas else None
        kpis = [{"id": k, **self.catalogo["kpis"][k]} for k in tipo["kpis"]]
        permisos = []
        dueños = [("comun", p) for p in self.catalogo["permisos_comunes"]] + [(tipo["id"], p) for p in tipo["permisos"]]
        for dueño, permiso in dueños:
            permiso = {**permiso, **self.permisos_agente.get(f"{dueño}|{permiso['nombre']}", {})}
            estudio = self.perfil.estudio
            if permiso["nombre"] == estudio:
                permiso["resultado"] = f"{estudio} {resumen['categoria_imiv']}" if resumen["viajes_auto_punta"] >= 20 else f"No requiere {estudio}"
            permisos.append(permiso)
        supuestos = [
            nota_viajes(tipo, self.perfil.norma_tasas),
            "El tránsito de hoy es sintético y sale muy saturado en la punta de la tarde."
            if self.transito_sintetico
            else "El tránsito de hoy sale de conteos de estudios de impacto vial aprobados; las calles sin conteo, calibradas con ellos por tipo de calle.",
        ]
        if horizonte != ANO_BASE:
            supuestos.append(
                f"Evaluado en {horizonte}: el tránsito de hoy ({ANO_BASE}) crece {cifra(round(self.tasa_crecimiento * 100, 1))} % al año, "
                f"× {factor_horizonte(horizonte, self.tasa_crecimiento):.3f}; los viajes del proyecto no cambian."
            )
        if tipo["constructibilidad"]:
            supuestos[1:1] = [
                f"Superficie construida inicial = terreno × {cifra(tipo['constructibilidad'])}.",
                f"Con {cifra(datos['estacionamientos'])} estacionamientos, frente a {cifra(datos['referencia'])} de referencia, los viajes en auto quedan al {round(datos['factor_auto'] * 100)} %.",
            ]
        else:
            supuestos.insert(1, f"Área verde de {cifra(datos['area_verde'])} m² y {cifra(datos['superficie'])} m² de edificaciones complementarias.")
        contexto = Contexto(
            red=red,
            base=hoy,
            esc=esc,
            periodos=spec["periodos"],
            criterios=spec["criterios"],
            recorridos=self.recorridos,
            valor_tiempo=self.perfil.valor_tiempo,
            factor_bus=self.factor_bus,
        )
        movilidad = calcular_movilidad(contexto)
        if datos["obras"]:
            supuestos.append("Incluye las obras de la opción elegida en «Cómo hacer que cumpla»: " + "; ".join(o.get("motivo", o["tipo"]) for o in datos["obras"]) + ".")
        supuestos.extend(entrada.fuente(datos_entrada) for entrada, datos_entrada in self.entradas)
        supuestos.extend(supuestos_dibujadas(len(semaforos), len(dibujadas["calles"]), len(esc.cerrados)))
        if entrada:
            supuestos.append(supuesto_accesos(puertas))
        supuestos.extend(supuestos_criterios(self.catalogo["criterios"], resumen))
        bienestar = None
        if datos["promotor"] == "publico" and self.bienestar:
            veh_h = sum(p["veh_h_adicionales"] for p in resumen["periodos"].values())
            bienestar = self.bienestar.medir(datos["poligono"], datos["area_verde"], veh_h)
            supuestos.append(f"La población comunal sale del {self.zona.fuente_poblacion}; las áreas verdes y los edificios, de OpenStreetMap.")
        elif datos["promotor"] == "publico":
            supuestos.append(f"Sin indicadores de bienestar en {self.zona.nombre}: falta {', '.join(self.sin_bienestar)}.")
        respuesta = {
            "tipo": tipo["id"],
            "nombre": tipo["nombre"],
            "promotor": datos["promotor"],
            "sitio": spec["sitio"],
            "terreno_m2": round(datos["terreno_m2"]),
            "caracteristicas": {
                "superficie_m2": datos["superficie"],
                "estacionamientos": datos["estacionamientos"],
                "estacionamientos_referencia": datos["referencia"],
                "acceso": (entrada and entrada["calle"]) or datos["acceso"],
                "area_verde_m2": datos["area_verde"],
            },
            "calles_cercanas": datos["calles"],
            "periodos": spec["periodos"],
            "criterios": spec["criterios"],
            "horizonte": {
                "año": horizonte,
                "año_base": ANO_BASE,
                "crecimiento_anual_pct": round(self.tasa_crecimiento * 100, 1),
                "factor_demanda": round(factor_horizonte(horizonte, self.tasa_crecimiento), 3),
            },
            "metricas": resumen,
            "base_viajes": {
                "tasa_veh_h_100m2": tipo["tasa_veh_h_100m2"],
                "factor_auto": round(datos["factor_auto"], 3),
                "estacionamientos_rango": rango_estacionamientos(datos["referencia"]),
            },
            "accesos": puntos_de_acceso(red, esc),
            "area_influencia": [red.tramos[i].id for i in area],
            "permisos": permisos,
            "kpis": kpis,
            "supuestos": supuestos,
            "entradas": resumen_entradas(self.entradas, self.dir_entradas),
            "bienestar": bienestar,
            "movilidad": movilidad,
            "overlay": esc.overlay(),
            "segundos": round(time.time() - inicio, 2),
        }
        if semaforos or dibujadas["calles"] or esc.cerrados:
            respuesta["obras_dibujadas"] = {
                "semaforos": esc.semaforos_nuevos,
                "calles": uso_calles(red, esc, dibujadas["calles"]),
                "cierres": uso_cierres(red, esc),
            }
        if puertas:
            respuesta["accesos_marcados"] = puertas
        if pedido.get("situacion_base"):
            respuesta["situacion_base"] = self.situacion_base(pedido["situacion_base"], spec, intervenciones, area, resumen, red, hoy)
            respuesta["segundos"] = round(time.time() - inicio, 2)
        return respuesta

    def barrido(self, pedido, pool):
        """Simula el proyecto con varios tamaños y accesos, con la misma proporción de estacionamientos."""
        inicio = time.time()
        datos = self.preparar(pedido)
        accesos = [datos["acceso"]] + [c for c in datos["calles"] if c != datos["acceso"]]
        accesos = accesos[:ACCESOS_BARRIDO]
        superficies = sorted({max(100, round(datos["superficie"] * e, -2)) for e in ESCALAS_BARRIDO})
        tareas = [(datos["tipo"]["id"], datos["sitio"], s, datos["factor_auto"], a) for a in accesos for s in superficies]
        puntos = pool.map(_punto, tareas) if pool else [self.punto(*t) for t in tareas]
        respuesta = {
            "accesos": accesos,
            "superficies": superficies,
            "superficie_actual": datos["superficie"],
            "acceso_actual": datos["acceso"],
            "criterios": self.catalogo["criterios"],
            "puntos": puntos,
            "segundos": round(time.time() - inicio, 2),
        }
        return respuesta


    def minimo_estacionamientos(self, tipo, superficie):
        m2 = tipo.get("m2_util_por_estacionamiento_minimo")
        return max(3, round(superficie * UTIL_SOBRE_CONSTRUIDA / m2)) if m2 else None

    def costo_uf(self, medida):
        costos = self.perfil.costos_obras
        if medida.get("en") == "accesos":
            return costos["semaforo_nuevo"]
        if medida["obra"] == "reprogramacion":
            return costos["reprogramacion_tramo"] * len(medida["tramos"])
        metros = sum(self.red.tramos[self.red.por_id[t]].largo for t in medida["tramos"])
        return metros / 100 * costos["pista_100m" if medida["obra"] == "pista" else "ensanche_100m"]

    def candidato(self, tipo_id, sitio, superficie, estacionamientos, referencia, acceso, semaforo_nuevo, precomputado=None):
        """Simula acceso, estacionamientos y semáforo nuevo; si no cumple, le agrega obras con mitigar.py.

        Args:
            precomputado: `(spec, area)` del escenario sin proyecto, compartido entre las variantes de semáforo nuevo.
                Si no viene, se calcula con `spec_y_area`.
        """
        tipo = self.tipos[tipo_id]
        factor = factor_estacionamientos(estacionamientos, referencia)
        base = self.intervenciones(tipo, superficie, factor, acceso)
        if semaforo_nuevo:
            base.append({"tipo": "editar_semaforo", "en": "accesos", "capacidad_pct": PCT_SEMAFORO_NUEVO, "motivo": "Semáforo nuevo en el acceso"})
        spec, area = precomputado if precomputado is not None else self.spec_y_area(tipo_id, sitio, superficie, factor, acceso)
        final, _, historia = mitigar(self.red, spec, self.base, {"intervenciones": base}, area, ensanchar=True)
        resumen = historia[-1]["metricas"]
        medidas = final["intervenciones"][2:]
        periodos = resumen["periodos"].values()
        nombres = lambda ids: sorted({self.red.tramos[self.red.por_id[i]].nombre or "calle sin nombre" for i in ids})
        return {
            "acceso": acceso,
            "estacionamientos": estacionamientos,
            "semaforo_nuevo": semaforo_nuevo,
            "cumple": resumen["cumple"],
            "cumple_sin_obras": historia[0]["cumple"],
            "costo_uf": round(sum(self.costo_uf(m) for m in medidas)),
            "requiere_uoct": any(m["tipo"] == "editar_semaforo" for m in medidas),
            "costo_social_max": max(p["costo_social_delta_pct"] for p in periodos),
            "tramos_sobre_tope": max(len(p["arcos_sobre_85"]) for p in periodos),
            "medidas": [
                {"motivo": m["motivo"], "calles": [acceso] if m.get("en") == "accesos" else nombres(m["tramos"]), "uf": round(self.costo_uf(m))}
                for m in medidas
            ],
            "sin_medida": sorted({f["nombre"] or "calle sin nombre" for f in historia[-1].get("sin_medida", [])}),
            "obras": medidas,
        }

    def optimizar(self, pedido, pool):
        """Para cada nivel de estacionamientos, entre lo pedido y el mínimo legal, busca el acceso y las obras más baratas que cumplen."""
        inicio = time.time()
        datos = self.preparar(pedido)
        tipo, ref = datos["tipo"], datos["referencia"]
        minimo = self.minimo_estacionamientos(tipo, datos["superficie"])
        deseado = datos["estacionamientos"]
        piso = min(minimo, deseado) if minimo else deseado
        niveles = sorted({round(deseado - (deseado - piso) * k / (NIVELES_ESTAC - 1)) for k in range(NIVELES_ESTAC)}, reverse=True)
        accesos = [datos["acceso"]] + [c for c in datos["calles"] if c != datos["acceso"]]
        # El escenario sin proyecto no cambia con el semáforo nuevo: se calcula una vez por (nivel, acceso) y lo comparten las dos variantes.
        pares = [(e, a) for e in niveles for a in accesos]
        tareas_pre = [(tipo["id"], datos["sitio"], datos["superficie"], factor_estacionamientos(e, ref), a) for e, a in pares]
        pre_list = pool.map(_spec_y_area, tareas_pre, chunksize=1) if pool else [self.spec_y_area(*t) for t in tareas_pre]
        precomputados = dict(zip(pares, pre_list))
        # Wave 1: no-signal candidates, the only ones that can beat a free passing option.
        tareas_w1 = [(tipo["id"], datos["sitio"], datos["superficie"], e, ref, a, False, precomputados[(e, a)]) for e, a in pares]
        candidatos = pool.map(_candidato, tareas_w1, chunksize=1) if pool else [self.candidato(*t) for t in tareas_w1]
        # Wave 2: signal variants only for pairs whose no-signal candidate did not pass with 0 UF, and only for niveles that have no 0-UF passing candidate at all.
        w1 = dict(zip(pares, candidatos))
        niveles_con_libre = {e for e, a in pares if w1[(e, a)]["cumple"] and w1[(e, a)]["costo_uf"] == 0}
        tareas_w2 = [(tipo["id"], datos["sitio"], datos["superficie"], e, ref, a, True, precomputados[(e, a)]) for e, a in pares if e not in niveles_con_libre and not (w1[(e, a)]["cumple"] and w1[(e, a)]["costo_uf"] == 0)]
        candidatos += pool.map(_candidato, tareas_w2, chunksize=1) if pool else [self.candidato(*t) for t in tareas_w2]
        # Primero las que cumplen; si no, las que dejan menos tramos sobre el tope. Luego la más barata.
        orden = lambda c: (not c["cumple"], 0 if c["cumple"] else c["tramos_sobre_tope"], c["costo_uf"], c["costo_social_max"])
        candidatos.sort(key=orden)
        # Frontera: la opción más barata de cada nivel; el desarrollador elige cuántos estacionamientos cambia por UF.
        frontera = [next(c for c in candidatos if c["estacionamientos"] == e) for e in niveles]
        actual = next(c for c in candidatos if c["acceso"] == datos["acceso"] and c["estacionamientos"] == deseado and not c["semaforo_nuevo"])
        return {
            "tipo": tipo["nombre"],
            "superficie_m2": datos["superficie"],
            "estacionamientos_deseados": deseado,
            "estacionamientos_minimo": minimo,
            "criterios": self.catalogo["criterios"],
            "costos_uf": self.perfil.costos_obras,
            "actual": actual,
            "frontera": frontera,
            "recomendada": next((c for c in frontera if c["cumple"]), frontera[-1]),
            "candidatos": len(candidatos),
            "omitidos": len(pares) * 2 - len(candidatos),
            "segundos": round(time.time() - inicio, 2),
        }


def uso_calles(red, esc, calles):
    """Cuántos autos del proyecto pasan por cada calle nueva en su hora más cargada."""
    usos = []
    for calle in calles:
        tramos = [red.por_id[t] for t in (f"{calle['id']}-fwd", f"{calle['id']}-bwd") if t in red.por_id]
        usos.append({"id": calle["id"], "unida": bool(tramos), "veh_h_punta": round(max((max(esc.agregado[i]) for i in tramos), default=0))})
    return usos


def uso_cierres(red, esc):
    """Tramos cerrados: los autos de hoy que pierden y los que sus desvíos no alcanzan a llevar.

    Args:
        red: la red sobre la que se simuló.
        esc: el escenario con proyecto.

    Returns:
        Por tramo cerrado, `veh_h_desviados` (su demanda de hoy en su hora más cargada), `con_desvio`,
        `veh_h_suprimidos_punta` (lo que no cabe en los desvíos en esa hora) y `veh_dia_suprimidos` (en el día).
    """
    usos = []
    for i in sorted(esc.cerrados):
        tramo = red.tramos[i]
        suprimido = esc.suprimido.get(i, [0.0] * len(tramo.demanda_base))
        pico = max(range(len(tramo.demanda_base)), key=lambda b: tramo.demanda_base[b])
        hora = range(pico // 4 * 4, pico // 4 * 4 + 4)
        usos.append(
            {
                "id": tramo.id,
                "nombre": tramo.nombre or "calle sin nombre",
                "veh_h_desviados": round(max(tramo.demanda_base)),
                "con_desvio": bool(esc.desvio_de.get(i)),
                "veh_h_suprimidos_punta": round(sum(suprimido[b] for b in hora) / 4),
                "veh_dia_suprimidos": round(sum(suprimido) / 4),
            }
        )
    return usos


def supuestos_dibujadas(semaforos, calles, cierres):
    """Frases que explican cómo entran al cálculo las obras marcadas en el mapa.

    Args:
        semaforos: cuántos semáforos nuevos se marcaron.
        calles: cuántas calles nuevas se marcaron.
        cierres: cuántos tramos quedaron cerrados.

    Returns:
        Una frase por tipo de obra presente.
    """
    frases = []
    if semaforos:
        cuantos = "1 semáforo nuevo" if semaforos == 1 else f"{semaforos} semáforos nuevos"
        frases.append(
            f"Incluye {cuantos} del mapa, cada uno con un plan de {CICLO_SEMAFORO_NUEVO_S} s y dos fases: la calle principal "
            f"y las que cruzan se reparten {CICLO_SEMAFORO_NUEVO_S - PERDIDO_CICLO_S} s de verde según su demanda de hoy por "
            "pista. La principal suma la demora del rojo y pierde capacidad; las que cruzan descargan con su verde."
        )
    if calles:
        cuantas = "1 calle nueva" if calles == 1 else f"{calles} calles nuevas"
        frases.append(
            f"Incluye {cuantas} del mapa: local, de una pista por lado y 30 km/h, unida a la red por el cruce más cercano de "
            "cada extremo, con la capacidad, el almacenamiento y el tránsito de hoy de una calle local."
        )
    if cierres:
        cuantos = "1 tramo cerrado" if cierres == 1 else f"{cierres} tramos cerrados"
        frases.append(
            f"Incluye {cuantos}: su tránsito de hoy toma el camino más rápido entre sus extremos y cuenta como parte del "
            f"proyecto. Los desvíos se cargan hasta {SATURACION_MAX_DESVIO * 100:g} % de su capacidad; el resto son viajes que "
            "se suprimen o cambian de hora (ver `veh_dia_suprimidos`). En el costo social, todo el tránsito de hoy del tramo "
            "cerrado, también el suprimido, cuenta con el tiempo promedio de sus caminos de desvío."
        )
    return frases


def puntos_de_acceso(red, esc):
    """Puntos del mapa por donde entran y salen los autos: las puertas marcadas o, sin ellas, los cruces de acceso."""
    if esc.puertas:
        puntos = list(dict.fromkeys(arco["punto"] for arco in esc.puertas.values()))
    else:
        puntos = [red.nodos[n] for n in esc.accesos]
    accesos = [{"lon": lon, "lat": lat} for lon, lat in puntos]
    return accesos


def efecto_accesos(red, hoy, esc, periodos):
    """Qué pasa en la calle de la entrada y en la de la salida marcadas en el terreno.

    Args:
        red: red sobre la que se simuló.
        hoy: situación de hoy sobre esa red.
        esc: escenario con el proyecto.
        periodos: períodos del proyecto, `{nombre: [hora inicial, hora final]}`.

    Returns:
        `entrada` y `salida`, cada una con su `punto` sobre la calle, la `calle`, el `tramo`, los autos del
        proyecto que pasan por ella en su hora más cargada (`veh_h_punta`) y la saturación del tramo en los
        períodos, hoy y con proyecto (`saturacion_pct`). Las dos son None si nada quedó junto a una calle.
        `sin_calle` lista los lados marcados lejos de toda calle.
    """
    bins = [b for h0, h1 in periodos.values() for b in range(h0 * 4, h1 * 4)]
    autos = {"entrada": esc.entran_hora, "salida": esc.salen_hora}
    efecto = {"entrada": None, "salida": None, "sin_calle": esc.sin_calle}
    for lado, arco in esc.puertas.items():
        ti = arco["tramo"]
        tramo = red.tramos[ti]
        efecto[lado] = {
            "punto": {"lon": arco["punto"][0], "lat": arco["punto"][1]},
            "calle": tramo.nombre,
            "tramo": tramo.id,
            "veh_h_punta": round(max(autos[lado].values(), default=0)),
            "saturacion_pct": {
                "hoy": round(100 * max(hoy.x[ti][b] for b in bins)),
                "con_proyecto": round(100 * max(esc.x[ti][b] for b in bins)),
            },
        }
    return efecto


def supuesto_accesos(efecto):
    """Frase que explica por dónde entran y salen los autos cuando se marcó en el terreno."""
    entrada, salida = efecto["entrada"], efecto["salida"]
    nombre = lambda lado: lado["calle"] or "una calle sin nombre"
    if entrada["tramo"] == salida["tramo"]:
        por = f"entran y salen por {nombre(entrada)}"
    else:
        por = f"entran por {nombre(entrada)} y salen por {nombre(salida)}"
    return f"Los autos del proyecto {por}, donde se marcó en el terreno, por el sentido de la calle que deja el terreno a su derecha."


def supuestos_criterios(criterios, resumen):
    """Frases que explican cómo se aplican los criterios de saturación y costo, y cuándo el resultado pide cautela.

    Args:
        criterios: los criterios del país.
        resumen: las métricas del proyecto.

    Returns:
        Las frases para `supuestos`.
    """
    tolerancia = criterios["tolerancia_sobre_tope"]
    tope = round(criterios["saturacion_max"] * 100)
    frases = [
        f"Un tramo no cumple el {tope} % solo si el proyecto pone al menos el {CUOTA_PROYECTO_MIN * 100:g} % de su flujo y "
        f"sube su saturación más de {tolerancia * 100:g} punto. Los tramos a menos de {BANDA_LIMITE * 100:g} puntos del "
        f"{tope} % se informan en el límite y no deciden solos el resultado.",
        "El costo social sale del tiempo de viaje de los autos de hoy, con su demora completa en cola.",
    ]
    if resumen["un_tramo_domina"]:
        frases.append(
            f"Un solo tramo lleva más del {CUOTA_TRAMO_DOMINANTE * 100:g} % del aumento del costo social en algún período: "
            "el resultado depende de cómo está modelado ese tramo (ver `tramo_dominante`)."
        )
    if not resumen["costo_comparable_imp"]:
        frases.append(
            f"Con menos de {PROYECTO_CHICO_VEH_H} autos en la hora punta, el costo social del modelo no es comparable con el "
            "IMP de un IMIV, que modela la red local y sus cruces."
        )
    return frases


def cifra(valor):
    """Un número como se escribe en Chile: punto de miles y coma decimal."""
    return f"{valor:,g}".translate(str.maketrans(",.", ".,"))


def nota_viajes(tipo, norma_tasas):
    """Explica de dónde sale la tasa de viajes en auto del tipo, para la lista de supuestos.

    Args:
        tipo: un tipo del catálogo, con `tasa_veh_h_100m2` ya calculada.
        norma_tasas: la norma de donde salen las tasas, por ejemplo "DS 30 (art. 1.2.3)".

    Returns:
        Una frase.
    """
    if "ds30" in tipo:
        ds30 = tipo["ds30"]
        return f"Tasa del {norma_tasas}: {cifra(tipo['tasa_veh_h_100m2'])} autos por hora cada 100 m² en {ds30['periodo_critico']}, entrada más salida. {ds30['supuesto']}"
    return tipo.get("nota_viajes") or f"Tasa de {cifra(tipo['tasa_veh_h_100m2'])} autos por hora cada 100 m² en la hora punta, por calibrar con las tasas del MTT."


def factor_estacionamientos(estacionamientos, referencia):
    # Supuesto: con menos estacionamientos que la referencia, parte de los viajes en auto se pasa a otros modos.
    return min(max(estacionamientos / referencia, RAZON_ESTAC_MIN), RAZON_ESTAC_MAX) ** ELASTICIDAD_ESTAC if referencia else 1.0


def rango_estacionamientos(referencia):
    """Estacionamientos entre los que cambian los viajes en auto; con menos o con más, el factor ya no se mueve.

    Args:
        referencia: estacionamientos de referencia de la tipología para la superficie del proyecto.

    Returns:
        El mínimo y el máximo, o None si la tipología no tiene referencia.
    """
    return [round(referencia * RAZON_ESTAC_MIN), round(referencia * RAZON_ESTAC_MAX)] if referencia else None


@functools.cache
def _agente():
    sys.path.insert(0, str(AQUI.parent / "agent"))
    import mitigacion
    import redactor

    mitigacion.cargar_env()
    return mitigacion, redactor, mitigacion.cargar_corpus()


def explicar(resultado):
    """Le pide al agente (apps/agent/mitigacion.py) que explique y justifique la solución del optimizador."""
    mitigacion, _, corpus = _agente()
    try:
        return mitigacion.explicar(resultado, corpus)
    except OSError as error:
        raise ValueError(f"No se pudo consultar al agente: {error}") from error


def redactar(datos):
    """Le pide al agente (apps/agent/redactor.py) la prosa del borrador del IMIV."""
    _, redactor, corpus = _agente()
    try:
        return redactor.redactar(datos, corpus)
    except OSError as error:
        raise ValueError(f"No se pudo consultar al agente: {error}") from error


MAX_PARECIDOS = 5


def parecidos(pedido):
    """Le pide al modelo de lenguaje por qué el proyecto dibujado se parece a cada IMIV que el front encontró parecido.

    Args:
        pedido: `proyecto` (nombre, superficie_m2, veh_h_pt) e `ids` de los IMIV parecidos.

    Returns:
        `por_que`: id de cada IMIV a su frase.
    """
    if str(AQUI.parent / "imiv") not in sys.path:
        sys.path.insert(0, str(AQUI.parent / "imiv"))
    import similares_asistido

    proyecto = {k: pedido["proyecto"].get(k) for k in ("nombre", "superficie_m2", "veh_h_pt")}
    detalles = [similares_asistido.leer_detalle(str(i)) for i in pedido["ids"][:MAX_PARECIDOS]]
    try:
        return {"por_que": similares_asistido.explicar_pares({**proyecto, "tipo": "Proyecto en evaluación"}, detalles)}
    except (OSError, RuntimeError) as error:
        raise ValueError(f"No se pudo consultar al modelo de lenguaje: {error}") from error


def _punto(tarea):
    return MODELO.punto(*tarea)


def _candidato(tarea):
    return MODELO.candidato(*tarea)


def _calentamiento(_):
    return None


def _spec_y_area(tarea):
    return MODELO.spec_y_area(*tarea)


def servir(modelo, puerto, pool):
    class Manejador(BaseHTTPRequestHandler):
        def _responder(self, estado, cuerpo):
            datos = json.dumps(cuerpo, separators=(",", ":"), ensure_ascii=False).encode()
            self.send_response(estado)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(datos)))
            self.end_headers()
            self.wfile.write(datos)

        def do_GET(self):
            ruta, _, consulta = self.path.partition("?")
            if ruta == "/api/tipologias":
                self._responder(200, modelo.catalogo)
            elif ruta == "/api/base":
                area = parse_qs(consulta).get("area", [modelo.zona.id])[0]
                if area != modelo.zona.id:
                    self._responder(404, {"error": f"El modelo simula «{modelo.zona.id}», no «{area}»"})
                else:
                    self._responder(200, modelo.series_base())
            else:
                self._responder(404, {"error": "No existe"})

        def do_POST(self):
            rutas = {
                "/api/proyecto": lambda pedido: modelo.proyecto(pedido),
                "/api/barrido": lambda pedido: modelo.barrido(pedido, pool),
                "/api/optimizar": lambda pedido: _optimizar_cacheado(modelo, pedido, pool),
                "/api/explicar": explicar,
                "/api/redactar": redactar,
                "/api/parecidos": parecidos,
            }
            if self.path not in rutas:
                self._responder(404, {"error": "No existe"})
                return
            try:
                largo = int(self.headers.get("Content-Length", 0))
                pedido = json.loads(self.rfile.read(largo))
                self._responder(200, rutas[self.path](pedido))
            except (KeyError, TypeError, ValueError) as error:
                self._responder(400, {"error": str(error)})

        def log_message(self, formato, *args):
            print(f"{self.command} {self.path} {args[1] if len(args) > 1 else ''}")

    servidor = ThreadingHTTPServer(("127.0.0.1", puerto), Manejador)
    print(f"Escuchando en http://127.0.0.1:{puerto}")
    servidor.serve_forever()


def main():
    parser = argparse.ArgumentParser(description="Simula en vivo un proyecto dibujado en el mapa.")
    parser.add_argument("--area", default=ZONA_POR_DEFECTO, help="id de la zona en apps/front/public/data/areas.json")
    parser.add_argument("--red", type=Path, help="network.json que reemplaza al de la zona")
    parser.add_argument("--tipologias", type=Path, default=AQUI / "tipologias.json")
    parser.add_argument("--puerto", type=int, default=8765)
    parser.add_argument("--entradas", type=Path, help="directorio de transit.json y growth.json; sin él, el de network.json")
    args = parser.parse_args()
    global MODELO
    try:
        MODELO = Modelo(cargar_zona(args.area), args.tipologias, args.red, args.entradas)
    except ValueError as error:
        sys.exit(f"No se puede simular la zona «{args.area}»: {error}")
    # Los procesos se crean después de cargar la red, así la heredan sin volver a leerla.
    pool = multiprocessing.get_context("fork").Pool(processes=os.cpu_count())
    pool.map(_calentamiento, [None])
    servir(MODELO, args.puerto, pool)


if __name__ == "__main__":
    main()
