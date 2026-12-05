import argparse
import json
import math
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from metricas import area_influencia, categoria_imiv, metricas
from red import Red, distancia_m
from simular import Escenario

AQUI = Path(__file__).parent
DATA_FRONT = AQUI.parent / "front" / "public" / "data"
SIN_ACCESO = {"motorway", "motorway_link", "trunk_link"}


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


class Modelo:
    def __init__(self, ruta_red, ruta_tipologias):
        inicio = time.time()
        self.red = Red(ruta_red)
        self.catalogo = json.loads(Path(ruta_tipologias).read_text())
        self.tipos = {t["id"]: t for t in self.catalogo["tipos"]}
        centro = self.red.nodos[0]
        self.base = Escenario(self.red, {"sitio": {"lon": centro[0], "lat": centro[1]}}, {"intervenciones": []})
        print(f"Modelo listo en {time.time() - inicio:.1f} s: {len(self.red.tramos)} tramos")

    def proyecto(self, pedido):
        inicio = time.time()
        tipo = self.tipos[pedido["tipo"]]
        poligono = pedido["poligono"]
        if len(poligono) < 3:
            raise ValueError("El terreno necesita al menos tres vértices")
        terreno_m2, sitio = area_y_centroide(poligono)
        pedidas = pedido.get("caracteristicas", {})
        superficie = pedidas.get("superficie_m2") or max(100, round(terreno_m2 * tipo["constructibilidad"], -2))
        referencia = round(superficie * tipo["estacionamientos_por_100m2"] / 100)
        estacionamientos = pedidas.get("estacionamientos", referencia)
        calles = calles_cercanas(self.red, sitio)
        if not calles:
            raise ValueError("No hay calles cerca del terreno")
        acceso = pedidas.get("acceso") if pedidas.get("acceso") in calles else calles[0]
        # Supuesto: con menos estacionamientos que la referencia, parte de los viajes en auto se pasa a otros modos.
        factor_auto = min(max(estacionamientos / referencia, 0.5), 1.2) ** 0.5 if referencia else 1.0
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
        kpis = [{"id": k, **self.catalogo["kpis"][k]} for k in tipo["kpis"]]
        permisos = []
        for permiso in self.catalogo["permisos_comunes"] + tipo["permisos"]:
            permiso = dict(permiso)
            if permiso["nombre"] == "IMIV":
                permiso["resultado"] = f"IMIV {resumen['categoria_imiv']}" if resumen["viajes_auto_punta"] >= 20 else "No requiere IMIV"
            permisos.append(permiso)
        respuesta = {
            "tipo": tipo["id"],
            "nombre": tipo["nombre"],
            "sitio": spec["sitio"],
            "terreno_m2": round(terreno_m2),
            "caracteristicas": {
                "superficie_m2": superficie,
                "estacionamientos": estacionamientos,
                "estacionamientos_referencia": referencia,
                "acceso": acceso,
            },
            "calles_cercanas": calles,
            "periodos": spec["periodos"],
            "criterios": spec["criterios"],
            "metricas": resumen,
            "accesos": [{"lon": self.red.nodos[n][0], "lat": self.red.nodos[n][1]} for n in esc.accesos],
            "area_influencia": [self.red.tramos[i].id for i in area],
            "permisos": permisos,
            "kpis": kpis,
            "supuestos": [
                f"Tasa de {tipo['tasa_veh_h_100m2']} autos por hora cada 100 m² en la hora punta, por calibrar con las tasas del MTT.",
                f"Superficie construida inicial = terreno × {tipo['constructibilidad']}.",
                f"Con {estacionamientos} estacionamientos, frente a {referencia} de referencia, los viajes en auto quedan al {round(factor_auto * 100)} %.",
                "El tránsito de hoy es sintético y sale muy saturado en la punta de la tarde.",
            ],
            "overlay": esc.overlay(),
            "segundos": round(time.time() - inicio, 2),
        }
        return respuesta


def servir(modelo, puerto):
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
            if self.path != "/api/proyecto":
                self._responder(404, {"error": "No existe"})
                return
            try:
                largo = int(self.headers.get("Content-Length", 0))
                pedido = json.loads(self.rfile.read(largo))
                self._responder(200, modelo.proyecto(pedido))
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
    servir(Modelo(args.red, args.tipologias), args.puerto)


if __name__ == "__main__":
    main()
