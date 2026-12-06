import argparse
import json
import math
import multiprocessing
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from bienestar import Bienestar
from indicadores import Contexto, calcular_movilidad, emparejar_recorridos
from indicadores.desvio_local import reparto_por_clase
from metricas import area_influencia, categoria_imiv, metricas
from red import Red, distancia_m
from simular import Escenario

AQUI = Path(__file__).parent
DATA_FRONT = AQUI.parent / "front" / "public" / "data"
DATA_RAW = AQUI.parent.parent / "data"
POBLACION = 121_587
FUENTE_POBLACION = "Censo 2024 (121.587 personas)"
SIN_ACCESO = {"motorway", "motorway_link", "trunk_link"}
ESCALAS_BARRIDO = (0.25, 0.5, 0.75, 1.0, 1.25, 1.5)
ACCESOS_BARRIDO = 3
CELDA_M = 250
# Autos en la hora punta que se prueban en cada celda; se pasan a m² con la tasa de cada tipo.
NIVELES_VEH_H = (100, 200, 400, 600, 800, 1000, 1500, 2000, 3000)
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


def calles_cercanas(red, sitio, radio_m=350, maximo=6):
    """Calles con nombre por donde puede entrar un auto, de la más cercana a la más lejana."""
    distancia = {}
    for tramo in red.tramos:
        if not tramo.nombre or tramo.cls in SIN_ACCESO:
            continue
        d = min(distancia_m(p, sitio) for p in tramo.puntos)
        if d <= radio_m and d < distancia.get(tramo.nombre, math.inf):
            distancia[tramo.nombre] = d
    calles = sorted(distancia, key=distancia.get)[:maximo]
    return calles


def dentro(punto, segmentos):
    """Par o impar de cruces con el borde; sirve aunque los tramos del límite vengan desordenados."""
    x, y = punto
    cruces = 0
    for (x0, y0), (x1, y1) in segmentos:
        if (y0 > y) != (y1 > y) and x < x0 + (y - y0) * (x1 - x0) / (y1 - y0):
            cruces += 1
    return cruces % 2 == 1


def grilla_comuna(ruta_limite, celda_m):
    limite = json.loads(Path(ruta_limite).read_text())
    segmentos = []
    for feature in limite["features"]:
        geometria = feature["geometry"]
        lineas = geometria["coordinates"] if geometria["type"] == "MultiLineString" else [geometria["coordinates"]]
        for linea in lineas:
            segmentos.extend(zip(linea, linea[1:]))
    lons = [p[0] for s in segmentos for p in s]
    lats = [p[1] for s in segmentos for p in s]
    dlat = celda_m / 110_540
    dlon = celda_m / (111_320 * math.cos(math.radians(sum(lats) / len(lats))))
    celdas = []
    lat = min(lats) + dlat / 2
    while lat < max(lats):
        lon = min(lons) + dlon / 2
        while lon < max(lons):
            if dentro((lon, lat), segmentos):
                celdas.append((lon, lat))
            lon += dlon
        lat += dlat
    return celdas, dlon, dlat


class Modelo:
    def __init__(self, ruta_red, ruta_tipologias):
        inicio = time.time()
        self.red = Red(ruta_red)
        meta_path = Path(ruta_red).with_name("meta.json")
        meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        self.transito_sintetico = meta.get("synthetic_traffic", True)
        self.catalogo = json.loads(Path(ruta_tipologias).read_text())
        self.tipos = {t["id"]: t for t in self.catalogo["tipos"]}
        centro = self.red.nodos[0]
        self.base = Escenario(self.red, {"sitio": {"lon": centro[0], "lat": centro[1]}}, {"intervenciones": []})
        self.bienestar = Bienestar(
            DATA_RAW / "raw" / "conchali" / "osm_base.json",
            DATA_RAW / "conchali_limite.geojson",
            DATA_FRONT / "stops.json",
            POBLACION,
            FUENTE_POBLACION,
        )
        self.recorridos = emparejar_recorridos(self.red, DATA_FRONT / "buses.json")
        self.celdas, self.dlon, self.dlat = grilla_comuna(DATA_RAW / "conchali_limite.geojson", CELDA_M)
        self.cabe = {}
        self.cabe_lock = threading.Lock()
        print(f"Modelo listo en {time.time() - inicio:.1f} s: {len(self.red.tramos)} tramos")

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
        # Supuesto: con menos estacionamientos que la referencia, parte de los viajes en auto se pasa a otros modos.
        factor_auto = min(max(estacionamientos / referencia, 0.5), 1.2) ** 0.5 if referencia else 1.0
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
        }

    def simular(self, tipo_id, sitio, superficie, factor_auto, acceso):
        tipo = self.tipos[tipo_id]
        punta = superficie / 100 * tipo["tasa_veh_h_100m2"] * factor_auto
        spec = {
            "sitio": {"lon": sitio[0], "lat": sitio[1]},
            "periodos": {p: self.catalogo["periodos"][p] for p in tipo["periodos"]},
            "criterios": self.catalogo["criterios"],
            "area_influencia_m": 1500,
            "umbral_veh_h": max(5, min(30, punta * 0.1)),
        }
        generador = {
            "tipo": "generador",
            "superficie_m2": superficie,
            "tasa_veh_h_100m2": tipo["tasa_veh_h_100m2"],
            "perfil": tipo["perfil"],
            "accesos": [{"calle": acceso, "excluir_cls": sorted(SIN_ACCESO)}],
        }
        if "cuota_entrada" in tipo:
            generador["cuota_entrada"] = tipo["cuota_entrada"]
        intervenciones = [generador, {"tipo": "reparto_modal", "factor_auto": round(factor_auto, 3)}]
        esc = Escenario(self.red, spec, {"intervenciones": intervenciones})
        area = area_influencia(self.red, spec, [esc])
        resumen = metricas(self.red, spec, self.base, esc, area)
        return spec, esc, area, resumen

    def punto(self, tipo_id, sitio, superficie, factor_auto, acceso):
        """Resumen corto de una combinación, para el barrido."""
        _, esc, _, resumen = self.simular(tipo_id, sitio, superficie, factor_auto, acceso)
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

    def proyecto(self, pedido):
        inicio = time.time()
        datos = self.preparar(pedido)
        tipo = datos["tipo"]
        spec, esc, area, resumen = self.simular(tipo["id"], datos["sitio"], datos["superficie"], datos["factor_auto"], datos["acceso"])
        kpis = [{"id": k, **self.catalogo["kpis"][k]} for k in tipo["kpis"]]
        permisos = []
        for permiso in self.catalogo["permisos_comunes"] + tipo["permisos"]:
            permiso = dict(permiso)
            if permiso["nombre"] == "IMIV":
                permiso["resultado"] = f"IMIV {resumen['categoria_imiv']}" if resumen["viajes_auto_punta"] >= 20 else "No requiere IMIV"
            permisos.append(permiso)
        supuestos = [
            tipo.get("nota_viajes")
            or f"Tasa de {tipo['tasa_veh_h_100m2']} autos por hora cada 100 m² en la hora punta, por calibrar con las tasas del MTT.",
            "El tránsito de hoy es sintético y sale muy saturado en la punta de la tarde."
            if self.transito_sintetico
            else "El tránsito de hoy sale de conteos de estudios de impacto vial aprobados; las calles sin conteo, calibradas con ellos por tipo de calle.",
        ]
        if tipo["constructibilidad"]:
            supuestos[1:1] = [
                f"Superficie construida inicial = terreno × {tipo['constructibilidad']}.",
                f"Con {datos['estacionamientos']} estacionamientos, frente a {datos['referencia']} de referencia, los viajes en auto quedan al {round(datos['factor_auto'] * 100)} %.",
            ]
        else:
            supuestos.insert(1, f"Área verde de {datos['area_verde']} m² y {datos['superficie']} m² de edificaciones complementarias.")
        contexto = Contexto(
            red=self.red,
            base=self.base,
            esc=esc,
            periodos=spec["periodos"],
            criterios=spec["criterios"],
            recorridos=self.recorridos,
        )
        movilidad = calcular_movilidad(contexto)
        bienestar = None
        if datos["promotor"] == "publico":
            veh_h = sum(p["veh_h_adicionales"] for p in resumen["periodos"].values())
            bienestar = self.bienestar.medir(datos["poligono"], datos["area_verde"], veh_h)
            supuestos.append(f"La población comunal sale del {FUENTE_POBLACION}; las áreas verdes y los edificios, de OpenStreetMap.")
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
                "acceso": datos["acceso"],
                "area_verde_m2": datos["area_verde"],
            },
            "calles_cercanas": datos["calles"],
            "periodos": spec["periodos"],
            "criterios": spec["criterios"],
            "metricas": resumen,
            "base_viajes": {"tasa_veh_h_100m2": tipo["tasa_veh_h_100m2"], "factor_auto": round(datos["factor_auto"], 3)},
            "accesos": [{"lon": self.red.nodos[n][0], "lat": self.red.nodos[n][1]} for n in esc.accesos],
            "area_influencia": [self.red.tramos[i].id for i in area],
            "permisos": permisos,
            "kpis": kpis,
            "supuestos": supuestos,
            "bienestar": bienestar,
            "movilidad": movilidad,
            "overlay": esc.overlay(),
            "segundos": round(time.time() - inicio, 2),
        }
        return respuesta

    def niveles(self, tipo_id):
        tasa = self.tipos[tipo_id]["tasa_veh_h_100m2"]
        paso = 1000 if tasa < 3 else 100
        niveles = sorted({max(paso, round(v / tasa * 100 / paso) * paso) for v in NIVELES_VEH_H})
        return niveles

    def celda(self, tipo_id, sitio, niveles):
        """Mayor superficie que cumple en la celda, buscando entre los niveles; supone que más grande nunca cumple mejor."""
        calles = calles_cercanas(self.red, sitio, radio_m=CELDA_M)
        if not calles:
            return None
        bajo, alto, mejor = 0, len(niveles) - 1, None
        tramo = None
        while bajo <= alto:
            medio = (bajo + alto) // 2
            _, _, _, resumen = self.simular(tipo_id, sitio, niveles[medio], 1.0, calles[0])
            if resumen["cumple"]:
                mejor = medio
                bajo = medio + 1
            else:
                alto = medio - 1
                fallas = [f for p in resumen["periodos"].values() for f in p["arcos_sobre_85"]]
                if fallas:
                    tramo = max(fallas, key=lambda f: f["con_proyecto"])["nombre"]
        resultado = {
            "lon": round(sitio[0], 6),
            "lat": round(sitio[1], 6),
            "max_m2": niveles[mejor] if mejor is not None else 0,
            "acceso": calles[0],
            "tope": tramo,
        }
        return resultado

    def donde_cabe(self, pedido, pool):
        """Para cada celda de la comuna, hasta qué tamaño cumple el DS 30 un proyecto del tipo pedido."""
        tipo_id = pedido["tipo"]
        if tipo_id not in self.tipos or not self.tipos[tipo_id]["constructibilidad"]:
            raise ValueError("Ese tipo de proyecto no se mide por superficie construida")
        with self.cabe_lock:
            if tipo_id not in self.cabe:
                self.cabe[tipo_id] = self.calcular_cabe(tipo_id, pool)
        return self.cabe[tipo_id]

    def calcular_cabe(self, tipo_id, pool):
        inicio = time.time()
        niveles = self.niveles(tipo_id)
        tareas = [(tipo_id, c, niveles) for c in self.celdas]
        celdas = pool.map(_celda, tareas) if pool else [self.celda(*t) for t in tareas]
        resultado = {
            "tipo": tipo_id,
            "niveles": niveles,
            "celda": {"lon": self.dlon, "lat": self.dlat, "m": CELDA_M},
            "celdas": [c for c in celdas if c],
            "segundos": round(time.time() - inicio, 1),
        }
        return resultado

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


def _celda(tarea):
    return MODELO.celda(*tarea)


def _punto(tarea):
    return MODELO.punto(*tarea)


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
            if self.path == "/api/tipologias":
                self._responder(200, modelo.catalogo)
            else:
                self._responder(404, {"error": "No existe"})

        def do_POST(self):
            rutas = {
                "/api/proyecto": lambda pedido: modelo.proyecto(pedido),
                "/api/barrido": lambda pedido: modelo.barrido(pedido, pool),
                "/api/donde-cabe": lambda pedido: modelo.donde_cabe(pedido, pool),
            }
            if self.path not in rutas:
                self._responder(404, {"error": "No existe"})
                return
            try:
                largo = int(self.headers.get("Content-Length", 0))
                pedido = json.loads(self.rfile.read(largo))
                self._responder(200, rutas[self.path](pedido))
            except (KeyError, ValueError) as error:
                self._responder(400, {"error": str(error)})

        def log_message(self, formato, *args):
            print(f"{self.command} {self.path} {args[1] if len(args) > 1 else ''}")

    servidor = ThreadingHTTPServer(("127.0.0.1", puerto), Manejador)
    print(f"Escuchando en http://127.0.0.1:{puerto}")
    servidor.serve_forever()


def main():
    parser = argparse.ArgumentParser(description="Simula en vivo un proyecto dibujado en el mapa.")
    parser.add_argument("--red", type=Path, default=DATA_FRONT / "network.json")
    parser.add_argument("--tipologias", type=Path, default=AQUI / "tipologias.json")
    parser.add_argument("--puerto", type=int, default=8765)
    args = parser.parse_args()
    global MODELO
    MODELO = Modelo(args.red, args.tipologias)
    # Los procesos se crean después de cargar la red, así la heredan sin volver a leerla.
    pool = multiprocessing.get_context("fork").Pool()
    # El mapa de dónde cabe un mall se usa en la demo; queda listo antes del primer clic.
    threading.Thread(target=MODELO.donde_cabe, args=({"tipo": "mall"}, pool), daemon=True).start()
    servir(MODELO, args.puerto, pool)


if __name__ == "__main__":
    main()
