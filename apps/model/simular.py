import math

from red import (
    ARTERIALES,
    BINS,
    ESPACIO_COLA_M,
    LOCALES,
    NIVELES_DERRAME,
    PERDIDO_CICLO_S,
    SIN_OBRAS,
    VERDE_MIN,
    capacidad_pista,
    distancia_a_linea_m,
    distancia_m,
    fisica,
    tiempo_por_auto_s,
    tiempo_ruta,
)

INCREMENTOS = 4
SEGUNDOS_HORA = 3600
# Visitas por hora del día laboral relativas a la hora punta; el mall abre de 10:00 a 22:00.
PERFIL_MALL = {10: 0.35, 11: 0.5, 12: 0.65, 13: 0.75, 14: 0.65, 15: 0.6, 16: 0.65, 17: 0.8, 18: 0.95, 19: 1.0, 20: 0.8, 21: 0.5, 22: 0.15}
DISTRIBUCION = {"externa": 0.7, "sur": 0.35, "oriente": 0.2, "poniente": 0.15, "norte": 0.3}
# Supuesto: los viajes internos de la comuna salen y llegan a la red por la calle colectora o arterial más cercana a la
# zona (como un conector de centroide); la última cuadra local hasta cada casa no se modela.
CLASES_CONECTOR = {"trunk", "primary", "secondary", "tertiary"}
RADIO_CONECTOR_M = 800
# Supuesto: los viajes del proyecto cuentan cada minuto en una calle local como PENALIDAD_LOCAL minutos, salvo a menos de
# RADIO_LIBRE_ACCESO_M del acceso, por donde tienen que pasar para entrar y salir.
PENALIDAD_LOCAL = 3
RADIO_LIBRE_ACCESO_M = 300
# Supuesto: si la calle de acceso tiene calzadas separadas, el acceso conecta con la del otro sentido si pasa a menos de esto del sitio.
RADIO_OTRA_CALZADA_M = 250
# Un semáforo nuevo toma las calles que llegan a menos de esta distancia de su punto.
RADIO_SEMAFORO_M = 30
IMPORTANCIA = {"residential": 1, "unclassified": 1, "tertiary": 2, "secondary": 3, "primary": 4, "trunk": 5}
# Plan de un semáforo nuevo: el ciclo de 90 s de casi todos los planes de `signal_plan.json`, dos fases y el mismo
# tiempo perdido por ciclo (entreverdes). El verde útil se reparte según la demanda por pista de cada fase.
CICLO_SEMAFORO_NUEVO_S = 90
# Un cierre dibujado toma los tramos cuyo punto medio queda a menos de esto de su trazado y que van en su dirección
# (coseno del ángulo entre los dos, en valor absoluto, de al menos COSENO_PARALELO: menos de 45°).
RADIO_CIERRE_M = 15
COSENO_PARALELO = 0.7
# Supuesto: los desvíos de un cierre se cargan hasta este grado de saturación en cada bin. Lo que no cabe no se desvía:
# son viajes que se suprimen o cambian de hora (demanda que se ajusta a la capacidad que queda), y se informan aparte.
SATURACION_MAX_DESVIO = 1.0


def coseno(a0, a1, b0, b1):
    """Coseno del ángulo entre la dirección de a0 a a1 y la de b0 a b1 (lon, lat); 1 si alguna no tiene largo."""
    kx = math.cos(math.radians(a0[1]))
    ax, ay = (a1[0] - a0[0]) * kx, a1[1] - a0[1]
    bx, by = (b1[0] - b0[0]) * kx, b1[1] - b0[1]
    norma = math.hypot(ax, ay) * math.hypot(bx, by)
    return (ax * bx + ay * by) / norma if norma else 1.0


def cuota_entrada(hora, cuota=None):
    """Parte de los viajes de la hora que llegan al proyecto; el resto sale. `cuota` puede fijarla o darla por hora."""
    if isinstance(cuota, (int, float)):
        return cuota
    if isinstance(cuota, dict):
        return cuota.get(str(hora), 0.5)
    if hora < 15:
        return 0.6
    if hora < 20:
        return 0.5
    return 0.35


def punto(spec_punto):
    return (spec_punto["lon"], spec_punto["lat"])


def rumbo(sitio, p):
    dx = (p[0] - sitio[0]) * math.cos(math.radians(sitio[1]))
    dy = p[1] - sitio[1]
    angulo = math.degrees(math.atan2(dx, dy)) % 360
    if angulo < 45 or angulo >= 315:
        return "norte"
    if angulo < 135:
        return "oriente"
    if angulo < 225:
        return "sur"
    return "poniente"


def zonas(red, sitio, distribucion):
    """Orígenes y destinos de los viajes del mall: entradas a la red por punto cardinal y nodos internos."""
    lons = [p[0] for p in red.nodos]
    lats = [p[1] for p in red.nodos]
    borde = (min(lons), min(lats), max(lons), max(lats))
    capacidad_nodo = {}
    internos = []
    for u, v, ti, _ in red.arcos:
        tramo = red.tramos[ti]
        for n in (u, v):
            lon, lat = red.nodos[n]
            al_borde = min(
                distancia_m((lon, lat), (borde[0], lat)),
                distancia_m((lon, lat), (borde[2], lat)),
                distancia_m((lon, lat), (lon, borde[1])),
                distancia_m((lon, lat), (lon, borde[3])),
            )
            if tramo.cls in ARTERIALES and al_borde < 200:
                capacidad_nodo[n] = max(capacidad_nodo.get(n, 0), tramo.capacidad())
            elif tramo.cls in LOCALES | {"tertiary"} and al_borde > 400:
                internos.append(n)
    grupos = {}
    for n, cap in capacidad_nodo.items():
        grupos.setdefault(rumbo(sitio, red.nodos[n]), []).append((n, cap))
    pesos = {}
    for direccion, nodos in grupos.items():
        total = sum(cap for _, cap in nodos)
        for n, cap in nodos:
            pesos[n] = pesos.get(n, 0) + distribucion["externa"] * distribucion[direccion] * cap / total
    internos = sorted(set(internos))[::7]
    for n in internos:
        conector = conector_cercano(red, n)
        pesos[conector] = pesos.get(conector, 0) + (1 - distribucion["externa"]) / len(internos)
    return pesos


def conector_cercano(red, n):
    """Nodo de una calle colectora o arterial más cercano a un nodo; se guarda por red.

    Args:
        red: la red del modelo.
        n: índice del nodo.

    Returns:
        El nodo de una calle de CLASES_CONECTOR más cercano, dentro de RADIO_CONECTOR_M; si no hay, el mismo n.
    """
    cache = red.__dict__.setdefault("_nodo_a_conector", {})
    if n not in cache:
        conectores = red.__dict__.get("_conectores")
        if conectores is None:
            conectores = sorted({nodo for u, v, ti, _ in red.arcos if red.tramos[ti].cls in CLASES_CONECTOR for nodo in (u, v)})
            red._conectores = conectores
        mejor, dist = n, RADIO_CONECTOR_M
        for c in conectores:
            d = distancia_m(red.nodos[c], red.nodos[n])
            if d < dist:
                mejor, dist = c, d
        cache[n] = mejor
    return cache[n]


class Escenario:
    """Aplica las intervenciones de una especificación sobre la red y calcula velocidad y flujo por tramo.

    Con `sobre`, parte de los autos agregados y los accesos de otro escenario ya simulado que solo tenga generadores.
    """

    def __init__(self, red, spec, escenario, sobre=None):
        self.red = red
        self.sitio = punto(spec["sitio"])
        self.distribucion = {**DISTRIBUCION, **spec.get("distribucion", {})}
        n = len(red.tramos)
        self.pistas = [t.pistas for t in red.tramos]
        self.cap_pct = [0.0] * n
        self.planes = [t.plan for t in red.tramos]
        self.semaforos_nuevos = []
        self.cerrados = set()
        self.desvio_de = {}
        self.desviado = [[0.0] * BINS for _ in range(n)]
        self.suprimido = {}
        self.agregado = [fila[:] for fila in sobre.agregado] if sobre else [[0.0] * BINS for _ in range(n)]
        self.factor_auto = 1.0
        self.restringir_locales = {"penalidad": PENALIDAD_LOCAL, "excepto_radio_m": RADIO_LIBRE_ACCESO_M}
        self.generadores = []
        self.accesos = list(sobre.accesos) if sobre else []
        # Entrada y salida marcadas en el terreno: el arco de cada una y los lados que no quedaron junto a una calle.
        self.puertas = {}
        self.sin_calle = []
        self.entran_hora = {}
        self.salen_hora = {}
        for op in escenario.get("intervenciones", []):
            getattr(self, "_" + op["tipo"])(op)
        self._desviar_cerrados()
        self.tocados = {
            i
            for i in range(n)
            if self.pistas[i] != red.tramos[i].pistas
            or self.cap_pct[i]
            or self.planes[i] is not red.tramos[i].plan
            or i in self.cerrados
            or any(self.desviado[i])
        }
        for generador in self.generadores:
            self._asignar(generador)
        self._resultado()

    def _seleccion(self, op):
        if "tramos" in op:
            seleccion = [self.red.por_id[t] for t in op["tramos"]]
            return seleccion
        radio = op.get("radio_m", math.inf)
        seleccion = [
            i
            for i, t in enumerate(self.red.tramos)
            if op["calle"].lower() in t.nombre.lower()
            and t.cls not in op.get("excluir_cls", [])
            and distancia_m(t.medio, self.sitio) <= radio
        ]
        return seleccion

    def _generador(self, op):
        """Proyecto que agrega viajes. Sus autos llegan y se van por sus `accesos`, que son calles por nombre.

        Con `entrada` o `salida` (`{lon, lat}`), llegan por la calle que pasa frente a la entrada y se van por
        la que pasa frente a la salida.
        """
        sitio = punto(op["sitio"]) if "sitio" in op else self.sitio
        puertas = self._puertas(op, sitio)
        if puertas:
            entra, sale = puertas["entrada"], puertas["salida"]
            self.puertas = puertas
            accesos = sorted({entra["desde"], sale["hasta"]})
            entradas, salidas = [(entra["desde"], entra["tramo"])], [(sale["hasta"], sale["tramo"])]
        else:
            accesos = []
            for acceso in op["accesos"]:
                excluir = set(acceso.get("excluir_cls", []))
                calle = acceso["calle"].lower()
                nodo = self.red.nodo_cercano(
                    sitio,
                    lambda t, calle=calle, excluir=excluir: calle in t.nombre.lower() and t.cls not in excluir,
                    radio_m=acceso.get("radio_m", 500),
                )
                if nodo is None:
                    raise ValueError(f"No hay un tramo de «{acceso['calle']}» cerca del sitio")
                accesos.append(nodo)
                otra = self._otra_calzada(sitio, nodo, calle, excluir)
                if otra is not None:
                    accesos.append(otra)
            entradas = [(nodo, None) for nodo in accesos]
            salidas = entradas
        self.accesos.extend(accesos)
        self.generadores.append({**op, "nodos": accesos, "entradas": entradas, "salidas": salidas, "sitio": sitio})

    def _puertas(self, op, sitio):
        """Arcos por donde entran y salen los autos, según lo marcado en el terreno.

        Un lado sin marcar, o marcado lejos de toda calle, usa el arco del otro.

        Args:
            op: el generador, con `entrada` y `salida` opcionales.
            sitio: centro del terreno.

        Returns:
            `{"entrada": arco, "salida": arco}`, o None si no se marcó nada o nada quedó junto a una calle.
        """
        arcos = {lado: self.red.arco_de_acceso(punto(op[lado]), sitio) for lado in ("entrada", "salida") if op.get(lado)}
        self.sin_calle = sorted(lado for lado, arco in arcos.items() if not arco)
        unidos = [arco for arco in arcos.values() if arco]
        if not unidos:
            return None
        puertas = {"entrada": arcos.get("entrada") or unidos[0], "salida": arcos.get("salida") or unidos[0]}
        return puertas

    def _otra_calzada(self, sitio, nodo, calle, excluir):
        """En una avenida de calzadas separadas, el nodo de la calzada del otro sentido más cercano al sitio.

        Supuesto: el acceso conecta con las dos calzadas (por el bandejón o el semáforo más cercano), como en un IMIV.
        """
        red = self.red
        rumbos = [red.tramos[ti].puntos for u, v, ti, _ in red.arcos if nodo in (u, v) and calle in red.tramos[ti].nombre.lower()]
        if not rumbos:
            return None
        a, b = rumbos[0][0], rumbos[0][-1]
        punto_nodo = red.nodos[nodo]

        def opuesta(t):
            dot = (t.puntos[-1][0] - t.puntos[0][0]) * (b[0] - a[0]) + (t.puntos[-1][1] - t.puntos[0][1]) * (b[1] - a[1])
            return calle in t.nombre.lower() and t.cls not in excluir and dot < 0 and punto_nodo not in t.puntos

        return red.nodo_cercano(sitio, opuesta, radio_m=RADIO_OTRA_CALZADA_M)

    def _editar_tramo(self, op):
        for i in self._seleccion(op):
            self.pistas[i] += op.get("pistas", 0)
            self.cap_pct[i] += op.get("capacidad_pct", 0)

    def _editar_semaforo(self, op):
        """El modelo rápido no tiene intersecciones: un semáforo se representa con la capacidad de los tramos que llegan a él.

        Con "en": "accesos", es un semáforo nuevo en el acceso y suben todos los tramos que llegan.
        Con "tramos": [ids], se le da más verde a esos tramos y los que cruzan pierden la mitad de esa capacidad.
        Con "punto": {lon, lat}, es un semáforo nuevo marcado en el mapa, con su plan (ver `_semaforo_en`).
        """
        if "punto" in op:
            self.semaforos_nuevos.append({"id": op.get("id"), **self._semaforo_en(punto(op["punto"]))})
            return
        pct = op["capacidad_pct"]
        if op.get("en") == "accesos":
            for c in self.accesos:
                centro = self.red.nodos[c]
                for i, t in enumerate(self.red.tramos):
                    if distancia_m(t.puntos[-1], centro) <= op.get("radio_m", 80):
                        self.cap_pct[i] += pct
            return
        for tramo_id in op.get("tramos", []):
            i = self.red.por_id[tramo_id]
            self.cap_pct[i] += pct
            for j in self.cruces(i):
                self.cap_pct[j] -= pct / 2

    def _semaforo_en(self, centro):
        """Semáforo nuevo en un punto del mapa, con un plan de dos fases.

        Las calles que llegan al punto (o pasan por él) sin semáforo reciben un plan de CICLO_SEMAFORO_NUEVO_S: la
        principal (la de mayor jerarquía y flujo) en una fase y las que cruzan en la otra. El verde útil, ciclo menos
        PERDIDO_CICLO_S, se reparte según la mayor demanda por pista de hoy de cada fase, con al menos VERDE_MIN del ciclo
        para cada una. Así la principal pierde capacidad y suma la demora del rojo, y las que cruzan descargan con su
        verde. A media cuadra es un paso peatonal: la calle deja el mínimo para el cruce.

        Returns:
            La calle `principal`, las que `cruzan`, el ciclo y los verdes en segundos. Si el punto no queda sobre una
            calle, `principal` es None y nada cambia.
        """
        calle_a_tramos = {}
        for i, tramo in enumerate(self.red.tramos):
            if tramo.cls in SIN_OBRAS or i in self.cerrados or tramo.distancia_a(centro, RADIO_SEMAFORO_M) == math.inf:
                continue
            sale = distancia_m(tramo.puntos[0], centro) <= RADIO_SEMAFORO_M < distancia_m(tramo.puntos[-1], centro)
            if not sale:
                calle_a_tramos.setdefault(tramo.nombre or tramo.id.rsplit("-", 1)[0], []).append(i)
        if not calle_a_tramos:
            return {"principal": None, "cruzan": [], "ciclo_s": None, "verde_principal_s": None, "verde_cruce_s": None}

        def peso(calle):
            tramos = [self.red.tramos[i] for i in calle_a_tramos[calle]]
            return max(IMPORTANCIA.get(t.cls, 0) for t in tramos), max(max(t.demanda_base) for t in tramos)

        def demanda_por_pista(calle):
            return max(max(self.red.tramos[i].demanda_base) / max(self.pistas[i], 1) for i in calle_a_tramos[calle])

        principal = max(calle_a_tramos, key=peso)
        cruzan = [c for c in calle_a_tramos if c != principal]
        ciclo = CICLO_SEMAFORO_NUEVO_S
        util = ciclo - PERDIDO_CICLO_S
        minimo = VERDE_MIN * ciclo
        carga_principal = demanda_por_pista(principal)
        carga_cruce = max((demanda_por_pista(c) for c in cruzan), default=0.0)
        total = carga_principal + carga_cruce
        verde_principal = min(max(util * carga_principal / total if total else util / 2, minimo), util - minimo)
        for calle, tramos in calle_a_tramos.items():
            verde = verde_principal if calle == principal else util - verde_principal
            for i in tramos:
                if self.planes[i].get("ctrl") != "signal":
                    self.planes[i] = {"ctrl": "signal", "cycle": ciclo, "green": round(verde, 1), "nuevo": True}
        nombre = lambda calle: self.red.tramos[calle_a_tramos[calle][0]].nombre or "calle sin nombre"
        efecto = {
            "principal": nombre(principal),
            "cruzan": sorted({nombre(c) for c in cruzan}),
            "ciclo_s": ciclo,
            "verde_principal_s": round(verde_principal, 1),
            "verde_cruce_s": round(util - verde_principal, 1),
        }
        return efecto

    def _cerrar_tramo(self, op):
        """Cierra tramos al tránsito, por lista de `tramos` o por un trazado `puntos` dibujado a lo largo de la calle.

        Con trazado, cierra los tramos cuyo punto medio queda a menos de RADIO_CIERRE_M de él y que van en su misma
        dirección (en uno u otro sentido); así no cierra las calles que lo cruzan.
        """
        if "tramos" in op:
            self.cerrados.update(self.red.por_id[t] for t in op["tramos"])
            return
        trazado = [tuple(p) for p in op["puntos"]]
        for i, tramo in enumerate(self.red.tramos):
            if tramo.cls in SIN_OBRAS or distancia_a_linea_m(trazado, tramo.medio) > RADIO_CIERRE_M:
                continue
            if abs(coseno(tramo.puntos[0], tramo.puntos[-1], trazado[0], trazado[-1])) >= COSENO_PARALELO:
                self.cerrados.add(i)

    def _desviar_cerrados(self):
        """La demanda de hoy de cada tramo cerrado toma los caminos más rápidos entre sus extremos, sin los cerrados.

        Se asigna en INCREMENTOS partes con los tiempos de la hora más cargada del tramo, recalculados con lo ya
        desviado, así la demanda se reparte entre varios caminos. En cada bin, una parte entra a su camino solo hasta
        que el tramo más cargado del camino llega a SATURACION_MAX_DESVIO; el resto queda en `suprimido`. Si entre los
        extremos del tramo no hay otro camino, el desvío se alarga por la misma calle (ver `_extremos_desvio`); si
        tampoco, toda su demanda queda en `suprimido`.
        """
        if not self.cerrados:
            return
        red = self.red
        for i in sorted(self.cerrados):
            tramo = red.tramos[i]
            pico = max(range(BINS), key=lambda b: tramo.demanda_base[b])
            hora = pico // 4
            extremos = self._extremos_desvio(i, self._tiempos_desvio(hora))
            self.desvio_de[i] = []
            self.suprimido[i] = [0.0] * BINS if extremos else list(tramo.demanda_base)
            for _ in range(INCREMENTOS if extremos else 0):
                origen, destino = extremos
                _, previo = red.dijkstra(origen, self._tiempos_desvio(hora))
                camino = sorted(set(red.camino(destino, previo)))
                self.desvio_de[i].append(camino)
                for b in range(BINS):
                    parte = tramo.demanda_base[b] / INCREMENTOS
                    cabe = min((self._libre_para_desvio(j, b) for j in camino), default=0.0)
                    entra = min(parte, cabe)
                    for j in camino:
                        self.desviado[j][b] += entra
                    self.suprimido[i][b] += parte - entra

    def _libre_para_desvio(self, j, b):
        """Autos por hora que todavía caben en el tramo j en el bin b antes de SATURACION_MAX_DESVIO."""
        return max(0.0, SATURACION_MAX_DESVIO * self.capacidad(j) - self.red.tramos[j].demanda_base[b] - self.desviado[j][b])

    def _extremos_desvio(self, i, tiempos):
        """Nodos de inicio y fin del desvío de un tramo cerrado.

        Parte del inicio del tramo y termina en su fin. Si desde ahí no hay camino (una calzada sin otra salida o sin
        otra llegada junto al cierre), retrocede por los tramos que lo alimentan y avanza por los que siguen, prefiriendo
        la misma calle, hasta NIVELES_DERRAME tramos.

        Returns:
            (origen, destino), o None si no hay ningún par con camino.
        """
        red = self.red
        origenes, k = [], i
        for _ in range(NIVELES_DERRAME):
            origenes.append(next(u for u, _, ti, _ in red.arcos if ti == k))
            if not red.alimentadores[k]:
                break
            k = red.alimentadores[k][0]
        destinos, k = [], i
        for _ in range(NIVELES_DERRAME):
            fin = max((ai for ai, (_, _, ti, _) in enumerate(red.arcos) if ti == k))
            v = red.arcos[fin][1]
            destinos.append(v)
            siguientes = [red.arcos[ai][2] for ai in red.salientes[v] if red.arcos[ai][2] not in self.cerrados]
            misma = [j for j in siguientes if red.tramos[j].nombre and red.tramos[j].nombre == red.tramos[k].nombre]
            if not (misma or siguientes):
                break
            k = (misma or siguientes)[0]
        for origen in origenes:
            distancias, _ = red.dijkstra(origen, tiempos)
            for destino in destinos:
                if distancias[destino] < math.inf:
                    return origen, destino
        return None

    def _s_por_m_hoy(self, hora):
        """Segundos por metro de cada tramo en la red de hoy en esa hora; se calcula una vez por hora y red."""
        bins = range(hora * 4, hora * 4 + 4)
        cache = self.red.__dict__.setdefault("_s_por_m", {})
        if hora not in cache:
            cache[hora] = [
                tiempo_ruta(t.largo, t.vf, t.capacidad(), t.plan, sum(t.x_base[b] for b in bins) / 4) / max(t.largo, 1)
                for t in self.red.tramos
            ]
        return cache[hora]

    def _tiempos_desvio(self, hora):
        """Tiempo de cada arco en la hora, con la demanda de hoy más la ya desviada; los tramos cerrados no se pueden usar."""
        red = self.red
        bins = range(hora * 4, hora * 4 + 4)
        s_por_m = list(self._s_por_m_hoy(hora))
        for j, tramo in enumerate(red.tramos):
            if j in self.cerrados:
                s_por_m[j] = math.inf
            elif any(self.desviado[j][b] for b in bins):
                x = sum(tramo.demanda_base[b] + self.desviado[j][b] for b in bins) / 4 / tramo.capacidad()
                s_por_m[j] = tiempo_ruta(tramo.largo, tramo.vf, tramo.capacidad(), tramo.plan, x) / max(tramo.largo, 1)
        return [largo * s_por_m[ti] for _, _, ti, largo in red.arcos]

    def cruces(self, i):
        """Tramos de otras calles que llegan a la misma intersección donde termina el tramo i."""
        tramo = self.red.tramos[i]
        fin = tramo.puntos[-1]
        osm = tramo.id.rsplit("-", 1)[0]
        cruces = [
            j
            for j, t in enumerate(self.red.tramos)
            if t.id.rsplit("-", 1)[0] != osm
            and not (tramo.nombre and t.nombre == tramo.nombre)
            and distancia_m(t.puntos[-1], fin) <= 30
        ]
        return cruces

    def _reparto_modal(self, op):
        self.factor_auto *= op["factor_auto"]

    def _restringir_paso(self, op):
        self.restringir_locales = op

    def capacidad(self, i):
        tramo = self.red.tramos[i]
        return capacidad_pista(tramo.cls, self.planes[i]) * self.pistas[i] * (1 + self.cap_pct[i] / 100) * tramo.factor_capacidad

    def demanda_de(self, i, b):
        """Autos por hora que quieren pasar por el tramo i en el bin b: los de hoy, los desviados y los del proyecto.

        Args:
            i: índice del tramo.
            b: bin de 15 minutos.

        Returns:
            La demanda en autos por hora; cero en un tramo cerrado.
        """
        if i in self.cerrados:
            return 0.0
        return self.red.tramos[i].demanda_base[b] + self.desviado[i][b] + self.agregado[i][b]

    def _x(self, i, b, extra=0.0):
        return (self.demanda_de(i, b) + extra) / self.capacidad(i)

    def _tiempos(self, hora, extra):
        bins = range(hora * 4, hora * 4 + 4)
        s_por_m = list(self._s_por_m_hoy(hora))
        for i, tramo in enumerate(self.red.tramos):
            if i in self.tocados or extra[i] or any(self.agregado[i][b] for b in bins):
                x = sum(self._x(i, b, extra[i]) for b in bins) / 4
                s_por_m[i] = tiempo_ruta(tramo.largo, tramo.vf, self.capacidad(i), self.planes[i], x) / max(tramo.largo, 1)
        for i in self.cerrados:
            s_por_m[i] = math.inf
        penalidad = self._penalidades()
        tiempos = [largo * s_por_m[ti] * penalidad[ai] for ai, (_, _, ti, largo) in enumerate(self.red.arcos)]
        return tiempos

    def _penalidades(self):
        """Restringir el paso: los viajes del mall evitan las calles locales salvo cerca de los accesos."""
        if hasattr(self, "_penalidad"):
            return self._penalidad
        restriccion = self.restringir_locales
        accesos = [self.red.nodos[a] for a in self.accesos]
        self._penalidad = []
        for _, v, ti, _ in self.red.arcos:
            factor = 1.0
            if restriccion and self.red.tramos[ti].cls in LOCALES:
                cerca = min(distancia_m(self.red.nodos[v], a) for a in accesos) <= restriccion.get("excepto_radio_m", 150)
                if not cerca:
                    factor = restriccion.get("penalidad", 5)
            self._penalidad.append(factor)
        return self._penalidad

    def _asignar(self, generador):
        pesos = zonas(self.red, generador["sitio"], self.distribucion)
        perfil = {int(h): f for h, f in generador.get("perfil", PERFIL_MALL).items()}
        if "veh_h_punta" in generador:
            punta = generador["veh_h_punta"]
        else:
            punta = generador["superficie_m2"] / 100 * generador["tasa_veh_h_100m2"] * self.factor_auto
        self.viajes_hora = {}
        for hora in range(24):
            total = punta * perfil.get(hora, 0)
            if total <= 0:
                continue
            self.viajes_hora[hora] = round(total)
            entrada = cuota_entrada(hora, generador.get("cuota_entrada"))
            self.entran_hora[hora] = total * entrada
            self.salen_hora[hora] = total * (1 - entrada)
            extra = [0.0] * len(self.red.tramos)
            for _ in range(INCREMENTOS):
                tiempos = self._tiempos(hora, extra)
                hacia = [self.red.dijkstra(nodo, tiempos, inverso=True) for nodo, _ in generador["entradas"]]
                desde = [self.red.dijkstra(nodo, tiempos) for nodo, _ in generador["salidas"]]
                lados = ((hacia, generador["entradas"], entrada, True), (desde, generador["salidas"], 1 - entrada, False))
                for arboles, puertas, cuota, inverso in lados:
                    alcanzables = {n: w for n, w in pesos.items() if min(d[n] for d, _ in arboles) < math.inf}
                    suma = sum(alcanzables.values())
                    for n, w in alcanzables.items():
                        k = min(range(len(arboles)), key=lambda j: arboles[j][0][n])
                        flujo = total * cuota * w / suma / INCREMENTOS
                        tramos = set(self.red.camino(n, arboles[k][1], inverso=inverso))
                        # El camino termina en el cruce; de ahí a la puerta el auto pasa por el tramo de enfrente.
                        if puertas[k][1] is not None:
                            tramos.add(puertas[k][1])
                        for ti in tramos:
                            extra[ti] += flujo
            for i, f in enumerate(extra):
                if f:
                    for b in range(hora * 4, hora * 4 + 4):
                        self.agregado[i][b] += f

    def _resultado(self):
        """Física de cada tramo con la demanda del escenario, y luego el límite de almacenamiento y el derrame de colas."""
        red = self.red
        self.demanda = []
        crudos = []
        self.cambiados = set(self.tocados)
        for i, tramo in enumerate(red.tramos):
            if i not in self.tocados and not any(self.agregado[i]):
                crudos.append(tramo.base_crudo)
                self.demanda.append(tramo.demanda_base)
            else:
                self.cambiados.add(i)
                demanda = [self.demanda_de(i, b) for b in range(BINS)]
                self.demanda.append(demanda)
                crudos.append(fisica(demanda, self.capacidad(i), self.planes[i], tramo.largo, tramo.vf))
        if self.cambiados:
            # Un tramo cerrado no guarda cola: la que llega a él sigue hacia atrás.
            almacen = [0.0 if i in self.cerrados else t.largo * self.pistas[i] / ESPACIO_COLA_M for i, t in enumerate(red.tramos)]
            capacidades = [self.capacidad(i) for i in range(len(red.tramos))]
            derrame = red.derramar(crudos, self.demanda, capacidades, almacen, self.planes)
        else:
            derrame = red.base_derrame
        for i in set(derrame) | set(red.base_derrame):
            if i not in self.cambiados and derrame.get(i, crudos[i])["cola"] != red.tramos[i].base["cola"]:
                self.cambiados.add(i)
        self.velocidad, self.flujo, self.x, self.cola, self.cola_fin = [], [], [], [], []
        self.cola_cadena, self.no_cabe, self.demanda_entra, self.tiempo_s = [], [], [], []
        for i, crudo in enumerate(crudos):
            f = derrame.get(i, crudo)
            self.tiempo_s.append(tiempo_por_auto_s(red.tramos[i].largo, red.tramos[i].vf, f["demora_s"]))
            self.velocidad.append(f["velocidad"])
            self.flujo.append([round(v) for v in f["flujo"]])
            self.x.append(f["x"])
            self.cola.append(f["cola"])
            self.cola_fin.append(f["cola_fin"])
            self.cola_cadena.append(f.get("cola_cadena", f["cola"]))
            self.no_cabe.append(f.get("no_cabe", [0.0] * BINS))
            self.demanda_entra.append(f.get("demanda_entra", self.demanda[i]))
        self._sumar_cola_roja()
        # Los autos de hoy de un tramo cerrado tardan lo que tardan, en promedio, sus caminos de desvío con proyecto.
        for i, caminos in self.desvio_de.items():
            if caminos:
                self.tiempo_s[i] = [sum(self.tiempo_s[j][b] for c in caminos for j in c) / len(caminos) for b in range(BINS)]

    def _sumar_cola_roja(self):
        """Suma a la cola informada de cada tramo con semáforo la que se forma en el rojo, q·r / (1 − y).

        q es la llegada hasta la capacidad, r el rojo e y = q / flujo de saturación. La cola sobre el tramo (`cola`) no
        pasa de su almacenamiento; la de la cadena (`cola_cadena`) sí. Solo cambia las colas que se informan: la demora,
        el derrame y el costo social no la usan.
        """
        for i, tramo in enumerate(self.red.tramos):
            plan = self.planes[i]
            capacidad = self.capacidad(i)
            if plan.get("ctrl") != "signal" or i in self.cerrados or capacidad <= 0:
                continue
            verde_sobre_ciclo = plan["green"] / plan["cycle"]
            rojo_s = plan["cycle"] - plan["green"]
            saturacion = capacidad / verde_sobre_ciclo
            almacen = tramo.largo * self.pistas[i] / ESPACIO_COLA_M
            roja = []
            for demanda in self.demanda_entra[i]:
                llegan = min(demanda, capacidad)
                roja.append(llegan / SEGUNDOS_HORA * rojo_s / (1 - llegan / saturacion))
            self.cola[i] = [min(c + r, max(c, almacen)) for c, r in zip(self.cola[i], roja)]
            self.cola_cadena[i] = [c + r for c, r in zip(self.cola_cadena[i], roja)]

    def series_cola(self, i):
        """Lo que el mapa necesita para dibujar los autos y la cola del tramo i.

        Args:
            i: índice del tramo.

        Returns:
            `demand` (autos por hora que entran en cada bin), `capacity` (autos por hora) y `queue_veh` (autos en cola a la
            mitad de cada bin).
        """
        return {
            "demand": [round(v) for v in self.demanda_entra[i]],
            "capacity": 0 if i in self.cerrados else round(self.capacidad(i)),
            "queue_veh": [round(q, 2) for q in self.cola[i]],
        }

    def overlay(self):
        segmentos = [
            {
                "id": self.red.tramos[i].id,
                "lanes": 0 if i in self.cerrados else self.pistas[i],
                "cap_pct": self.cap_pct[i],
                "speed": self.velocidad[i],
                "flow": self.flujo[i],
                "added": [round(v) for v in self.agregado[i]],
                **self.series_cola(i),
            }
            for i in sorted(self.cambiados)
        ]
        return {"bin_s": self.red.bin_s, "segments": segmentos}
