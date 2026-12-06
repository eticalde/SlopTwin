import copy
import heapq
import json
import math
from pathlib import Path

from entradas import ajustar_red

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
# Autos por hora y pista de verde que evacúa una línea de detención con semáforo (TRANSYT en IMIV locales: 1.650 a 1.800).
SATURACION_PISTA = 1700
# HCM: k = 0,5 para semáforo de tiempo fijo, I = 1 para cruce aislado.
K_HCM = 0.5
I_HCM = 1.0
HORAS_BIN = 0.25
# Plan de cada semáforo de la zona, junto a su `network.json`; lo escribe apps/front/scripts/exportSignalPlans.mjs.
ARCHIVO_PLANES = "signal_plan.json"
ARTERIALES = {"motorway", "trunk", "primary", "secondary"}
# Supuesto: un auto detenido ocupa 7,5 m de pista (HCM, 25 pies); el almacenamiento de un tramo es largo × pistas / 7,5.
ESPACIO_COLA_M = 7.5
# Supuesto: la cola que no cabe en un tramo se guarda hasta 8 tramos aguas arriba, los mismos que cuenta el mapa detrás de una línea de detención.
NIVELES_DERRAME = 8
# Supuesto: los autos retenidos esperan en una sola pista del tramo que los recibe; con esa pista llena, ella todavía deja
# pasar el 10 % de su capacidad (giros que no quedan detrás de la cola).
BLOQUEO_MAX = 0.9
# Supuesto: un semáforo al final de un tramo de hasta LARGO_TRAMO_CORTO_M (por ejemplo, entre las dos calzadas de una
# avenida) es la línea de detención de un grupo de cruces; el tramo de la misma calle que llega a él también descarga
# con su verde, no como calle libre.
LARGO_TRAMO_CORTO_M = 60
# Supuesto: un tramo terciario o mayor que termina a menos de RADIO_LINEA_DETENCION_M de la línea de detención de otra
# calle llega al mismo cruce con semáforo; descarga con el verde que deja esa calle: ciclo − su verde − PERDIDO_CICLO_S
# (lo que suman los planes de dos fases de ARCHIVO_PLANES), dentro del rango de verde del motor (35 % a 65 %).
CLASES_APROXIMACION = {"trunk", "primary", "secondary", "tertiary"}
RADIO_LINEA_DETENCION_M = 30
PERDIDO_CICLO_S = 10
VERDE_MIN = 0.35
VERDE_MAX = 0.65
# Supuesto: la demanda de `network.json` es la de ANO_BASE; crece hasta el año de horizonte con la tasa del país.
ANO_BASE = 2026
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


def largo_m(raw):
    """Largo en metros de un tramo crudo de `network.json`."""
    puntos = list(zip(raw["coords"][0::2], raw["coords"][1::2]))
    return sum(distancia_m(a, b) for a, b in zip(puntos, puntos[1:]))


def planes_de_aproximacion(raws, id_a_plan):
    """Planes de semáforo para los tramos que llegan a un grupo de cruces con semáforo y no tienen plan propio.

    Dos casos: (1) el tramo de la misma calle que llega a un tramo con semáforo de hasta LARGO_TRAMO_CORTO_M toma su
    plan; (2) un tramo terciario o mayor, más largo que LARGO_TRAMO_CORTO_M, que termina a menos de
    RADIO_LINEA_DETENCION_M de la línea de detención de otro tramo toma el plan de ese semáforo: el mismo verde si es la
    misma calle, o el verde que deja la calle que cruza.

    Args:
        raws: tramos crudos de `network.json`.
        id_a_plan: plan de cada tramo con semáforo, como viene de ARCHIVO_PLANES.

    Returns:
        Por cada tramo que hereda, una copia del plan con `heredado_de` (el tramo de la línea de detención).
    """
    raw_a_largo = {raw["id"]: largo_m(raw) for raw in raws}
    fin_a_raws = {}
    for raw in raws:
        fin_a_raws.setdefault((raw["coords"][-2], raw["coords"][-1]), []).append(raw)
    con_semaforo = [raw for raw in raws if id_a_plan.get(raw["id"], {}).get("ctrl") == "signal"]
    heredados = {}
    for raw in con_semaforo:
        plan = id_a_plan[raw["id"]]
        if not raw.get("name") or raw_a_largo[raw["id"]] > LARGO_TRAMO_CORTO_M:
            continue
        osm = raw["id"].rsplit("-", 1)[0]
        for previo in fin_a_raws.get((raw["coords"][0], raw["coords"][1]), []):
            misma_calle = previo.get("name") == raw["name"] and previo["id"].rsplit("-", 1)[0] != osm
            if misma_calle and id_a_plan.get(previo["id"], {}).get("ctrl") != "signal":
                heredados.setdefault(previo["id"], {**plan, "heredado_de": raw["id"]})
    lineas = [((raw["coords"][-2], raw["coords"][-1]), raw) for raw in con_semaforo]
    if not lineas:
        return heredados
    for raw in raws:
        if raw["id"] in heredados or id_a_plan.get(raw["id"], {}).get("ctrl") == "signal":
            continue
        if raw["cls"] not in CLASES_APROXIMACION or raw_a_largo[raw["id"]] <= LARGO_TRAMO_CORTO_M:
            continue
        fin = (raw["coords"][-2], raw["coords"][-1])
        distancia, linea = min(((distancia_m(fin, p), otro) for p, otro in lineas), key=lambda par: par[0])
        if distancia > RADIO_LINEA_DETENCION_M:
            continue
        plan = id_a_plan[linea["id"]]
        verde = plan["green"]
        if linea.get("name") != raw.get("name"):
            ciclo = plan["cycle"]
            verde = min(max(ciclo - verde - PERDIDO_CICLO_S, VERDE_MIN * ciclo), VERDE_MAX * ciclo)
        heredados[raw["id"]] = {**plan, "green": verde, "heredado_de": linea["id"]}
    return heredados


def capacidad_pista(cls, plan):
    """Autos por hora y pista que evacúa un tramo.

    Args:
        cls: clase OSM del tramo.
        plan: su plan de semáforo (`ctrl`, `cycle`, `green`), o None.

    Returns:
        Con semáforo, SATURACION_PISTA por la parte verde del ciclo; si no, la capacidad de su clase.
    """
    if plan and plan.get("ctrl") == "signal":
        return SATURACION_PISTA * plan["green"] / plan["cycle"]
    return CAP_PISTA.get(cls, 1200)


def tiempo_por_auto_s(largo, vf, demora_s):
    """Segundos que tarda un auto en recorrer el tramo en cada bin, sin piso de velocidad.

    Args:
        largo: largo del tramo en metros.
        vf: velocidad libre en km/h.
        demora_s: demora por auto en cada bin, en segundos.

    Returns:
        Tiempo a velocidad libre más la demora, por bin.
    """
    return [largo / (vf / 3.6) + d for d in demora_s]


def factor_horizonte(horizonte, tasa):
    """Multiplicador de la demanda de hoy para el año de horizonte.

    Args:
        horizonte: año en que se evalúa el proyecto.
        tasa: crecimiento anual del tránsito, como fracción.

    Returns:
        (1 + tasa) elevado a los años entre ANO_BASE y el horizonte.
    """
    return (1 + tasa) ** (horizonte - ANO_BASE)


def fisica(demanda, cap, plan, largo, vf, cap_efectiva=None):
    """Física de un tramo por bin de 15 min, sin límite de almacenamiento.

    Demora uniforme de Webster en los tramos con semáforo, más la demora aleatoria y de sobresaturación del HCM y la
    cola determinística que se arrastra de un bin al siguiente. La cola aleatoria sale de la fórmula de Akçelik.

    Args:
        demanda: autos por hora que quieren pasar en cada bin.
        cap: capacidad nominal del tramo en autos por hora.
        plan: su plan de semáforo, o `{"ctrl": "free"}`.
        largo: largo en metros.
        vf: velocidad libre en km/h.
        cap_efectiva: capacidad de cada bin cuando la cola de un tramo de adelante bloquea este; sin ella, `cap`.

    Returns:
        Series por bin: `x` (demanda sobre la capacidad nominal), `cola` (autos a la mitad del bin, la hora que muestra
        el reloj), `cola_fin`, `cola_det`, `cola_det_fin`, `cola_azar`, `flujo`, `velocidad` y `demora_s`.
    """
    T = HORAS_BIN
    semaforo = plan and plan.get("ctrl") == "signal"
    if semaforo:
        gc = plan["green"] / plan["cycle"]
        s_veh_s = cap / gc / 3600
        x0 = 0.67 + s_veh_s * plan["green"] / 600
    else:
        x0 = 0.67 + cap / 36000
    t_libre = largo / (vf / 3.6)
    q = 0.0
    out = {"x": [], "cola": [], "cola_fin": [], "cola_det": [], "cola_det_fin": [], "cola_azar": [], "flujo": [], "velocidad": [], "demora_s": []}
    for b, v in enumerate(demanda):
        X = v / cap if cap > 0 else 0.0
        c = cap_efectiva[b] if cap_efectiva else cap
        xc = min(v / c, 1.0) if c > 0 else 0.0
        cT = c * T
        azar = (cT / 4) * ((xc - 1) + math.sqrt((xc - 1) ** 2 + 12 * (xc - x0) / cT)) if xc > x0 else 0.0
        d2 = 900 * T * ((xc - 1) + math.sqrt((xc - 1) ** 2 + 8 * K_HCM * I_HCM * xc / cT)) if c > 0 else 0.0
        d1 = 0.5 * plan["cycle"] * (1 - gc) ** 2 / (1 - xc * gc) if semaforo else 0.0
        r = v - c
        fin = q + r * T
        if fin >= 0:
            area = (q + fin) / 2 * T
        else:
            area = q * (q / -r) / 2 if r < 0 else 0.0
            fin = 0.0
        medio = max(0.0, q + r * T / 2)
        llegados = v * T
        d_det = area / llegados * 3600 if llegados > 0 else 0.0
        demora = d1 + d2 + d_det
        out["x"].append(X)
        out["cola"].append(medio + azar)
        out["cola_fin"].append(fin + azar)
        out["cola_det"].append(medio)
        out["cola_det_fin"].append(fin)
        out["cola_azar"].append(azar)
        out["flujo"].append((q + llegados - fin) / T)
        out["velocidad"].append(max(round(largo / (t_libre + demora) * 3.6, 1), MIN_SPEED))
        out["demora_s"].append(demora)
        q = fin
    return out


def tiempo_ruta(largo, vf, cap, plan, x):
    """Segundos para recorrer un tramo en una hora, con los que se eligen las rutas.

    Args:
        largo: largo en metros.
        vf: velocidad libre en km/h.
        cap: capacidad en autos por hora.
        plan: su plan de semáforo, o `{"ctrl": "free"}`.
        x: grado de saturación medio de la hora.

    Returns:
        Tiempo libre más la demora uniforme y la del HCM con un período de 1 h.
    """
    t = largo / (vf / 3.6)
    if cap <= 0:
        return t * 10
    if plan and plan.get("ctrl") == "signal":
        gc = plan["green"] / plan["cycle"]
        t += 0.5 * plan["cycle"] * (1 - gc) ** 2 / (1 - min(x, 1) * gc)
    t += 900 * ((x - 1) + math.sqrt((x - 1) ** 2 + 8 * K_HCM * I_HCM * x / cap))
    return t


class Tramo:
    def __init__(self, raw, plan=None, factor_demanda=1.0):
        """Un tramo de `network.json` con su plan de semáforo y su demanda de hoy.

        Args:
            raw: el tramo tal como viene en `network.json`.
            plan: su plan de semáforo, o None si no termina en uno.
            factor_demanda: multiplica el flujo de `network.json` (crecimiento hasta el año de horizonte).
        """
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
        self.plan = plan or {"ctrl": "free"}
        # Velocidad de `network.json`: el factor de bus se midió sobre ella.
        self.vel_red = raw["speed"]
        self.demanda_base = [float(f) * factor_demanda for f in raw["flow"]]
        # Las entradas opcionales (paradas de bus) pueden bajar la capacidad del tramo.
        self.factor_capacidad = 1.0
        self.calcular_base()

    def calcular_base(self):
        """Calcula la física del tramo sin límite de almacenamiento con su demanda y su capacidad de hoy."""
        self.base_crudo = fisica(self.demanda_base, self.capacidad(), self.plan, self.largo, self.vf)
        self.usar_base(self.base_crudo)

    def usar_base(self, base):
        """Fija las series de la red de hoy: las de la física del tramo o las que ajusta el derrame de colas."""
        self.base = base
        self.flujo_base = [round(f) for f in self.base["flujo"]]
        self.vel_base = self.base["velocidad"]
        self.x_base = self.base["x"]

    @property
    def cap_pista(self):
        return capacidad_pista(self.cls, self.plan)

    def capacidad(self, pistas=None):
        return self.cap_pista * (pistas or self.pistas) * self.factor_capacidad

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
    def __init__(self, ruta_network, factor_demanda=1.0, entradas=(), horizonte=ANO_BASE):
        """Lee la red, sus planes de semáforo y la demanda de hoy, y calcula la física y el derrame de la red base.

        Args:
            ruta_network: `network.json` de la zona; los planes se leen de ARCHIVO_PLANES en la misma carpeta. Sin ese
                archivo, ningún tramo tiene semáforo.
            factor_demanda: multiplica la demanda de todos los tramos (crecimiento hasta el año de horizonte).
            entradas: entradas opcionales leídas con `entradas.cargar_entradas`; ajustan capacidad y demanda de hoy.
            horizonte: año de evaluación, para las entradas que crecen por tramo.
        """
        data = json.loads(Path(ruta_network).read_text())
        ruta_planes = Path(ruta_network).with_name(ARCHIVO_PLANES)
        id_a_plan = json.loads(ruta_planes.read_text())["segments"] if ruta_planes.exists() else {}
        id_a_plan = {**id_a_plan, **planes_de_aproximacion(data["segments"], id_a_plan)}
        self.bin_s = data["bin_s"]
        self.factor_demanda = factor_demanda
        self.tramos = [Tramo(raw, id_a_plan.get(raw["id"]), factor_demanda) for raw in data["segments"]]
        self.por_id = {t.id: i for i, t in enumerate(self.tramos)}
        self.horizonte, self.ano_base = horizonte, ANO_BASE
        for i in ajustar_red(self, entradas):
            self.tramos[i].calcular_base()
        self._construir_grafo()
        self._construir_alimentadores()
        almacen = [t.largo * t.pistas / ESPACIO_COLA_M for t in self.tramos]
        crudos = [t.base_crudo for t in self.tramos]
        self.base_derrame = self.derramar(crudos, [t.demanda_base for t in self.tramos], [t.capacidad() for t in self.tramos], almacen)
        for i, f in self.base_derrame.items():
            self.tramos[i].usar_base(f)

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
        km = [0.0] * BINS
        for tramo in self.tramos:
            for b, demanda in enumerate(tramo.demanda_base):
                km[b] += demanda * tramo.largo
        tope = max(km) or 1.0
        return [v / tope for v in km]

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
        """Copia de la red con calles nuevas de doble sentido, con su capacidad, su almacenamiento y su demanda de hoy.

        El modelo no parte los tramos: cada calle nueva se une por el cruce más cercano de la calle donde empieza y de
        la calle donde termina, y sus extremos se mueven a esos cruces. Los tramos y los nodos de hoy conservan sus
        índices. La red de hoy se vuelve a derramar con las calles nuevas; los tramos cuya situación de hoy cambia se
        copian, así la red original no cambia.

        Args:
            calles: lista de `{"id", "puntos": [[lon, lat], ...]}`, en el orden en que se dibujaron.

        Returns:
            La red nueva. No se agrega una calle que no toca la red en sus dos extremos o que empieza y termina
            en el mismo cruce.
        """
        red = copy.copy(self)
        for cache in ("_s_por_m", "_nodo_a_conector", "_conectores"):
            red.__dict__.pop(cache, None)
        red.tramos = list(self.tramos)
        red.por_id = dict(self.por_id)
        red.arcos = list(self.arcos)
        red.salientes = [lista[:] for lista in self.salientes]
        red.entrantes = [lista[:] for lista in self.entrantes]
        red.empalmes = dict(self.empalmes)
        flujo = [CALLE_NUEVA_VEH_H * parte / self.factor_demanda for parte in self.perfil_dia()]
        for calle in calles:
            puntos = [tuple(p) for p in calle["puntos"]]
            desde, hasta = red.nodo_de_empalme(puntos[0]), red.nodo_de_empalme(puntos[-1])
            if desde is None or hasta is None or desde == hasta:
                continue
            linea = [red.nodos[desde]] + puntos[1:-1] + [red.nodos[hasta]]
            for sentido, trazado, u, v in (("fwd", linea, desde, hasta), ("bwd", linea[::-1], hasta, desde)):
                raw = {
                    "id": f"{calle['id']}-{sentido}",
                    "name": "Calle nueva",
                    "cls": "residential",
                    "vf": CALLE_NUEVA_KMH,
                    "lanes": 1,
                    "coords": [c for p in trazado for c in p],
                    "speed": [CALLE_NUEVA_KMH] * BINS,
                    "flow": flujo,
                    "nueva": True,
                }
                tramo = Tramo(raw, factor_demanda=self.factor_demanda)
                ti = len(red.tramos)
                red.tramos.append(tramo)
                red.por_id[tramo.id] = ti
                red.empalmes[ti] = [desde, hasta]
                red.salientes[u].append(len(red.arcos))
                red.entrantes[v].append(len(red.arcos))
                red.arcos.append((u, v, ti, tramo.largo))
        red._construir_alimentadores()
        almacen = [t.largo * t.pistas / ESPACIO_COLA_M for t in red.tramos]
        crudos = [t.base_crudo for t in red.tramos]
        red.base_derrame = red.derramar(crudos, [t.demanda_base for t in red.tramos], [t.capacidad() for t in red.tramos], almacen)
        for i in set(red.base_derrame) | set(self.base_derrame):
            tramo = copy.copy(red.tramos[i])
            tramo.usar_base(red.base_derrame.get(i, tramo.base_crudo))
            red.tramos[i] = tramo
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

    def _construir_alimentadores(self):
        """Tramos que terminan donde empieza cada tramo, sin el sentido contrario de la misma vía.

        Si uno es la misma calle, la cola sigue derecho por él; si no, se reparte entre todos según su flujo.
        """
        fin_a_tramos = {}
        for j, tramo in enumerate(self.tramos):
            fin_a_tramos.setdefault(tramo.puntos[-1], []).append(j)
        self.alimentadores = []
        for tramo in self.tramos:
            osm = tramo.id.rsplit("-", 1)[0]
            otros = [j for j in fin_a_tramos.get(tramo.puntos[0], []) if self.tramos[j].id.rsplit("-", 1)[0] != osm]
            misma = [j for j in otros if tramo.nombre and self.tramos[j].nombre == tramo.nombre]
            self.alimentadores.append(misma[:1] or otros)

    def derramar(self, crudos, demandas, capacidades, almacen, planes=None):
        """Limita la cola de cada tramo a lo que cabe en él y guarda el resto en los tramos que lo alimentan.

        Primera pasada: la cola que sobra en un tramo sigue derecho por la misma calle o, si no hay, se reparte entre los
        tramos que llegan según su flujo, hasta NIVELES_DERRAME tramos atrás. Los autos retenidos bloquean el tramo que
        los recibe: su capacidad baja en la parte de su almacenamiento que ocupan, aplicada solo al flujo que no va al
        tramo lleno (la espera del que sí va ya está en la cola de ese tramo), y se recalcula su física. Segunda
        pasada: lo que ese bloqueo agrega y ya no cabe se reparte igual una vez más. Lo que no cabe en la cadena queda
        como `no_cabe` (autos que en la realidad esperan más atrás o cambian de ruta).

        Args:
            crudos: física de cada tramo sin límite de almacenamiento (`fisica`).
            demandas: autos por hora que quieren pasar por cada tramo, por bin.
            capacidades: capacidad nominal de cada tramo.
            almacen: autos que caben detenidos en cada tramo.
            planes: plan de control de cada tramo en el escenario; sin él, el de la red.

        Returns:
            Por cada tramo que cambia, su física con las claves de `fisica` más `cola` (autos detenidos sobre el tramo,
            propios y retenidos), `cola_cadena` (su cola propia más la parte guardada aguas arriba), `no_cabe` y
            `demanda_entra` (llegadas que alcanzan a entrar al tramo en cada bin).
        """
        fuentes = [i for i, f in enumerate(crudos) if max(f["cola"]) > almacen[i]]
        if not fuentes:
            return {}
        propia = {i: crudos[i]["cola"] for i in fuentes}
        retenidos = {}
        # Parte del flujo de cada tramo que va al tramo lleno: su espera ya se cuenta en la cola de ese tramo.
        cuota_hacia = {}
        guardado = {i: [0.0] * BINS for i in fuentes}

        def cola_propia(j, b):
            return propia[j][b] if j in propia else crudos[j]["cola"][b]

        def empujar(i, exceso, b, nivel):
            alimentadores = self.alimentadores[i]
            if nivel == 0 or not alimentadores:
                return exceso
            pesos = [max(demandas[j][b], 1e-6) for j in alimentadores]
            total = sum(pesos)
            resto = 0.0
            for j, w in zip(alimentadores, pesos):
                parte = exceso * w / total
                fila = retenidos.setdefault(j, [0.0] * BINS)
                hacia = cuota_hacia.setdefault(j, [0.0] * BINS)
                hacia[b] = max(hacia[b], min(1.0, demandas[i][b] * w / total / max(demandas[j][b], 1e-6)))
                cabe = max(0.0, almacen[j] - min(cola_propia(j, b), almacen[j]) - fila[b])
                entra = min(parte, cabe)
                fila[b] += entra
                if parte > entra:
                    resto += empujar(j, parte - entra, b, nivel - 1)
            return resto

        def pasada(excesos):
            for b in range(BINS):
                for i in sorted(excesos, key=lambda i: -excesos[i][b]):
                    if excesos[i][b] > 0:
                        guardado.setdefault(i, [0.0] * BINS)[b] += excesos[i][b] - empujar(i, excesos[i][b], b, NIVELES_DERRAME)

        def bloquear(js):
            for j in js:
                tramo = self.tramos[j]
                # Los retenidos esperan en una pista, la que lleva al tramo lleno; las demás siguen descargando.
                pistas = round(almacen[j] * ESPACIO_COLA_M / max(tramo.largo, 1)) or 1
                efectiva = [
                    capacidades[j] * (1 - (1 - p) * min(BLOQUEO_MAX, r * pistas / almacen[j] if almacen[j] else 0.0) / pistas)
                    for r, p in zip(retenidos[j], cuota_hacia[j])
                ]
                plan = planes[j] if planes else tramo.plan
                crudo = fisica(demandas[j], capacidades[j], plan, tramo.largo, tramo.vf, efectiva)
                anterior[j] = propia.get(j, crudos[j]["cola"])
                propia[j] = crudo["cola"]
                fisicas[j] = crudo

        anterior, fisicas = {}, {}
        pasada({i: [q - almacen[i] for q in crudos[i]["cola"]] for i in fuentes})
        primeros = {j: r[:] for j, r in retenidos.items()}
        bloquear(primeros)
        segundos = {}
        for j in primeros:
            libre = [almacen[j] - r for r in retenidos[j]]
            segundos[j] = [propia[j][b] - max(anterior[j][b], libre[b]) for b in range(BINS)]
        pasada(segundos)
        bloquear([j for j, r in retenidos.items() if r != primeros.get(j)])

        finales = {}
        for i in set(fuentes) | set(retenidos):
            f = dict(fisicas.get(i, crudos[i]))
            r = retenidos.get(i, [0.0] * BINS)
            propia_i = propia.get(i, crudos[i]["cola"])
            g = guardado.get(i, [0.0] * BINS)
            cadena = [min(q, max(0.0, almacen[i] - rb)) + gb for q, rb, gb in zip(propia_i, r, g)]
            f["cola_cadena"] = cadena
            f["no_cabe"] = [q - c for q, c in zip(propia_i, cadena)]
            f["cola"] = [min(q + rb, almacen[i]) for q, rb in zip(propia_i, r)]
            # Llegadas que entran al tramo: las que la cola nominal deja fuera esperan atrás y entran cuando se libera lugar.
            fuera = [max(0.0, q - almacen[i]) for q in crudos[i]["cola_det_fin"]]
            f["demanda_entra"] = [
                max(0.0, v - (fuera[b] - (fuera[b - 1] if b else 0.0)) / HORAS_BIN) for b, v in enumerate(demandas[i])
            ]
            finales[i] = f
        return finales
