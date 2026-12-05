import heapq
import json
import math
from pathlib import Path

BINS = 96
BIN_S = 900
MIN_SPEED = 4.0

# Capacidad por pista según clase; la misma tabla que usa el tránsito sintético del front.
CAP_PISTA = {
    "motorway": 2000,
    "trunk": 1900,
    "primary": 1700,
    "secondary": 1500,
    "tertiary": 1200,
    "residential": 600,
    "unclassified": 600,
    "link": 1500,
}
LOCALES = {"residential", "unclassified"}
ARTERIALES = {"motorway", "trunk", "primary", "secondary"}


def distancia_m(a, b):
    dx = (b[0] - a[0]) * 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    dy = (b[1] - a[1]) * 110540
    return math.hypot(dx, dy)


def bpr(vf, x):
    return max(vf / (1 + 0.5 * x**4), MIN_SPEED)


def bpr_inversa(vf, v):
    if v >= vf:
        return 0.0
    if v <= MIN_SPEED:
        return 2.0
    return min(((vf / v - 1) / 0.5) ** 0.25, 2.0)


def flujo_pista(cap, x):
    if x <= 1:
        return cap * x
    return cap * (1 - 0.2 * min(x - 1, 1))


class Tramo:
    def __init__(self, raw):
        self.id = raw["id"]
        self.nombre = raw.get("name", "")
        self.cls = raw["cls"]
        self.vf = raw["vf"]
        self.pistas = raw["lanes"]
        self.puntos = list(zip(raw["coords"][0::2], raw["coords"][1::2]))
        self.largo = sum(distancia_m(a, b) for a, b in zip(self.puntos, self.puntos[1:]))
        self.medio = self.puntos[len(self.puntos) // 2]
        self.vel_base = raw["speed"]
        self.flujo_base = raw["flow"]
        self.x_base = [bpr_inversa(self.vf, v) for v in raw["speed"]]

    @property
    def cap_pista(self):
        return CAP_PISTA.get(self.cls, 1200)

    def capacidad(self, pistas=None):
        return self.cap_pista * (pistas or self.pistas)


class Red:
    def __init__(self, ruta_network):
        data = json.loads(Path(ruta_network).read_text())
        self.bin_s = data["bin_s"]
        self.tramos = [Tramo(raw) for raw in data["segments"]]
        self.por_id = {t.id: i for i, t in enumerate(self.tramos)}
        self._construir_grafo()

    def _construir_grafo(self):
        usos = {}
        for tramo in self.tramos:
            osm = tramo.id.rsplit("-", 1)[0]
            for p in tramo.puntos:
                usos.setdefault(p, set()).add(osm)
        nodos = {p for p, ids in usos.items() if len(ids) > 1}
        for tramo in self.tramos:
            nodos.add(tramo.puntos[0])
            nodos.add(tramo.puntos[-1])
        self.nodos = sorted(nodos)
        indice = {p: i for i, p in enumerate(self.nodos)}
        self.arcos = []
        for ti, tramo in enumerate(self.tramos):
            inicio, largo = tramo.puntos[0], 0.0
            for a, b in zip(tramo.puntos, tramo.puntos[1:]):
                largo += distancia_m(a, b)
                if b in nodos:
                    self.arcos.append((indice[inicio], indice[b], ti, largo))
                    inicio, largo = b, 0.0
        self.salientes = [[] for _ in self.nodos]
        self.entrantes = [[] for _ in self.nodos]
        for ai, (u, v, _, _) in enumerate(self.arcos):
            self.salientes[u].append(ai)
            self.entrantes[v].append(ai)

    def nodo_cercano(self, punto, filtro=None, radio_m=math.inf):
        candidatos = set()
        for u, v, ti, _ in self.arcos:
            if filtro is None or filtro(self.tramos[ti]):
                candidatos.add(u)
                candidatos.add(v)
        mejor, dist = None, radio_m
        for n in candidatos:
            d = distancia_m(self.nodos[n], punto)
            if d < dist:
                mejor, dist = n, d
        return mejor

    def dijkstra(self, origen, tiempos, inverso=False):
        """Tiempo mínimo desde (o hacia, si inverso) el nodo origen; devuelve tiempos y arco previo."""
        dist = [math.inf] * len(self.nodos)
        previo = [-1] * len(self.nodos)
        dist[origen] = 0.0
        cola = [(0.0, origen)]
        adyacencia = self.entrantes if inverso else self.salientes
        while cola:
            d, n = heapq.heappop(cola)
            if d > dist[n]:
                continue
            for ai in adyacencia[n]:
                u, v, _, _ = self.arcos[ai]
                otro = u if inverso else v
                nd = d + tiempos[ai]
                if nd < dist[otro]:
                    dist[otro] = nd
                    previo[otro] = ai
                    heapq.heappush(cola, (nd, otro))
        return dist, previo

    def camino(self, destino, previo, inverso=False):
        tramos = []
        n = destino
        while previo[n] != -1:
            u, v, ti, _ = self.arcos[previo[n]]
            tramos.append(ti)
            n = v if inverso else u
        return tramos
