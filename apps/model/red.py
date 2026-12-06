import copy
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
# Ahí no se abre una calle ni se pone un semáforo.
SIN_OBRAS = {"motorway", "link"}
# Una calle nueva es local: una pista por lado, con el flujo punta de una calle local de la comuna.
CALLE_NUEVA_KMH = 30
CALLE_NUEVA_VEH_H = 130
RADIO_EMPALME_M = 15
# Un acceso marcado en el terreno toma la calle que pase a esta distancia de su punto.
RADIO_ACCESO_M = 80


def distancia_m(a, b):
    dx = (b[0] - a[0]) * 111320 * math.cos(math.radians((a[1] + b[1]) / 2))
    dy = (b[1] - a[1]) * 110540
    return math.hypot(dx, dy)


def distancia_a_linea_m(puntos, p):
    """Distancia en metros del punto p a la línea que une los puntos."""
    kx = 111320 * math.cos(math.radians(p[1]))
    mejor = math.inf
    previo = None
    for q in puntos:
        x, y = (q[0] - p[0]) * kx, (q[1] - p[1]) * 110540
        if previo is None:
            mejor = math.hypot(x, y)
        else:
            ax, ay = previo
            dx, dy = x - ax, y - ay
            largo2 = dx * dx + dy * dy
            f = min(max(-(ax * dx + ay * dy) / largo2, 0), 1) if largo2 else 0
            mejor = min(mejor, math.hypot(ax + f * dx, ay + f * dy))
        previo = (x, y)
    return mejor


def proyectar(puntos, p):
    """Punto de la línea más cercano a p.

    Args:
        puntos: vértices de la línea, `(lon, lat)`; al menos dos.
        p: punto `(lon, lat)`.

    Returns:
        La distancia en metros, el índice del segmento donde cae y el punto.
    """
    kx = 111320 * math.cos(math.radians(p[1]))
    mejor = (math.inf, 0, puntos[0])
    for j, (a, b) in enumerate(zip(puntos, puntos[1:])):
        ax, ay = (a[0] - p[0]) * kx, (a[1] - p[1]) * 110540
        dx, dy = (b[0] - a[0]) * kx, (b[1] - a[1]) * 110540
        largo2 = dx * dx + dy * dy
        f = min(max(-(ax * dx + ay * dy) / largo2, 0), 1) if largo2 else 0
        d = math.hypot(ax + f * dx, ay + f * dy)
        if d < mejor[0]:
            mejor = (d, j, (a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])))
    return mejor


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
        lons = [p[0] for p in self.puntos]
        lats = [p[1] for p in self.puntos]
        self.caja = (min(lons), min(lats), max(lons), max(lats))
        self.nueva = raw.get("nueva", False)
        self.vel_base = raw["speed"]
        self.flujo_base = raw["flow"]
        self.x_base = [bpr_inversa(self.vf, v) for v in raw["speed"]]

    @property
    def cap_pista(self):
        return CAP_PISTA.get(self.cls, 1200)

    def capacidad(self, pistas=None):
        return self.cap_pista * (pistas or self.pistas)

    def distancia_a(self, p, radio_m):
        """Distancia del tramo al punto p, o infinito si queda a más de `radio_m`."""
        margen_lat = radio_m / 110540
        margen_lon = radio_m / (111320 * math.cos(math.radians(p[1])))
        oeste, sur, este, norte = self.caja
        if not (oeste - margen_lon <= p[0] <= este + margen_lon and sur - margen_lat <= p[1] <= norte + margen_lat):
            return math.inf
        d = distancia_a_linea_m(self.puntos, p)
        return d if d <= radio_m else math.inf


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
        self.indice = indice
        self.empalmes = {}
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

    def perfil_dia(self):
        """Autos-km de la red en cada intervalo, respecto del intervalo más cargado."""
        km = [0.0] * len(self.tramos[0].flujo_base)
        for tramo in self.tramos:
            for b, flujo in enumerate(tramo.flujo_base):
                km[b] += flujo * tramo.largo
        tope = max(km) or 1.0
        perfil = [v / tope for v in km]
        return perfil

    def nodo_de_empalme(self, p):
        """Cruce por el que una calle nueva que llega a p se une a la calle que toca; None si no toca ninguna."""
        mejor, dist = None, RADIO_EMPALME_M
        for ti, tramo in enumerate(self.tramos):
            if tramo.cls in SIN_OBRAS:
                continue
            d = tramo.distancia_a(p, dist)
            if d < dist:
                mejor, dist = ti, d
        if mejor is None:
            return None
        nodos = self.empalmes.get(mejor) or [self.indice[q] for q in self.tramos[mejor].puntos if q in self.indice]
        return min(nodos, key=lambda n: distancia_m(self.nodos[n], p))

    def arco_de_acceso(self, p, sitio, radio_m=RADIO_ACCESO_M):
        """Arco de calle frente a un acceso marcado en p: por él llegan y se van los autos del terreno.

        En una calle de dos sentidos toma el que deja el terreno a su derecha, que es por donde un auto entra
        y sale sin cruzar la calle.

        Args:
            p: punto marcado, `(lon, lat)`.
            sitio: centro del terreno; dice de qué lado de la calle queda.
            radio_m: distancia máxima del punto a la calle.

        Returns:
            `{"tramo", "desde", "hasta", "punto"}`: índice del tramo, nodos donde empieza y termina el arco y
            el punto de la calle frente al acceso. None si no hay calle a esa distancia.
        """
        candidatos = []
        for ti, tramo in enumerate(self.tramos):
            if tramo.cls in SIN_OBRAS or tramo.distancia_a(p, radio_m) == math.inf:
                continue
            d, j, q = proyectar(tramo.puntos, p)
            a, b = tramo.puntos[j], tramo.puntos[j + 1]
            kx = math.cos(math.radians(q[1]))
            cruz = (b[0] - a[0]) * kx * (sitio[1] - q[1]) - (b[1] - a[1]) * (sitio[0] - q[0]) * kx
            candidatos.append((d, cruz > 0, ti, j, q))
        if not candidatos:
            return None
        cerca = min(candidatos)
        via = self.tramos[cerca[2]].id.rsplit("-", 1)[0]
        # El otro sentido de la misma calle pasa por la misma línea: entre los dos, el que deja el terreno a la derecha.
        sentidos = [c for c in candidatos if c[0] <= cerca[0] + 1 and self.tramos[c[2]].id.rsplit("-", 1)[0] == via]
        _, _, ti, j, q = min(sentidos, key=lambda c: (c[1], c[0]))
        if ti in self.empalmes:
            desde, hasta = self.empalmes[ti]
        else:
            puntos = self.tramos[ti].puntos
            desde = next(self.indice[puntos[i]] for i in range(j, -1, -1) if puntos[i] in self.indice)
            hasta = next(self.indice[puntos[i]] for i in range(j + 1, len(puntos)) if puntos[i] in self.indice)
        return {"tramo": ti, "desde": desde, "hasta": hasta, "punto": q}

    def con_calles(self, calles):
        """Copia de la red con calles nuevas de doble sentido.

        El modelo no parte los tramos: cada calle nueva se une por el cruce más cercano de la calle donde
        empieza y de la calle donde termina. Los tramos y los nodos de hoy conservan sus índices.

        Args:
            calles: lista de `{"id", "puntos": [[lon, lat], ...]}`, en el orden en que se dibujaron.

        Returns:
            La red nueva. No se agrega una calle que no toca la red en sus dos extremos o que empieza y termina
            en el mismo cruce.
        """
        red = copy.copy(self)
        red.tramos = list(self.tramos)
        red.por_id = dict(self.por_id)
        red.arcos = list(self.arcos)
        red.salientes = [lista[:] for lista in self.salientes]
        red.entrantes = [lista[:] for lista in self.entrantes]
        red.empalmes = dict(self.empalmes)
        flujo = [round(CALLE_NUEVA_VEH_H * parte) for parte in self.perfil_dia()]
        velocidad = [bpr(CALLE_NUEVA_KMH, f / CAP_PISTA["residential"]) for f in flujo]
        for calle in calles:
            puntos = [tuple(p) for p in calle["puntos"]]
            desde, hasta = red.nodo_de_empalme(puntos[0]), red.nodo_de_empalme(puntos[-1])
            if desde is None or hasta is None or desde == hasta:
                continue
            for sentido, linea, u, v in (("fwd", puntos, desde, hasta), ("bwd", puntos[::-1], hasta, desde)):
                tramo = Tramo(
                    {
                        "id": f"{calle['id']}-{sentido}",
                        "name": "Calle nueva",
                        "cls": "residential",
                        "vf": CALLE_NUEVA_KMH,
                        "lanes": 1,
                        "coords": [c for p in linea for c in p],
                        "speed": velocidad,
                        "flow": flujo,
                        "nueva": True,
                    }
                )
                ti = len(red.tramos)
                red.tramos.append(tramo)
                red.por_id[tramo.id] = ti
                red.empalmes[ti] = [desde, hasta]
                red.salientes[u].append(len(red.arcos))
                red.entrantes[v].append(len(red.arcos))
                red.arcos.append((u, v, ti, tramo.largo))
        return red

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
