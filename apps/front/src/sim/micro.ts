import type { TwinData } from "../data";
import { pointAt, type PointOnLine } from "../geo";
import {
  buildNet,
  CTRL_EQUAL,
  CTRL_SIGNAL,
  CTRL_YIELD,
  criticalGap,
  controlDelay,
  demandAt,
  demandSoon,
  type Demand,
  type Gate,
  GREEN,
  type MicroNet,
  RED,
  signalState,
  TURN_LEFT,
  TURN_RIGHT,
  TURN_STRAIGHT,
  YELLOW,
  yellowLeft,
} from "./network";
import { carriedQueue, type ModelStream, modelStreams, QUEUE_SPACING_M } from "./modelCars";
import { DAY_S } from "./stream";
import { type BusRun, matchRoutes, stopsByLink } from "./transit";
import { type AccessLane, type Driveway, parkedAt, parkingLoad, type ParkingLoad, planTrips, type ProjectTrips, type TripGate, type TripPlan } from "./trips";

export const CAR_LEN = 4.4;
export const BUS_LEN = 12;
// Velocidad máxima de un bus en calles y en autopistas, en m/s.
const BUS_V = 12.5;
const BUS_V_FAST = 19.5;
// Velocidad media de un bus contando sus detenciones, para repartirlos al partir.
const BUS_MEAN_V = 5.5;
// Modelo de conductor inteligente (IDM): separación detenido, frenado cómodo y tope de frenado.
const S0 = 2;
const S0_WALL = 1;
const B_COMF = 2;
const B_MAX = 8;
// Hasta este frenado el conductor reacciona sin apuro; más fuerte solo si hace falta para no chocar.
const B_EASY = 3;
const LOOK_M = 150;
// Tiempo simulado antes de mostrar los autos, para que se formen las colas en los semáforos.
const WARM_S = 80;
// Motivo de espera de un auto que aguarda en la línea a que su cuadra junte la cola del modelo.
const WHY_QUEUE = 7;
// Cada cuánto se leen las colas del modelo, y lo más que espera el primero de una cola antes de salir igual.
const QUEUE_EVERY_S = 30;
const QUEUE_LEAK_S = 60;
// Metros que quedan libres detrás de la cola, para que sigan entrando autos a la cuadra.
const QUEUE_BACK_M = 8;
const WARM_STEP_S = 0.5;
// Tras un salto de hora se espera a que el reloj se quede quieto antes de partir de nuevo.
const SETTLE_MS = 130;
const FADE_S = 1.2;
// El que sale de un recinto cruza la vereda y entra despacio a la calle; el que llega frena para entrar.
const GATE_DRIFT_M = 6.5;
const GATE_S = 2.2;
const GATE_V = 3.5;
// Los autos del proyecto por dentro del terreno: su velocidad, los segundos en que aparecen o se pierden de
// vista, los metros en que doblan, y la fila que hacen en el portón para salir.
const DRIVE_V = 4;
const PARK_FADE_S = 1.5;
const PARK_TURN_M = 2.5;
const DRIVE_GAP_M = 6.5;
const DRIVE_QUEUE = 6;
const PARKER_GONE = -2;
// Los viajes del proyecto tardan en la simulación cerca del doble que a velocidad libre más la espera media de cada cruce.
const TRIP_SLOW = 2;
// Atraso de llegadas al portón que se acumula a lo más, y adelanto con el que dejan de partir autos de cerca.
const DOOR_DUE_MAX = 8;
const DOOR_DUE_MIN = -2;
// Distancia al portón del primero de los autos que ya vienen llegando al partir, y separación mínima y máxima entre ellos.
const APPROACH_FIRST_M = 24;
const APPROACH_GAP_MIN_M = 16;
const APPROACH_GAP_MAX_M = 95;
const APPROACH_V = 8;
// Hueco en el tránsito de frente que espera el que vira a la izquierda hacia el portón, y velocidad a la que llega si el portón queda pasado el cruce.
const LEFT_IN_GAP_S = 4;
const LEFT_IN_NEAR_M = 40;
const LEFT_IN_V = 5;
// Con los autos de la calle dibujados desde el modelo: salidas a la calle que se guardan a lo más mientras ningún auto
// espera en el portón, autos que van camino a él a la vez y cuánto más seguido que las salidas parten de la boca.
const PLOT_OUT_MAX = 2;
const PLOT_READY = 4;
const PLOT_AT_GATE_M = 3;
const PLOT_LEAVE_AHEAD = 1.5;
const LANE_CHANGE_S = 2.4;
const NONE = -1;
const UNPLANNED = -2;
// Separación mínima entre dos autos de una misma pista: nunca se acercan más que esto.
const GAP_MIN = 0.3;
const STUCK_S = 150;
// Si la calle a la que iba sigue sin espacio después de este rato, el auto toma otra salida del cruce.
const DETOUR_S = 25;
// Un auto detenido dentro de un cruce lo bloquea: se retira antes.
const BOX_STUCK_S = 45;
// Un tramo más corto que esto no da para detenerse: se cruza de una vez junto con el cruce que sigue.
const SHORT_LINK_M = 16;
// Velocidad con la que se llega a un ceda el paso y a un cruce entre calles iguales.
const YIELD_V = 3;
const EQUAL_V = 4.5;

export interface Ghost {
  u: number;
  v: number;
  du: number;
  dv: number;
  speed: number;
  t0: number;
  drift: number;
  /** Índice del recorrido en data.buses si era un bus; -1 si era un auto. */
  bus: number;
  /** Si era un auto del proyecto. */
  project: boolean;
}

/** Acceso del proyecto con camino hacia adentro del terreno: su portón, el camino y si es de entrada, de salida o de las dos. */
export interface ProjectWay {
  gate: TripGate;
  drive: Driveway;
  way: "in" | "out" | "both";
}

/** Auto del proyecto por dentro del terreno, entre el portón de la calle y la boca del estacionamiento. */
export interface Parker {
  /** Puntos (u, v) de su camino, uno tras otro, y los metros acumulados hasta cada uno. */
  path: number[];
  cum: number[];
  /** Metros recorridos. */
  s: number;
  /** Salida de la red a la que va, si está saliendo; -1 si viene llegando. */
  dest: number;
  /** Segundos que le quedan a la vista al que llegó a la boca, mientras se pierde dentro del edificio. */
  rest: number;
  /** Segundos que lleva a la vista. */
  age: number;
}

function byLeft(a: Parker, b: Parker): number {
  return a.cum[a.cum.length - 1] - a.s - (b.cum[b.cum.length - 1] - b.s);
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapDay(d: number): number {
  if (d < -DAY_S / 2) return d + DAY_S;
  if (d > DAY_S / 2) return d - DAY_S;
  return d;
}

const poseA: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };
const poseB: PointOnLine = { u: 0, v: 0, du: 0, dv: 0 };

/**
 * Microsimulación del tránsito: cada auto es un agente que sigue al de adelante según el IDM,
 * una ecuación diferencial por vehículo que se integra con el método de Euler.
 */
export class MicroSim {
  readonly net: MicroNet;
  /** Hora simulada, en segundos del día. */
  t = 0;
  /** Falso mientras se calienta la simulación tras partir o saltar de hora. */
  ready = false;
  /** Opacidad general de los autos; sube al terminar de calentar. */
  alpha = 0;
  count = 0;
  top = 0;
  ghosts: Ghost[] = [];
  parkers: Parker[] = [];
  private leaving: Parker[] = [];
  stats = { spawned: 0, fromGates: 0, toGates: 0, lost: 0, stuck: 0, arrived: 0, replanned: 0, clamped: 0, projectIn: 0, projectOut: 0 };

  alive = new Uint8Array(0);
  x = new Float64Array(0);
  v = new Float64Array(0);
  len = new Float32Array(0);
  link = new Int32Array(0);
  lane = new Int32Array(0);
  brake = new Uint8Array(0);
  born = new Float64Array(0);
  /** Lado del portón por el que el auto salió a la calle: 1 derecha, -1 izquierda, 0 si entró por la orilla. */
  side = new Int8Array(0);
  private v0f = new Float32Array(0);
  private amax = new Float32Array(0);
  private headway = new Float32Array(0);
  private next = new Int32Array(0);
  private nextLane = new Int32Array(0);
  private next2 = new Int32Array(0);
  /** Pistas desde las que el auto puede hacer lo que viene al final del arco. */
  private wantLo = new Int32Array(0);
  private wantHi = new Int32Array(0);
  /** Acceso por el que el auto entró al cruce que todavía ocupa; -1 si no ocupa ninguno. */
  private boxOf = new Int32Array(0);
  private turnK = new Uint8Array(0);
  private sinkX = new Float64Array(0);
  /** Lado por el que el auto deja la calle al llegar a su destino: 1 derecha, -1 izquierda, 0 si sale de la red. */
  private sinkSide = new Int8Array(0);
  private prevLink = new Int32Array(0);
  private prevLane = new Int32Array(0);
  private turnV = new Float32Array(0);
  private slowV = new Float32Array(0);
  private slowTo = new Float32Array(0);
  private wait = new Float32Array(0);
  private lcFrom = new Int32Array(0);
  private lcT = new Float32Array(0);
  private lcNext = new Float64Array(0);
  // Datos del paso en curso.
  private lead = new Int32Array(0);
  private off = new Float64Array(0);
  private wall = new Float64Array(0);
  /** Por qué se detiene el auto: 1 rojo, 2 amarillo, 3 ceda el paso, 4 viraje a la izquierda, 5 cruce sin salida, 6 cruce ocupado, 7 paradero. */
  why = new Uint8Array(0);
  private vmax = new Float64Array(0);
  private xp = new Float64Array(0);
  private order = new Int32Array(0);
  /** Paso en que se movió el auto por última vez: nadie avanza dos veces en un mismo paso. */
  private movedAt = new Int32Array(0);
  /** Tramo de recorrido que sigue cada bus; -1 si es un auto. */
  private route = new Int32Array(0);
  private routePos = new Int32Array(0);
  /** Destino del auto si es del proyecto: 0 su portón, k + 1 la salida k de la red; -1 si es un auto cualquiera. */
  dest = new Int32Array(0);
  /** Paradero de la cuadra donde va a parar el bus y cuánto le queda detenido ahí. */
  private stopAt = new Float32Array(0);
  private dwell = new Float32Array(0);

  private readonly laneVeh: number[][];
  private readonly linkCount: Int32Array;
  private readonly linkV0: Float32Array;
  private readonly stop: Uint8Array;
  /** Segundos de amarillo que le quedan a cada acceso con semáforo. */
  private readonly amber: Float32Array;
  /** Brecha que pide cada acceso que cede el paso para entrar al cruce, en segundos. */
  private readonly accept: Float32Array;
  private readonly gap: Float32Array;
  private readonly mgap: Float32Array;
  private readonly gapStep: Int32Array;
  private readonly facing: Float32Array;
  private readonly facingStep: Int32Array;
  private readonly block: Uint8Array;
  private readonly blockStep: Int32Array;
  private readonly lineWait: Float32Array;
  private readonly lineStep: Int32Array;
  private readonly boxCount: Int32Array;
  private readonly grantUntil: Float64Array;
  private readonly grantLink: Int32Array;
  private readonly due: Float32Array;
  private readonly need: Float32Array;
  private readonly gateDue: Float32Array;
  private readonly gateNeed: Float32Array;
  private readonly signalLinks: number[];
  private readonly runs: BusRun[];
  private readonly stops: (Float32Array | null)[];
  private readonly busDue: Float32Array;
  private carsOn = true;
  private busesOn = true;
  private plotOn = true;
  private readonly freeIds: number[] = [];
  private readonly leavers: number[] = [];
  private readonly rand = mulberry(20261206);
  private dem: Demand;
  private demBin = -1;
  private project: TripPlan | null = null;
  private tripDueIn = 0;
  private tripNeedIn = 1;
  private tripDueOut = 0;
  private tripNeedOut = 1;
  // Llegadas que ya debieran haber entrado al terreno y todavía no lo hacen.
  private doorDue = 0;
  // Última vez que un auto esperó para virar a la izquierda hacia el portón.
  private leftHeldAt = -Infinity;
  // Autos del proyecto que el modelo ya puso en la calle frente al portón de salida y que todavía no dejan el terreno.
  private plotOut = 0;
  private parking: ParkingLoad | null = null;
  private stepNo = 0;
  private lastReal = 0;
  private aim = 0;
  private seeded = false;
  /** Cola que el modelo tiene en cada cuadra, y autos que la cuadra junta antes de soltar al primero. */
  private goal: Float32Array;
  private holdAt: Float32Array;
  private goalAt = 0;
  private goalSrc: Map<string, ModelStream> | null = null;
  private linksOfSeg: number[][];
  private stale = false;
  private staleAt = 0;
  /** Autos que recorrieron cada arco, tiempo ocupado y metros recorridos: sirven para comparar con los datos. */
  readonly passes: Uint32Array;
  readonly occupied: Float64Array;
  readonly travelled: Float64Array;

  constructor(data: TwinData) {
    const net = buildNet(data);
    this.net = net;
    this.laneVeh = Array.from({ length: net.nLanes }, () => []);
    this.linkCount = new Int32Array(net.nLinks);
    this.linkV0 = new Float32Array(net.nLinks);
    // Entre cruces se anda a la velocidad libre de la calle: la congestión la arman las colas.
    for (let l = 0; l < net.nLinks; l++) this.linkV0[l] = Math.max(data.segments[net.seg[l]].vf, 6) / 3.6;
    this.goal = new Float32Array(net.nLinks);
    this.holdAt = new Float32Array(net.nLinks).fill(-1);
    this.linksOfSeg = data.segments.map(() => []);
    for (let l = 0; l < net.nLinks; l++) this.linksOfSeg[net.seg[l]].push(l);
    this.stop = new Uint8Array(net.nLinks);
    this.amber = new Float32Array(net.nLinks);
    this.accept = new Float32Array(net.nLinks);
    for (let l = 0; l < net.nLinks; l++) this.accept[l] = criticalGap(net, l);
    this.gap = new Float32Array(net.nLinks);
    this.mgap = new Float32Array(net.nLinks);
    this.gapStep = new Int32Array(net.nLinks).fill(-1);
    this.facing = new Float32Array(net.nLinks);
    this.facingStep = new Int32Array(net.nLinks).fill(-1);
    this.block = new Uint8Array(net.nLinks);
    this.blockStep = new Int32Array(net.nLinks).fill(-1);
    this.lineWait = new Float32Array(net.nLinks);
    this.lineStep = new Int32Array(net.nLinks).fill(-1);
    this.boxCount = new Int32Array(net.nLinks);
    this.grantUntil = new Float64Array(net.nNodes);
    this.grantLink = new Int32Array(net.nNodes).fill(-1);
    this.due = new Float32Array(net.nLinks);
    this.need = new Float32Array(net.nLinks);
    this.gateDue = new Float32Array(net.nLinks);
    this.gateNeed = new Float32Array(net.nLinks);
    this.passes = new Uint32Array(net.nLinks);
    this.occupied = new Float64Array(net.nLinks);
    this.travelled = new Float64Array(net.nLinks);
    this.signalLinks = [];
    for (let l = 0; l < net.nLinks; l++) if (net.ctrl[l] === CTRL_SIGNAL) this.signalLinks.push(l);
    this.runs = matchRoutes(net);
    this.stops = stopsByLink(net);
    this.busDue = new Float32Array(this.runs.length);
    this.dem = demandAt(net, 0);
    this.grow(4096);
  }

  /**
   * Qué vehículos participan en la simulación; al cambiar, parte de nuevo. Con `plot` y sin autos, los de la calle se
   * dibujan desde el modelo y aquí solo van los del proyecto por dentro del terreno.
   */
  show(cars: boolean, buses: boolean, plot = cars) {
    const inside = cars || plot;
    if (cars !== this.carsOn || buses !== this.busesOn) {
      this.carsOn = cars;
      this.busesOn = buses;
      this.plotOn = inside;
      this.seeded = false;
    } else if (inside !== this.plotOn) {
      // Los buses siguen como iban: solo aparecen o se van los autos del terreno.
      this.plotOn = inside;
      this.parkers.length = 0;
      if (inside && this.seeded) this.seedProject();
    }
  }

  /** Índice en data.buses del recorrido del bus; -1 si es un auto. */
  busOf(i: number): number {
    const r = this.route[i];
    return r < 0 ? -1 : this.runs[r].route;
  }

  /**
   * Fija el proyecto cuyos autos se simulan, o ninguno. Sus autos quedan repartidos por sus rutas
   * de inmediato; los del proyecto anterior siguen como autos cualquiera.
   */
  setProject(trips: ProjectTrips | null) {
    this.dest.fill(-1);
    this.project = trips ? planTrips(this.net, trips, this.linkV0) : null;
    this.parking = trips ? parkingLoad(trips) : null;
    this.parkers.length = 0;
    this.tripDueIn = 0;
    this.tripDueOut = 0;
    this.doorDue = 0;
    this.leftHeldAt = -Infinity;
    this.plotOut = 0;
    if (this.seeded) this.seedProject();
  }

  /** Si el proyecto tiene un paso por donde sus autos entran al terreno o salen de él. */
  get hasPlot(): boolean {
    return Boolean(this.project?.driveIn || this.project?.driveOut);
  }

  /**
   * Carga del estacionamiento del proyecto a una hora del día.
   *
   * Args:
   *   t: segundos del día.
   *
   * Returns:
   *   Los autos adentro y los que caben; null si el proyecto no tiene estacionamiento a la vista.
   */
  parked(t: number): { cars: number; capacity: number } | null {
    if (!this.parking || !this.hasPlot) return null;
    return { cars: parkedAt(this.parking, t), capacity: this.parking.capacity };
  }

  /**
   * Dónde quedan los portones del proyecto a lo largo de sus tramos, en metros desde el inicio del tramo: con los
   * autos dibujados desde el modelo, ahí dejan la calle los que llegan y vuelven a ella los que salen. Cada lado es
   * null si no tiene paso hacia adentro.
   */
  get plotGates(): { in: { seg: number; s: number } | null; out: { seg: number; s: number } | null; trips: ProjectTrips } | null {
    const plan = this.project;
    if (!plan) return null;
    const net = this.net;
    return {
      in: plan.driveIn && plan.laneIn ? { seg: net.seg[plan.gate.link], s: net.s0[plan.gate.link] + plan.laneIn.x } : null,
      out: plan.driveOut && plan.laneOut ? { seg: net.seg[plan.gateOut.link], s: net.s0[plan.gateOut.link] + plan.laneOut.x } : null,
      trips: plan.trips,
    };
  }

  /**
   * Con los autos de la calle dibujados desde el modelo, un auto del proyecto llegó a su portón y entra al terreno.
   *
   * Args:
   *   from: dónde iba por la calle, frente al portón.
   */
  enterPlot(from: PointOnLine) {
    const plan = this.project;
    if (!plan?.driveIn || !plan.laneIn || this.carsOn || !this.plotOn || !this.ready) return;
    this.parkFrom(from, plan.driveIn, plan.laneIn);
    this.stats.projectIn++;
  }

  /**
   * Con los autos de la calle dibujados desde el modelo, un auto del proyecto apareció en la calle frente al portón de
   * salida: deja el terreno el que esperaba en el portón o, si no hay ninguno, el próximo que llegue a él.
   */
  leavePlot() {
    if (!this.project?.laneOut || this.carsOn || !this.plotOn || !this.ready) return;
    let first = -1;
    let left = PLOT_AT_GATE_M;
    for (let k = 0; k < this.parkers.length; k++) {
      const p = this.parkers[k];
      const togo = p.cum[p.cum.length - 1] - p.s;
      if (p.dest >= 0 && togo < left) {
        first = k;
        left = togo;
      }
    }
    if (first < 0) {
      this.plotOut = Math.min(this.plotOut + 1, PLOT_OUT_MAX);
      return;
    }
    this.parkers.splice(first, 1);
    this.stats.projectOut++;
  }

  /** Portón por el que entran y salen los autos del proyecto. */
  get projectGate(): TripGate | null {
    return this.project?.gate ?? null;
  }

  /** Plan de rutas del proyecto simulado; null si no hay proyecto. */
  get projectPlan(): TripPlan | null {
    return this.project;
  }

  /**
   * Portones del proyecto cuando su entrada y su salida se marcaron en el terreno, con sus viajes por hora;
   * null si el proyecto usa el acceso que eligió el modelo.
   */
  get projectGates(): { in: TripGate; out: TripGate; trips: ProjectTrips } | null {
    const plan = this.project;
    return plan?.trips.gates ? { in: plan.gate, out: plan.gateOut, trips: plan.trips } : null;
  }

  /** Accesos del proyecto por los que sus autos entran al terreno y salen de él, para dibujar su paso hasta el edificio. */
  get projectDrives(): ProjectWay[] {
    const plan = this.project;
    if (!plan) return [];
    const { driveIn, driveOut } = plan;
    if (driveIn && driveIn === driveOut) return [{ gate: plan.gate, drive: driveIn, way: "both" }];
    const ways: ProjectWay[] = [];
    if (driveIn) ways.push({ gate: plan.gate, drive: driveIn, way: "in" });
    if (driveOut) ways.push({ gate: plan.gateOut, drive: driveOut, way: "out" });
    return ways;
  }

  /** Autos del proyecto que van circulando: los que llegan y los que se van. */
  projectCars(): { arriving: number; leaving: number } {
    let arriving = 0;
    let leaving = 0;
    for (let i = 0; i < this.top; i++) {
      if (!this.alive[i] || this.dest[i] < 0) continue;
      if (this.dest[i] === 0) arriving++;
      else leaving++;
    }
    return { arriving, leaving };
  }

  private grow(cap: number) {
    const f64 = (old: Float64Array) => {
      const next = new Float64Array(cap);
      next.set(old);
      return next;
    };
    const f32 = (old: Float32Array) => {
      const next = new Float32Array(cap);
      next.set(old);
      return next;
    };
    const i32 = (old: Int32Array) => {
      const next = new Int32Array(cap);
      next.set(old);
      return next;
    };
    const u8 = (old: Uint8Array) => {
      const next = new Uint8Array(cap);
      next.set(old);
      return next;
    };
    const i8 = (old: Int8Array) => {
      const next = new Int8Array(cap);
      next.set(old);
      return next;
    };
    this.alive = u8(this.alive);
    this.brake = u8(this.brake);
    this.side = i8(this.side);
    this.sinkSide = i8(this.sinkSide);
    this.turnK = u8(this.turnK);
    this.why = u8(this.why);
    this.x = f64(this.x);
    this.v = f64(this.v);
    this.born = f64(this.born);
    this.sinkX = f64(this.sinkX);
    this.lcNext = f64(this.lcNext);
    this.off = f64(this.off);
    this.wall = f64(this.wall);
    this.vmax = f64(this.vmax);
    this.xp = f64(this.xp);
    this.len = f32(this.len);
    this.v0f = f32(this.v0f);
    this.amax = f32(this.amax);
    this.headway = f32(this.headway);
    this.turnV = f32(this.turnV);
    this.slowV = f32(this.slowV);
    this.slowTo = f32(this.slowTo);
    this.wait = f32(this.wait);
    this.lcT = f32(this.lcT);
    this.link = i32(this.link);
    this.lane = i32(this.lane);
    this.next = i32(this.next);
    this.nextLane = i32(this.nextLane);
    this.next2 = i32(this.next2);
    this.wantLo = i32(this.wantLo);
    this.wantHi = i32(this.wantHi);
    this.boxOf = i32(this.boxOf);
    this.prevLink = i32(this.prevLink);
    this.prevLane = i32(this.prevLane);
    this.lcFrom = i32(this.lcFrom);
    this.lead = i32(this.lead);
    this.order = i32(this.order);
    this.movedAt = i32(this.movedAt);
    this.route = i32(this.route);
    this.dest = i32(this.dest);
    this.routePos = i32(this.routePos);
    this.stopAt = f32(this.stopAt);
    this.dwell = f32(this.dwell);
  }

  /** Los flujos de los tramos cambiaron, por ejemplo al simular un proyecto. */
  invalidate() {
    this.net.demand.clear();
    this.demBin = -1;
  }

  private useDemand() {
    const meta = this.net.data.meta;
    const bin = Math.floor(this.t / meta.bin_s) % meta.bins;
    if (bin === this.demBin) return;
    // Sobre la marcha sigue con la demanda anterior hasta que la del intervalo nuevo esté lista.
    const next = this.demBin < 0 ? demandAt(this.net, bin) : demandSoon(this.net, bin, 2);
    if (!next) return;
    this.dem = next;
    this.demBin = bin;
  }

  /**
   * Lee la cola que el modelo tiene en cada tramo y la reparte entre sus cuadras, desde la última hacia atrás. Mientras
   * una cuadra tenga menos autos que su cola más los que vienen andando, los primeros esperan en la línea de detención.
   */
  private useQueues(force = false) {
    const streams = this.carsOn ? modelStreams(this.net.data) : null;
    if (!force) {
      if (streams === this.goalSrc && Math.abs(wrapDay(this.t - this.goalAt)) < QUEUE_EVERY_S) return;
      // Las series llegaron con los autos ya en la calle: se parte de nuevo, con las colas armadas.
      if (streams && !this.goalSrc) this.seeded = false;
    }
    this.goalSrc = streams;
    this.goalAt = this.t;
    this.goal.fill(0);
    this.holdAt.fill(-1);
    if (!streams) return;
    const net = this.net;
    const segs = net.data.segments;
    for (let si = 0; si < segs.length; si++) {
      const stream = streams.get(segs[si].id);
      if (!stream) continue;
      let left = carriedQueue(stream, this.t);
      const links = this.linksOfSeg[si];
      for (let k = links.length - 1; k >= 0 && left >= 1; k--) {
        const l = links[k];
        const lanes = net.lanes[l];
        const span = net.len[l] - net.a[l] - net.b[l];
        const fits = lanes * Math.floor((span - QUEUE_BACK_M) / QUEUE_SPACING_M);
        if (fits < 1) continue;
        const queue = Math.min(left, fits);
        left -= queue;
        const free = Math.max(0, span - (queue / lanes) * (CAR_LEN + S0));
        this.goal[l] = queue;
        this.holdAt[l] = queue + (this.dem.flow[l] / 3600) * (free / this.linkV0[l]);
      }
    }
  }

  private slotOf(l: number, j: number): number {
    const net = this.net;
    for (let k = net.turnStart[l]; k < net.turnStart[l + 1]; k++) if (net.turnTo[k] === j) return k;
    return -1;
  }

  /**
   * Sortea el arco siguiente a `l`, o NONE si el viaje termina ahí: en una de sus fuentes o al salir
   * de la red. Con `through` el auto no entra a ninguna fuente del arco.
   */
  private draw(l: number, through = false): number {
    const net = this.net;
    const k0 = net.turnStart[l];
    const k1 = net.turnStart[l + 1];
    if (!through && this.dem.ends[l] > 0 && this.rand() < this.dem.ends[l]) return NONE;
    if (k0 === k1 || this.dem.sink[l]) return NONE;
    const r = this.rand();
    let j = net.turnTo[k1 - 1];
    for (let k = k0; k < k1; k++) {
      if (this.dem.cum[k] > r) {
        j = net.turnTo[k];
        break;
      }
    }
    // Si la calle que sigue está en taco, parte de los autos toma la salida más despejada del cruce.
    if (net.len[j] >= 40) {
      const fill = this.fill(j);
      if (fill > 0.55 && this.rand() < Math.min(0.9, (fill - 0.55) / 0.35)) {
        let best = j;
        let bestFill = fill;
        for (let k = k0; k < k1; k++) {
          const alt = net.turnTo[k];
          if (alt === j || net.len[alt] < 40 || this.dem.cum[k] - (k > k0 ? this.dem.cum[k - 1] : 0) < 0.02) continue;
          const altFill = this.fill(alt);
          if (altFill < bestFill - 0.15) {
            best = alt;
            bestFill = altFill;
          }
        }
        return best;
      }
    }
    return j;
  }

  /** Parte de la calle ocupada por autos, de 0 a 1. */
  private fill(l: number): number {
    return (this.linkCount[l] * (CAR_LEN + S0)) / (this.net.len[l] * this.net.lanes[l]);
  }

  /** Pista del arco siguiente: cada pista vira a la que le queda al mismo lado. */
  private laneFor(kind: number, lane: number, ni: number, nj: number, random: boolean): number {
    if (kind === TURN_RIGHT) return Math.max(0, nj - ni + lane);
    if (kind === TURN_LEFT) return Math.min(lane, nj - 1);
    if (ni === nj) return lane;
    if (ni === 1) return random ? Math.floor(this.rand() * nj) : nj - 1;
    return Math.round((lane * (nj - 1)) / (ni - 1));
  }

  private laneInto(l: number, lane: number, j: number, random: boolean): number {
    const net = this.net;
    const slot = this.slotOf(l, j);
    return this.laneFor(slot < 0 ? TURN_STRAIGHT : net.turnKind[slot], lane, net.lanes[l], net.lanes[j], random);
  }

  private alloc(): number {
    const id = this.freeIds.length ? this.freeIds.pop()! : this.top++;
    if (id >= this.alive.length) this.grow(this.alive.length * 2);
    this.alive[id] = 1;
    this.count++;
    return id;
  }

  private release(i: number) {
    this.leaveBox(i);
    this.alive[i] = 0;
    this.count--;
    this.freeIds.push(i);
  }

  private create(lengthM: number): number {
    const i = this.alloc();
    this.len[i] = lengthM;
    this.v0f[i] = 0.92 + 0.16 * this.rand();
    this.amax[i] = 1.5 + 0.6 * this.rand();
    this.headway[i] = 1 + 0.5 * this.rand();
    this.prevLink[i] = NONE;
    this.prevLane[i] = 0;
    this.next2[i] = UNPLANNED;
    this.wantLo[i] = 0;
    this.wantHi[i] = 99;
    this.boxOf[i] = -1;
    this.movedAt[i] = -1;
    this.route[i] = -1;
    this.dest[i] = -1;
    this.stopAt[i] = Infinity;
    this.dwell[i] = 0;
    this.turnV[i] = Infinity;
    this.slowV[i] = Infinity;
    this.slowTo[i] = 0;
    this.wait[i] = 0;
    this.brake[i] = 0;
    this.side[i] = 0;
    this.sinkSide[i] = 0;
    this.born[i] = -1e9;
    this.lcT[i] = 1;
    this.lcFrom[i] = 0;
    this.lcNext[i] = this.t + 3 * this.rand();
    return i;
  }

  private leaveBox(i: number) {
    const l = this.boxOf[i];
    if (l < 0) return;
    this.boxCount[l]--;
    this.boxOf[i] = -1;
  }

  /** Fija por dónde sigue el auto al final del arco `l` y desde qué pistas puede hacerlo. */
  private plan(i: number, l: number, lane: number, n1: number, born = false) {
    const net = this.net;
    const lanes = net.lanes[l];
    const trip = this.dest[i] >= 0 ? this.project : null;
    this.next[i] = n1;
    this.next2[i] = UNPLANNED;
    this.wantLo[i] = 0;
    this.wantHi[i] = lanes - 1;
    this.sinkSide[i] = 0;
    if (n1 < 0 && trip) {
      this.turnK[i] = TURN_STRAIGHT;
      this.turnV[i] = Infinity;
      this.nextLane[i] = 0;
      this.sinkX[i] = Infinity;
      // El que se va del proyecto deja la red al final del arco; el que llega entra por el portón si alcanza a frenar.
      if (this.dest[i] > 0) return;
      const gate = trip.gate;
      const xIn = trip.laneIn?.x ?? gate.x;
      const vi = this.v[i];
      const reach = Math.max(6, (vi * vi - GATE_V * GATE_V) / 4.4 + 4);
      if (l === gate.link && xIn >= this.x[i] + reach) {
        const gateLane = gate.side > 0 ? lanes - 1 : 0;
        this.sinkX[i] = xIn;
        this.sinkSide[i] = gate.side;
        this.wantLo[i] = gateLane;
        this.wantHi[i] = gateLane;
        return;
      }
      // Por el sentido contrario entra virando a la izquierda, desde la pista del centro.
      const far = trip.gateFar;
      if (far && l === far.link && far.x > this.x[i] + 3) {
        this.sinkX[i] = far.x;
        this.sinkSide[i] = far.side;
        this.wantLo[i] = 0;
        this.wantHi[i] = 0;
        return;
      }
      // Se pasó del portón: da la vuelta a la manzana.
      n1 = this.draw(l, true);
      this.next[i] = n1;
      if (n1 < 0) return;
    } else if (n1 < 0) {
      // El viaje termina en una fuente del arco a la que alcance a frenar, o al salir de la red.
      const leaves = this.dem.sink[l] === 1 || net.turnStart[l + 1] === net.turnStart[l];
      // El que recién salió de una fuente no entra a otra de la misma cuadra.
      const share = born ? 0 : leaves ? this.dem.ends[l] : 1;
      const vi = this.v[i];
      const reach = Math.max(6, (vi * vi - GATE_V * GATE_V) / 4.4 + 4);
      const gate = share > 0 && (share >= 1 || this.rand() < share) ? this.pickGate(l, this.x[i] + reach) : null;
      if (gate || leaves) {
        this.turnK[i] = TURN_STRAIGHT;
        this.turnV[i] = Infinity;
        this.nextLane[i] = 0;
        this.sinkX[i] = Infinity;
        if (gate) {
          this.sinkX[i] = gate.x;
          this.sinkSide[i] = gate.side;
          const lane = gate.side > 0 ? lanes - 1 : 0;
          this.wantLo[i] = lane;
          this.wantHi[i] = lane;
        }
        return;
      }
      // No alcanza a entrar a ninguna: sigue de largo.
      n1 = this.draw(l, true);
      this.next[i] = n1;
      if (n1 < 0) {
        this.turnK[i] = TURN_STRAIGHT;
        this.turnV[i] = Infinity;
        this.nextLane[i] = 0;
        this.sinkX[i] = Infinity;
        return;
      }
    }
    const slot = this.slotOf(l, n1);
    const kind = net.turnKind[slot];
    this.turnK[i] = kind;
    this.turnV[i] = net.turnSpeed[slot];
    this.sinkX[i] = Infinity;
    this.wantLo[i] = net.turnLo[slot];
    this.wantHi[i] = net.turnHi[slot];
    // El que va a virar hacia el portón apenas pase el cruce lo cruza despacio.
    const farIn = trip && this.dest[i] === 0 ? trip.gateFar : null;
    if (farIn && n1 === farIn.link && farIn.x < LEFT_IN_NEAR_M) this.turnV[i] = Math.min(this.turnV[i], LEFT_IN_V);
    if (this.route[i] >= 0) {
      // El bus va por la pista derecha, salvo cuando tiene que virar a la izquierda.
      if (kind !== TURN_LEFT) {
        this.wantLo[i] = lanes - 1;
        this.wantHi[i] = lanes - 1;
      }
      this.nextLane[i] = this.laneFor(kind, lane, lanes, net.lanes[n1], false);
      this.next2[i] = this.onRoute(i, 2);
      return;
    }
    this.nextLane[i] = this.laneFor(kind, lane, lanes, net.lanes[n1], true);
    // Si sigue derecho y después vira, se va ubicando desde ya en la pista de ese viraje.
    const n2 = trip ? trip.hops[this.dest[i]][n1] : this.draw(n1);
    this.next2[i] = n2;
    if (kind !== TURN_STRAIGHT || n2 < 0 || lanes !== net.lanes[n1] || net.len[n1] > 160) return;
    const slot2 = this.slotOf(n1, n2);
    this.wantLo[i] = net.turnLo[slot2];
    this.wantHi[i] = net.turnHi[slot2];
  }

  /** Arco del recorrido del bus que queda `ahead` cuadras más adelante, o NONE si ahí termina. */
  private onRoute(i: number, ahead: number): number {
    const links = this.runs[this.route[i]].links;
    const k = this.routePos[i] + ahead;
    return k < links.length ? links[k] : NONE;
  }

  /** Elige el próximo paradero de la cuadra donde va a parar el bus, de `from` en adelante. */
  private pickStop(i: number, l: number, from: number) {
    this.stopAt[i] = Infinity;
    const list = this.stops[l];
    if (!list || this.turnK[i] === TURN_LEFT) return;
    for (let k = 0; k < list.length; k++) {
      if (list[k] < from || this.rand() > 0.75) continue;
      this.stopAt[i] = list[k];
      this.dwell[i] = 8 + 10 * this.rand();
      return;
    }
  }

  /** Pone el auto en el arco y sortea cómo sigue su viaje. */
  private enter(i: number, l: number, lane: number, born = false) {
    this.link[i] = l;
    this.lane[i] = lane;
    this.lcT[i] = 1;
    this.xp[i] = this.x[i];
    const planned = this.next2[i];
    const bus = this.route[i] >= 0;
    let n1 = bus ? this.onRoute(i, 1) : planned === UNPLANNED ? this.draw(l, born) : planned;
    if (this.dest[i] >= 0) {
      const trip = this.project;
      const dest = this.dest[i];
      const goal = trip ? (dest === 0 ? trip.gate.link : trip.exits[dest - 1]) : NONE;
      const hop = trip ? trip.hops[dest][l] : NONE;
      const facing = dest === 0 && l === trip?.gateFar?.link;
      // Si desde aquí ya no se llega al destino, sigue como un auto cualquiera.
      if (hop === NONE && l !== goal && !facing) this.dest[i] = -1;
      else n1 = hop;
    }
    this.plan(i, l, lane, n1, born);
    if (bus) this.pickStop(i, l, this.x[i] + this.len[i] / 2 + 20);
    const arr = this.laneVeh[this.net.laneBase[l] + lane];
    let p = arr.length;
    while (p > 0 && this.x[arr[p - 1]] < this.x[i]) p--;
    if (p === arr.length) arr.push(i);
    else arr.splice(p, 0, i);
    this.linkCount[l]++;
  }

  private detach(i: number) {
    const l = this.link[i];
    const arr = this.laneVeh[this.net.laneBase[l] + this.lane[i]];
    const p = arr.indexOf(i);
    if (p >= 0) arr.splice(p, 1);
    this.linkCount[l]--;
  }

  /** Saca el auto del tránsito; sigue un instante a la vista mientras se desvanece. */
  private retire(i: number, drift: number) {
    this.pose(i, poseA);
    this.ghosts.push({
      u: poseA.u,
      v: poseA.v,
      du: poseA.du,
      dv: poseA.dv,
      speed: this.v[i],
      t0: this.t,
      drift,
      bus: this.busOf(i),
      project: this.dest[i] >= 0,
    });
    this.release(i);
  }

  /** Sortea una de las fuentes del arco de `from` en adelante, según cuántos autos mueve cada una. */
  private pickGate(l: number, from: number): Gate | null {
    const net = this.net;
    const list = net.gatesOf[l];
    if (!list) return null;
    let total = 0;
    for (const k of list) if (net.gates[k].x >= from) total += net.sources[net.gates[k].source].cars;
    if (total <= 0) return null;
    let r = this.rand() * total;
    let last: Gate | null = null;
    for (const k of list) {
      const gate = net.gates[k];
      if (gate.x < from) continue;
      last = gate;
      r -= net.sources[gate.source].cars;
      if (r <= 0) break;
    }
    return last;
  }

  /** Entra un auto por el inicio del arco, desde la orilla de la red; con `dest` es un auto del proyecto. */
  private spawn(l: number, dest = -1): boolean {
    const net = this.net;
    const lanes = net.lanes[l];
    const first = Math.floor(this.rand() * lanes);
    const xNew = Math.min(CAR_LEN / 2 + 0.2, net.len[l] * 0.5);
    for (let k = 0; k < lanes; k++) {
      const lane = (first + k) % lanes;
      const arr = this.laneVeh[net.laneBase[l] + lane];
      const back = arr.length ? arr[arr.length - 1] : NONE;
      const gapF = back >= 0 ? this.x[back] - xNew - (this.len[back] + CAR_LEN) / 2 : Infinity;
      if (gapF < 3) continue;
      const i = this.create(CAR_LEN);
      const cruise = this.linkV0[l] * this.v0f[i] * 0.95;
      this.x[i] = xNew;
      this.v[i] = back >= 0 && gapF < 40 ? Math.min(cruise, this.v[back] + gapF / 3) : cruise;
      this.born[i] = this.t;
      this.dest[i] = dest;
      this.enter(i, l, lane);
      this.stats.spawned++;
      return true;
    }
    return false;
  }

  /** Sale un auto de una de las fuentes del arco, si hay espacio en la calle para entrar. */
  private spawnAtGate(l: number): boolean {
    const gate = this.pickGate(l, 0);
    if (!gate || !this.leaveGate(gate, -1)) return false;
    this.stats.fromGates++;
    return true;
  }

  /** Sale un auto por el portón, si hay espacio en la calle para entrar; con `dest` es un auto del proyecto. */
  private leaveGate(gate: { link: number; x: number; side: number }, dest: number): boolean {
    const net = this.net;
    const l = gate.link;
    const lane = gate.side > 0 ? net.lanes[l] - 1 : 0;
    const xNew = gate.x;
    const arr = this.laneVeh[net.laneBase[l] + lane];
    let p = 0;
    while (p < arr.length && this.x[arr[p]] >= xNew) p++;
    const front = p > 0 ? arr[p - 1] : NONE;
    const back = p < arr.length ? arr[p] : NONE;
    const gapF = front >= 0 ? this.x[front] - xNew - (this.len[front] + CAR_LEN) / 2 : Infinity;
    const gapB = back >= 0 ? xNew - this.x[back] - (this.len[back] + CAR_LEN) / 2 : Infinity;
    // Sale despacio: el que viene por la calle tiene que alcanzar a frenar con calma.
    if (gapF < 3) return false;
    if (back >= 0) {
      const closing = Math.max(0, this.v[back] - GATE_V);
      if (gapB < 4 + 1.2 * this.v[back] + (closing * closing) / 5) return false;
    }
    const i = this.create(CAR_LEN);
    this.x[i] = xNew;
    this.v[i] = front >= 0 ? Math.min(GATE_V, this.v[front] + gapF / 3) : GATE_V;
    this.born[i] = this.t;
    this.side[i] = gate.side;
    this.dest[i] = dest;
    this.enter(i, l, lane, true);
    this.stats.spawned++;
    return true;
  }

  private pick(cum: Float32Array): number {
    const r = this.rand();
    let k = 0;
    while (k < cum.length - 1 && cum[k] <= r) k++;
    return k;
  }

  /** Autos del proyecto: llegan por las entradas de la red y salen por su portón de salida, uno a la vez. */
  private spawnProject(h: number) {
    const plan = this.project;
    if (!plan) return;
    const hour = Math.floor(this.t / 3600) % 24;
    const arrive = plan.trips.arrive[hour] / 3600;
    this.tripDueIn += arrive * h;
    while (this.tripDueIn >= this.tripNeedIn) {
      if (!this.spawn(plan.entries[this.pick(plan.entryCum)], 0)) {
        this.tripDueIn = Math.min(this.tripDueIn, this.tripNeedIn + 3);
        break;
      }
      this.tripDueIn -= this.tripNeedIn;
      this.tripNeedIn = -Math.log(1 - this.rand());
    }
    // Los que vienen desde la orilla tardan y se atrasan en las colas: si al portón llegan menos que su ritmo, parte uno de más cerca.
    if (plan.approach) {
      this.doorDue = Math.min(this.doorDue + arrive * h, DOOR_DUE_MAX);
      // Mientras alguien espera para virar hacia el portón no parten más, para dejarle un hueco.
      if (Math.abs(this.t - this.leftHeldAt) > 2 && this.doorDue - this.approaching(plan) >= 1) this.leaveGate(plan.approach, 0);
    }
    this.tripDueOut += (plan.trips.leave[hour] / 3600) * h;
    if (this.tripDueOut < this.tripNeedOut) return;
    const inside = plan.driveOut && plan.laneOut;
    if (inside ? this.unpark(plan, plan.driveOut!, plan.laneOut!) : this.leaveGate(plan.gateOut, this.pick(plan.exitCum) + 1)) {
      this.tripDueOut -= this.tripNeedOut;
      this.tripNeedOut = -Math.log(1 - this.rand());
      if (!inside) this.stats.projectOut++;
    } else {
      this.tripDueOut = Math.min(this.tripDueOut, this.tripNeedOut + 3);
    }
  }

  /** Autos del proyecto que ya vienen por la cuadra del portón, por la de enfrente o por la anterior si parten de ahí. */
  private approaching(plan: TripPlan): number {
    const net = this.net;
    let n = 0;
    const count = (l: number, upTo: number) => {
      for (let lane = 0; lane < net.lanes[l]; lane++) {
        for (const i of this.laneVeh[net.laneBase[l] + lane]) if (this.dest[i] === 0 && this.x[i] < upTo) n++;
      }
    };
    count(plan.gate.link, plan.laneIn?.x ?? plan.gate.x);
    if (plan.gateFar) count(plan.gateFar.link, plan.gateFar.x);
    if (plan.approach && plan.approach.link !== plan.gate.link) count(plan.approach.link, Infinity);
    return n;
  }

  private parker(path: number[], dest: number, s: number): Parker {
    const mpu = this.net.data.mpu;
    const cum = [0];
    for (let k = 2; k < path.length; k += 2) cum.push(cum[cum.length - 1] + Math.hypot(path[k] - path[k - 2], path[k + 1] - path[k - 1]) * mpu);
    return { path, cum, s, dest, rest: 0, age: 0 };
  }

  /** Camino por dentro del terreno entre el portón y la boca del estacionamiento; `out` lo da de vuelta. */
  private drivePath(drive: Driveway, lane: AccessLane, out: boolean): number[] {
    const path = [lane.gate.u, lane.gate.v, lane.door.u, lane.door.v, drive.park.u + lane.offU, drive.park.v + lane.offV];
    if (!out) return path;
    const back: number[] = [];
    for (let k = path.length - 2; k >= 0; k -= 2) back.push(path[k], path[k + 1]);
    return back;
  }

  /** El auto que llegó a su portón deja la calle y sigue por dentro del terreno hasta la boca del estacionamiento. */
  private park(i: number, drive: Driveway, lane: AccessLane) {
    this.pose(i, poseA);
    this.parkFrom(poseA, drive, lane);
    this.release(i);
  }

  /** Un auto que iba por la calle en `from` sigue por dentro del terreno hasta la boca del estacionamiento, donde se pierde de vista. */
  private parkFrom(from: PointOnLine, drive: Driveway, lane: AccessLane) {
    const lead = PARK_TURN_M / this.net.data.mpu;
    // Parte un poco antes de donde iba, para que doble hacia el portón de a poco.
    const path = [from.u - from.du * lead, from.v - from.dv * lead, from.u, from.v, ...this.drivePath(drive, lane, false)];
    const p = this.parker(path, -1, PARK_TURN_M);
    p.rest = PARK_FADE_S;
    this.parkers.push(p);
  }

  /** Sale un auto de la boca del estacionamiento hacia el portón de salida; false si la fila para salir está llena. */
  private unpark(plan: TripPlan, drive: Driveway, lane: AccessLane): boolean {
    let queued = 0;
    for (const p of this.parkers) if (p.dest >= 0) queued++;
    if (queued >= DRIVE_QUEUE) return false;
    this.parkers.push(this.parker(this.drivePath(drive, lane, true), this.pick(plan.exitCum) + 1, 0));
    return true;
  }

  /**
   * Mueve los autos que van por dentro del terreno: los que llegan siguen hasta la boca del estacionamiento y ahí se
   * pierden de vista; los que salen hacen fila desde la boca hasta el portón, donde entran a la calle cuando les da espacio.
   */
  private stepParkers(h: number) {
    const plan = this.project;
    const leaving = this.leaving;
    leaving.length = 0;
    let kept = 0;
    for (const p of this.parkers) {
      const total = p.cum[p.cum.length - 1];
      p.age += h;
      if (p.dest < 0) {
        if (p.s < total) p.s = Math.min(p.s + DRIVE_V * h, total);
        else if ((p.rest -= h) <= 0) continue;
      } else {
        leaving.push(p);
      }
      this.parkers[kept++] = p;
    }
    this.parkers.length = kept;
    const out = plan?.laneOut;
    if (!leaving.length || !out) return;
    // Avanzan en fila, primero el que está más cerca del portón.
    leaving.sort(byLeft);
    let ahead = -Infinity;
    let gone = 0;
    for (const p of leaving) {
      const total = p.cum[p.cum.length - 1];
      const left = total - p.s;
      const next = Math.max(left - DRIVE_V * h, Math.min(left, ahead + DRIVE_GAP_M), 0);
      p.s = total - next;
      if (next <= 0 && (this.carsOn ? this.leaveGate(out, p.dest) : this.takeExit())) {
        this.stats.projectOut++;
        p.dest = PARKER_GONE;
        gone++;
        continue;
      }
      ahead = next;
    }
    if (!gone) return;
    kept = 0;
    for (const p of this.parkers) if (p.dest !== PARKER_GONE) this.parkers[kept++] = p;
    this.parkers.length = kept;
  }

  /** Con los autos de la calle dibujados desde el modelo, el que espera en el portón sale cuando el modelo pone su auto en la calle. */
  private takeExit(): boolean {
    if (this.plotOut < 1) return false;
    this.plotOut -= 1;
    return true;
  }

  /**
   * Con los autos de la calle dibujados desde el modelo, de la boca del estacionamiento parten los que van a salir, unos
   * pocos a la vez, para que siempre haya uno camino al portón.
   */
  private spawnPlot(h: number) {
    const plan = this.project;
    if (!plan?.driveOut || !plan.laneOut) return;
    const leave = plan.trips.leave[Math.floor(this.t / 3600) % 24] / 3600;
    if (leave <= 0) return;
    let waiting = 0;
    for (const p of this.parkers) if (p.dest >= 0) waiting++;
    if (waiting >= PLOT_READY) return;
    this.tripDueOut += leave * PLOT_LEAVE_AHEAD * h;
    if (this.tripDueOut < this.tripNeedOut) return;
    if (this.unpark(plan, plan.driveOut, plan.laneOut)) {
      this.tripDueOut -= this.tripNeedOut;
      this.tripNeedOut = -Math.log(1 - this.rand());
    } else {
      this.tripDueOut = Math.min(this.tripDueOut, this.tripNeedOut + 3);
    }
  }

  /** Deja los autos del proyecto que van por la calle como si llevaran rato llegando y saliendo por sus rutas. */
  private seedProject() {
    const plan = this.project;
    if (!plan || !this.plotOn) return;
    const hour = Math.floor(this.t / 3600) % 24;
    this.plotOut = 0;
    if (this.carsOn) this.seedTrips(plan, plan.trips.arrive[hour] / 3600, plan.trips.leave[hour] / 3600);
  }

  /** Reparte por sus rutas los autos del proyecto que van por la calle. */
  private seedTrips(plan: TripPlan, arrive: number, leave: number) {
    const net = this.net;
    const timeOf = (l: number) => (net.len[l] / this.linkV0[l] + controlDelay(net, l, this.dem.flow[l])) * TRIP_SLOW;
    const along = (dest: number, start: number, x0: number, rate: number) => {
      const path: number[] = [];
      let seconds = 0;
      for (let l = start; l !== NONE && path.length < 400; l = plan.hops[dest][l]) {
        path.push(l);
        seconds += timeOf(l);
      }
      // En camino van los que parten por segundo por lo que dura el viaje, con sus esperas: así llegan y salen al ritmo de siempre desde el principio.
      const n = Math.floor(rate * seconds + this.rand());
      for (let k = 0; k < n; k++) {
        let left = this.rand() * seconds;
        for (let q = 0; q < path.length; q++) {
          const l = path[q];
          const time = timeOf(l);
          if (left > time && q + 1 < path.length) {
            left -= time;
            continue;
          }
          const lo = q === 0 ? Math.max(x0, net.a[l] + 1) : net.a[l] + 1;
          const door = l === plan.gateFar?.link ? plan.gateFar.x : plan.gate.x;
          const hi = dest === 0 && q === path.length - 1 ? door - 12 : net.len[l] - net.b[l] - 1;
          const xNew = (left / time) * net.len[l];
          if (xNew < lo || xNew > hi) break;
          const lane = Math.floor(this.rand() * net.lanes[l]);
          let free = true;
          for (const j of this.laneVeh[net.laneBase[l] + lane]) if (Math.abs(this.x[j] - xNew) < CAR_LEN + 3) free = false;
          if (!free) break;
          const i = this.create(CAR_LEN);
          this.x[i] = xNew;
          this.v[i] = this.linkV0[l] * this.v0f[i] * 0.8;
          this.dest[i] = dest;
          this.enter(i, l, lane);
          break;
        }
      }
    };
    for (let k = 0; k < plan.entries.length; k++) {
      along(0, plan.entries[k], 0, arrive * (plan.entryCum[k] - (k ? plan.entryCum[k - 1] : 0)));
    }
    for (let k = 0; k < plan.exits.length; k++) {
      along(k + 1, plan.gateOut.link, plan.gateOut.x + 8, leave * (plan.exitCum[k] - (k ? plan.exitCum[k - 1] : 0)));
    }
    // Por la cuadra del portón ya vienen llegando, a la distancia que deja su ritmo.
    const near = plan.approach;
    if (near && near.link === plan.gate.link && arrive > 0) {
      const l = near.link;
      const lane = near.side > 0 ? net.lanes[l] - 1 : 0;
      const gap = Math.min(Math.max(APPROACH_V / arrive, APPROACH_GAP_MIN_M), APPROACH_GAP_MAX_M);
      for (let x = (plan.laneIn?.x ?? plan.gate.x) - APPROACH_FIRST_M; x > near.x; x -= gap * (0.7 + 0.6 * this.rand())) {
        let free = true;
        for (const j of this.laneVeh[net.laneBase[l] + lane]) if (Math.abs(this.x[j] - x) < CAR_LEN + 3) free = false;
        if (!free) continue;
        const i = this.create(CAR_LEN);
        this.x[i] = x;
        this.v[i] = Math.min(this.linkV0[l] * this.v0f[i] * 0.6, APPROACH_V);
        this.dest[i] = 0;
        this.enter(i, l, lane);
      }
    }
    this.doorDue = this.approaching(plan);
  }

  /** Buses por segundo que salen por el tramo de recorrido `r` a esta hora. */
  private busRate(r: number): number {
    const bph = this.net.data.buses[this.runs[r].route].bph;
    return bph[Math.floor((this.t / DAY_S) * bph.length) % bph.length] / 3600;
  }

  /** Pone un bus en la pista derecha del arco `pos` de su recorrido; devuelve -1 si no hay espacio. */
  private placeBus(r: number, pos: number, xNew: number, share: number, side: number): number {
    const net = this.net;
    const l = this.runs[r].links[pos];
    const lane = net.lanes[l] - 1;
    const arr = this.laneVeh[net.laneBase[l] + lane];
    let p = 0;
    while (p < arr.length && this.x[arr[p]] >= xNew) p++;
    const front = p > 0 ? arr[p - 1] : NONE;
    const back = p < arr.length ? arr[p] : NONE;
    const gapF = front >= 0 ? this.x[front] - xNew - (this.len[front] + BUS_LEN) / 2 : Infinity;
    const gapB = back >= 0 ? xNew - this.x[back] - (this.len[back] + BUS_LEN) / 2 : Infinity;
    if (gapF < 3 || (back >= 0 && gapB < 5 + 2 * this.v[back])) return NONE;
    const i = this.create(BUS_LEN);
    this.route[i] = r;
    this.routePos[i] = pos;
    this.amax[i] = 1 + 0.2 * this.rand();
    this.headway[i] = 1.4;
    this.v0f[i] = 0.9;
    const cruise = Math.min(this.linkV0[l] * 0.9, net.rank[l] >= 5 ? BUS_V_FAST : BUS_V) * share;
    this.x[i] = xNew;
    this.v[i] = front >= 0 && gapF < 40 ? Math.min(cruise, this.v[front] + gapF / 3) : cruise;
    this.side[i] = side;
    this.enter(i, l, lane);
    return i;
  }

  private spawnBus(r: number): boolean {
    const net = this.net;
    const l = this.runs[r].links[0];
    const boundary = net.free[net.from[l]] === 1;
    // El recorrido que parte dentro de la red sale despacio desde la orilla, como de un terminal.
    const xNew = boundary ? BUS_LEN / 2 + 0.2 : Math.min(net.a[l] + BUS_LEN / 2 + 2, net.len[l] / 2);
    const i = this.placeBus(r, 0, xNew, boundary ? 0.95 : 0.3, boundary ? 0 : 1);
    if (i < 0) return false;
    this.born[i] = this.t;
    return true;
  }

  /** Parte de cero a la hora `t`, con los autos repartidos según la densidad de cada arco. */
  private seed(t: number) {
    const net = this.net;
    for (const arr of this.laneVeh) arr.length = 0;
    this.linkCount.fill(0);
    this.alive.fill(0);
    this.freeIds.length = 0;
    this.ghosts.length = 0;
    this.parkers.length = 0;
    this.top = 0;
    this.count = 0;
    this.boxCount.fill(0);
    this.grantUntil.fill(0);
    this.due.fill(0);
    this.t = ((t % DAY_S) + DAY_S) % DAY_S;
    this.demBin = -1;
    this.useDemand();
    this.useQueues(true);
    this.gateDue.fill(0);
    for (let l = 0; l < net.nLinks; l++) {
      this.need[l] = -Math.log(1 - this.rand());
      this.gateNeed[l] = -Math.log(1 - this.rand());
      const span = net.len[l] - net.a[l] - net.b[l];
      if (span < 6 || !this.carsOn) continue;
      // La cola del modelo parte armada, desde la línea de detención hacia atrás.
      const lanes = net.lanes[l];
      const queue = Math.round(this.goal[l]);
      const xFirst = net.len[l] - net.b[l] - CAR_LEN / 2 - 0.5;
      for (let k = 0; k < queue; k++) {
        const i = this.create(CAR_LEN);
        this.x[i] = xFirst - Math.floor(k / lanes) * (CAR_LEN + S0);
        this.v[i] = 0;
        this.enter(i, l, k % lanes);
      }
      // Los que van pasando más los que esperan en el cruce del final; con cola, solo los que vienen andando hacia ella.
      const flow = this.dem.flow[l];
      const open = queue ? Math.max(0, span - Math.ceil(queue / lanes) * (CAR_LEN + S0)) : span;
      const expected = (flow / 3600) * (queue ? open / this.linkV0[l] : net.len[l] / this.linkV0[l] + controlDelay(net, l, flow));
      const n = Math.floor(expected + this.rand());
      for (let k = 0; k < n; k++) {
        const lane = Math.floor(this.rand() * lanes);
        const xNew = net.a[l] + this.rand() * open;
        const arr = this.laneVeh[net.laneBase[l] + lane];
        let free = true;
        for (const j of arr) if (Math.abs(this.x[j] - xNew) < CAR_LEN + 3) free = false;
        if (!free) continue;
        const i = this.create(CAR_LEN);
        this.x[i] = xNew;
        this.v[i] = this.linkV0[l] * this.v0f[i] * 0.8;
        this.enter(i, l, lane);
      }
    }
    this.tripDueIn = 0;
    this.tripDueOut = 0;
    this.seedProject();
    if (!this.busesOn) return;
    // Los buses quedan repartidos a lo largo de su recorrido, como si llevaran rato circulando.
    for (let r = 0; r < this.runs.length; r++) {
      const run = this.runs[r];
      this.busDue[r] = this.rand();
      const n = Math.floor((this.busRate(r) * run.length) / BUS_MEAN_V + this.rand());
      for (let k = 0; k < n; k++) {
        let d = this.rand() * run.length;
        let pos = 0;
        while (pos < run.links.length - 1 && d > net.len[run.links[pos]]) d -= net.len[run.links[pos++]];
        const l = run.links[pos];
        if (d < net.a[l] + BUS_LEN / 2 + 1 || d > net.len[l] - net.b[l] - BUS_LEN / 2 - 1) continue;
        this.placeBus(r, pos, d, 0.8, 0);
      }
    }
  }

  /** Segundos hasta que el primer auto del acceso `k` llega a su línea de detención; -1 si ya la pasó. */
  private arrival(k: number): number {
    const net = this.net;
    const { x, v, len } = this;
    const stopK = net.len[k] - net.b[k];
    let gap = Infinity;
    if (this.linkCount[k]) {
      for (let lane = 0; lane < net.lanes[k]; lane++) {
        const arr = this.laneVeh[net.laneBase[k] + lane];
        if (!arr.length) continue;
        const j = arr[0];
        const d = stopK - (x[j] + len[j] / 2);
        if (v[j] <= 0.5) {
          // El que espera en la línea a que se despeje el cruce pasa primero: tiene la preferencia.
          if (this.why[j] === 6 && d >= 0 && d < 3) return 0;
          continue;
        }
        if (d < 0) return -1;
        gap = Math.min(gap, d / v[j]);
      }
    }
    // Si el acceso es corto, el que viene puede estar todavía en la cuadra anterior.
    const up = net.feeder[k];
    if (up >= 0 && net.len[k] < 70 && this.linkCount[up]) {
      for (let lane = 0; lane < net.lanes[up]; lane++) {
        const arr = this.laneVeh[net.laneBase[up] + lane];
        if (!arr.length) continue;
        const j = arr[0];
        if (this.next[j] !== k || v[j] <= 0.5) continue;
        gap = Math.min(gap, (net.len[up] - x[j] - len[j] / 2 + stopK) / v[j]);
      }
    }
    return gap;
  }

  /** Calcula cuánto falta para que llegue al cruce un auto con preferencia, de los que cruzan y de los que se juntan. */
  private gapAt(l: number) {
    if (this.gapStep[l] === this.stepNo) return;
    this.gapStep[l] = this.stepNo;
    const net = this.net;
    let gap = Infinity;
    const conflicts = net.conflicts[l];
    for (let c = 0; c < conflicts.length && gap >= 0; c++) gap = Math.min(gap, this.arrival(conflicts[c]));
    let mgap = Infinity;
    const merges = net.merges[l];
    for (let c = 0; c < merges.length && mgap >= 0; c++) mgap = Math.min(mgap, this.arrival(merges[c]));
    this.gap[l] = gap;
    this.mgap[l] = mgap;
  }

  /** Cuánto lleva esperando en la línea de detención el primer auto del acceso `k`. */
  private waitAtLine(k: number): number {
    if (this.lineStep[k] === this.stepNo) return this.lineWait[k];
    this.lineStep[k] = this.stepNo;
    const net = this.net;
    let w = 0;
    if (this.linkCount[k]) {
      const stopK = net.len[k] - net.b[k];
      for (let lane = 0; lane < net.lanes[k]; lane++) {
        const arr = this.laneVeh[net.laneBase[k] + lane];
        if (!arr.length) continue;
        const j = arr[0];
        const held = this.why[j] === 4 || this.why[j] === 5 || this.why[j] === WHY_QUEUE;
        if (!held && this.v[j] < 0.3 && stopK - this.x[j] - this.len[j] / 2 < 3 && this.wait[j] > w) w = this.wait[j];
      }
    }
    this.lineWait[k] = w;
    return w;
  }

  /** En un ceda el paso: si el auto puede entrar al cruce con los que vienen con preferencia. */
  private mayGo(l: number, i: number, atLine: boolean): boolean {
    this.gapAt(l);
    const net = this.net;
    const w = this.wait[i];
    // La paciencia se acaba: mientras más espera, menos espacio exige.
    const accept = this.accept[l] * (w < 10 ? 1 : w < 25 ? 0.7 : w < 40 ? 0.43 : 0);
    if (this.gap[l] < accept || this.mgap[l] < accept * 0.5) return false;
    if (net.ctrl[l] !== CTRL_EQUAL) return true;
    // Entre calles iguales pasa primero el que lleva más tiempo esperando en la línea.
    const mine = atLine ? w : 0;
    const crossers = net.crossers[l];
    for (let c = 0; c < crossers.length; c++) {
      const k = crossers[c];
      if (net.ctrl[k] === CTRL_EQUAL && this.waitAtLine(k) > mine + 1) return false;
    }
    return true;
  }

  /** Hay autos de otra calle dentro del cruce, o uno que ya va a entrar. */
  private blocked(l: number): boolean {
    if (this.blockStep[l] === this.stepNo) return this.block[l] === 1;
    this.blockStep[l] = this.stepNo;
    const net = this.net;
    const { x, v, len } = this;
    const node = net.to[l];
    const holder = this.t < this.grantUntil[node] ? this.grantLink[node] : -1;
    const crossers = net.crossers[l];
    let hit = 0;
    for (let c = 0; c < crossers.length && !hit; c++) {
      const k = crossers[c];
      if (this.boxCount[k] > 0 || k === holder) {
        hit = 1;
      } else if (this.linkCount[k]) {
        // Uno que viene tan cerca y tan rápido que ya no alcanza a frenar.
        const stopK = net.len[k] - net.b[k];
        for (let lane = 0; lane < net.lanes[k] && !hit; lane++) {
          const arr = this.laneVeh[net.laneBase[k] + lane];
          if (!arr.length) continue;
          const j = arr[0];
          const d = stopK - x[j] - len[j] / 2;
          if (v[j] > 1 && d >= 0 && d < (v[j] * v[j]) / 9) hit = 1;
        }
      }
    }
    this.block[l] = hit;
    return hit === 1;
  }

  /** Tiempo hasta que llega al cruce un auto que viene de frente, para el que vira a la izquierda. */
  private oncoming(l: number): number {
    if (this.facingStep[l] === this.stepNo) return this.facing[l];
    this.facingStep[l] = this.stepNo;
    const net = this.net;
    const { x, v, len } = this;
    const o = net.opposite[l];
    let gap = Infinity;
    if (this.linkCount[o]) {
      const stopO = net.len[o] - net.b[o];
      const held = net.ctrl[o] === CTRL_SIGNAL && this.stop[o] !== GREEN;
      for (let lane = 0; lane < net.lanes[o] && gap >= 0; lane++) {
        const arr = this.laneVeh[net.laneBase[o] + lane];
        if (!arr.length) continue;
        const j = arr[0];
        if (this.turnK[j] === TURN_LEFT) continue;
        const d = stopO - (x[j] + len[j] / 2);
        if (d < 0) gap = this.next[j] >= 0 ? -1 : gap;
        else if (v[j] > 0.5 && !(held && d >= (v[j] * v[j]) / 6)) gap = Math.min(gap, d / v[j]);
      }
    }
    this.facing[l] = gap;
    return gap;
  }

  /** Segundos que tarda en llegar al portón el primer auto que viene por su sentido; 0 si uno lo tapa e Infinity si no viene ninguno. */
  private gateGap(gate: { link: number; x: number }): number {
    const net = this.net;
    const { x, v, len } = this;
    let gap = Infinity;
    for (let lane = 0; lane < net.lanes[gate.link]; lane++) {
      for (const j of this.laneVeh[net.laneBase[gate.link] + lane]) {
        const d = gate.x - x[j] - len[j] / 2;
        if (d < -len[j] - 2) continue;
        if (d <= 0) return 0;
        if (v[j] > 0.5) gap = Math.min(gap, d / v[j]);
        else if (d < 6) return 0;
      }
    }
    return gap;
  }

  /** Si el auto cabe en la pista de adelante sin quedar atravesado en el cruce. */
  private room(i: number, nl: number, lane: number): boolean {
    const net = this.net;
    const arr = this.laneVeh[net.laneBase[nl] + Math.min(lane, net.lanes[nl] - 1)];
    if (!arr.length) return true;
    const need = this.len[i] + S0;
    const head = arr[0];
    if (this.v[head] < 1 || this.why[head]) {
      // La fila de adelante está detenida o por detenerse: hay que caber detrás de todos.
      let used = need;
      for (let p = 0; p < arr.length; p++) used += this.len[arr[p]] + S0;
      // La fila puede estar detenida antes de la línea, por ejemplo detrás de un bus en un paradero.
      const line = net.len[nl] - net.b[nl] - 1;
      const front = this.v[head] < 1 ? Math.min(line, this.x[head] + this.len[head] / 2 + S0) : line;
      return front - net.a[nl] >= used;
    }
    const tail = arr[arr.length - 1];
    return this.x[tail] - this.len[tail] / 2 + (this.v[tail] * this.v[tail]) / 4 - net.a[nl] >= need;
  }

  /** Si el auto no alcanzó la pista para virar, sigue derecho. */
  private fixTurn(i: number, l: number, lane: number) {
    const net = this.net;
    if (this.route[i] >= 0 || (lane >= this.wantLo[i] && lane <= this.wantHi[i])) return;
    let best = -1;
    for (let k = net.turnStart[l]; k < net.turnStart[l + 1]; k++) {
      if (net.turnKind[k] === TURN_STRAIGHT && (best < 0 || this.dem.flow[net.turnTo[k]] > this.dem.flow[net.turnTo[best]])) best = k;
    }
    if (best < 0) return;
    this.plan(i, l, lane, net.turnTo[best]);
    this.stats.replanned++;
  }

  /** El auto lleva rato sin poder entrar a la calle que sigue: toma otra salida del cruce que tenga espacio. */
  private detour(i: number, l: number, lane: number) {
    const net = this.net;
    const lanes = net.lanes[l];
    let best = -1;
    let bestScore = 0;
    for (let k = net.turnStart[l]; k < net.turnStart[l + 1]; k++) {
      const j = net.turnTo[k];
      if (j === this.next[i] || lane < net.turnLo[k] || lane > net.turnHi[k] || net.len[j] < SHORT_LINK_M) continue;
      if (!this.room(i, j, this.laneFor(net.turnKind[k], lane, lanes, net.lanes[j], false))) continue;
      const score = (net.turnKind[k] === TURN_STRAIGHT ? 2 : 1) * (this.dem.flow[j] + 1);
      if (score > bestScore) {
        best = j;
        bestScore = score;
      }
    }
    if (best < 0) return;
    this.plan(i, l, lane, best);
    this.stats.replanned++;
  }

  private lookAhead(i: number, l: number) {
    const net = this.net;
    let acc = net.len[l];
    let nl = this.next[i];
    let lane = this.nextLane[i];
    this.lead[i] = NONE;
    for (let hop = 0; nl >= 0 && acc - this.x[i] < LOOK_M; hop++) {
      const arr = this.laneVeh[net.laneBase[nl] + lane];
      if (arr.length) {
        const j = arr[arr.length - 1];
        this.lead[i] = j;
        this.off[i] = acc - (this.len[j] + this.len[i]) / 2;
        return;
      }
      if (hop > 0) return;
      acc += net.len[nl];
      let n2 = this.next2[i];
      if (n2 === UNPLANNED) n2 = this.next2[i] = this.draw(nl);
      if (n2 < 0) return;
      lane = this.laneInto(nl, lane, n2, false);
      nl = n2;
    }
  }

  /** Hay un auto de una calle que cruza dentro de la intersección. */
  private busy(l: number): boolean {
    const crossers = this.net.crossers[l];
    for (let c = 0; c < crossers.length; c++) if (this.boxCount[crossers[c]] > 0) return true;
    return false;
  }

  /**
   * Aceleración del modelo IDM para el auto, con su líder y su línea de detención de este paso.
   * El IDM frena de más cuando el espacio se achica de golpe, así que el frenado se acota a lo que
   * hace falta para no alcanzar al de adelante ni pasar la línea, con holgura.
   */
  private accel(i: number): number {
    const { x, v } = this;
    const vi = v[i];
    const v0 = this.vmax[i];
    const a = this.amax[i];
    let free: number;
    if (vi <= v0) {
      const r = vi / v0;
      free = a * (1 - r * r * r * r);
    } else {
      free = -B_COMF * (1 - Math.pow(v0 / vi, (a * 4) / B_COMF));
    }
    const sq = 2 * Math.sqrt(a * B_COMF);
    let acc = free;
    let floor = -B_MAX;
    const j = this.lead[i];
    if (j >= 0) {
      const gap = x[j] - x[i] + this.off[i];
      const closing = vi - v[j];
      const wanted = S0 + Math.max(0, vi * this.headway[i] + (vi * closing) / sq);
      const ratio = gap > 0.05 ? wanted / gap : 100;
      const need = closing > 0 ? (closing * closing) / (2 * Math.max(gap - 1, 0.1)) : 0;
      acc = Math.max(free - a * ratio * ratio, -Math.max(B_EASY, 1.5 * need));
    }
    const w = this.wall[i];
    if (w < 1e9) {
      const gap = w - x[i] - this.len[i] / 2;
      const wanted = S0_WALL + Math.max(0, vi * this.headway[i] + (vi * vi) / sq);
      const ratio = gap > 0.05 ? wanted / gap : 100;
      const need = (vi * vi) / (2 * Math.max(gap - 0.2, 0.05));
      const toWall = Math.max(free - a * ratio * ratio, -Math.max(B_EASY, 1.5 * need));
      if (toWall < acc) acc = toWall;
      // Si no basta el freno normal, se frena lo que haga falta para quedar antes de la línea.
      if (need > B_MAX) floor = -need;
    }
    return acc < floor ? floor : acc;
  }

  /**
   * Un paso de Euler explícito. Los autos se mueven de a uno, de adelante hacia atrás en cada pista:
   * cada uno decide con el de adelante ya movido, y antes de avanzar se revisan sus condiciones
   * (luz roja, cruce ocupado, auto de adelante), que nunca se pasan por alto.
   */
  private step(h: number) {
    const net = this.net;
    const { x, v, len, xp } = this;
    const stepNo = ++this.stepNo;
    this.useDemand();
    this.useQueues();
    for (const l of this.signalLinks) {
      const plan = net.signals[net.signal[l]];
      const state = signalState(plan, net.group[l], this.t);
      this.stop[l] = state;
      this.amber[l] = state === YELLOW ? yellowLeft(plan, net.group[l], this.t) : 0;
    }

    this.leavers.length = 0;
    let n = 0;
    for (let l = 0; l < net.nLinks; l++) {
      if (!this.linkCount[l]) continue;
      const length = net.len[l];
      const xStop = length - net.b[l];
      const v0 = this.linkV0[l];
      const ctrl = net.ctrl[l];
      const state = this.stop[l];
      const amber = this.amber[l];
      const lanes = net.lanes[l];
      const node = net.to[l];
      const facing = net.opposite[l] >= 0;
      const boxed = net.crossers[l].length > 0;
      const gives = ctrl === CTRL_YIELD || ctrl === CTRL_EQUAL;
      // A un ceda el paso se llega lento, salvo que solo haya que incorporarse a otra pista.
      const approachV = !gives || !boxed ? Infinity : ctrl === CTRL_YIELD ? YIELD_V : EQUAL_V;
      for (let lane = 0; lane < lanes; lane++) {
        const arr = this.laneVeh[net.laneBase[l] + lane];
        for (let p = 0; p < arr.length; p++) {
          const i = arr[p];
          // Llegó desde otra cuadra en este mismo paso: ya se movió.
          if (this.movedAt[i] === stepNo) continue;
          this.movedAt[i] = stepNo;
          this.order[n++] = i;
          const xi = x[i];
          const vi = v[i];
          const half = len[i] / 2;
          const toStop = xStop - xi - half;
          if (lanes > 1 && toStop > 0 && toStop < 14 && this.turnK[i] !== TURN_STRAIGHT) this.fixTurn(i, l, lane);
          if (p > 0) {
            const j = arr[p - 1];
            this.lead[i] = j;
            this.off[i] = -(len[j] + len[i]) / 2;
          } else {
            this.lookAhead(i, l);
          }
          const nl = this.next[i];
          // Los que terminan su viaje en la cuadra no llegan a la línea de detención.
          const through = nl >= 0 || this.sinkX[i] === Infinity;
          let vm = v0 * this.v0f[i];
          const bus = this.route[i] >= 0;
          if (bus) vm = Math.min(vm, net.rank[l] >= 5 ? BUS_V_FAST : BUS_V);
          // Al ceda el paso se llega lento; el que ya entró al cruce lo despeja acelerando.
          const tv = through ? Math.min(this.turnV[i], toStop > 0 ? approachV : Infinity) : Infinity;
          if (tv < vm) vm = Math.min(vm, Math.sqrt(tv * tv + 2.4 * Math.max(toStop, 0)));
          if (xi < this.slowTo[i] && this.slowV[i] < vm) vm = this.slowV[i];
          // El que llega a su destino frena para entrar al recinto.
          if (this.sinkSide[i]) vm = Math.min(vm, Math.sqrt(GATE_V * GATE_V + 2.4 * Math.max(this.sinkX[i] - xi, 0)));
          this.vmax[i] = vm;

          // Dónde tiene que detenerse, si es que tiene que hacerlo.
          let wall = Infinity;
          let why = 0;
          const v2 = vi * vi;
          if (through && toStop > -0.5 && (toStop >= 0 || vi < 1.5)) {
            const near = toStop < Math.max(30, v2 / 3);
            const can = toStop >= v2 / 9;
            const left = facing && nl >= 0 && this.turnK[i] === TURN_LEFT;
            if (ctrl === CTRL_SIGNAL) {
              if (state === RED) {
                wall = xStop;
                why = 1;
              } else if (state === YELLOW && toStop > vi * amber && !(left && toStop < 3 && this.wait[i] > 2)) {
                // Con amarillo sigue solo el que alcanza a pasar la línea antes del rojo.
                wall = xStop;
                why = 2;
              }
            } else if (gives && near && can && !this.mayGo(l, i, p === 0 && toStop < 3)) {
              wall = xStop;
              why = 3;
            }
            if (wall === Infinity && boxed && near && can && this.blocked(l)) {
              wall = xStop;
              why = 6;
            }
            if (wall === Infinity && left && near && can) {
              const accept = this.wait[i] < 20 ? 4 : this.wait[i] < 45 ? 2.5 : 0;
              if (this.oncoming(l) < accept) {
                wall = xStop;
                why = 4;
              }
            }
            if (wall === Infinity && nl >= 0 && toStop < 25 && can) {
              if (net.len[nl] >= SHORT_LINK_M) {
                // No se entra al cruce si no hay espacio para salir de él.
                if (net.b[l] + net.a[nl] > 6 && !this.room(i, nl, this.nextLane[i])) {
                  wall = xStop;
                  why = 5;
                }
              } else {
                // El tramo que sigue es parte del mismo cruce: se entra solo si también se puede salir de él.
                const n2 = this.next2[i];
                const nc = net.ctrl[nl];
                if (nc === CTRL_SIGNAL ? this.stop[nl] !== GREEN : (nc === CTRL_YIELD || nc === CTRL_EQUAL) && !this.mayGo(nl, i, false)) {
                  wall = xStop;
                  why = 3;
                } else if (net.crossers[nl].length && this.blocked(nl)) {
                  wall = xStop;
                  why = 6;
                } else if (!this.room(i, nl, this.nextLane[i]) || (n2 >= 0 && !this.room(i, n2, this.laneInto(nl, this.nextLane[i], n2, false)))) {
                  wall = xStop;
                  why = 5;
                }
              }
            }
            if (wall === Infinity && near && can && this.linkCount[l] <= this.holdAt[l] && this.wait[i] < QUEUE_LEAK_S) {
              // La cuadra todavía no junta la cola que le da el modelo.
              wall = xStop;
              why = WHY_QUEUE;
            }
            if (wall === Infinity && boxed && p === 0 && toStop < 2 + vi) {
              // El que va a entrar avisa, para que no entren dos a la vez.
              this.grantUntil[node] = this.t + 1.2;
              this.grantLink[node] = l;
            }
          }
          if (wall === Infinity && nl >= 0 && net.ctrl[nl] === CTRL_SIGNAL && this.stop[nl] !== GREEN) {
            // El semáforo de la cuadra que sigue está cerrado: se empieza a frenar desde esta.
            const far = length + net.len[nl] - net.b[nl];
            if (this.stop[nl] === RED || far - xi - half > vi * this.amber[nl]) {
              wall = far;
              why = this.stop[nl] === RED ? 1 : 2;
            }
          }
          if (why === 5 && !bus && p === 0 && this.wait[i] > DETOUR_S + (i & 15)) this.detour(i, l, lane);
          if (bus && this.stopAt[i] < 1e9) {
            const at = this.stopAt[i];
            if (lane !== lanes - 1) {
              // No alcanzó a ponerse en la pista del paradero: lo pasa de largo.
              if (xi + half > at - 6) this.pickStop(i, l, at + 1);
            } else {
              if (vi < 0.2 && at - xi - half < 2.5) this.dwell[i] -= h;
              if (this.dwell[i] <= 0) {
                this.pickStop(i, l, at + 1);
              } else if (at < wall) {
                wall = at;
                why = 7;
              }
            }
          }
          const plot = this.project;
          if (this.sinkSide[i] && this.dest[i] === 0 && plot && l === plot.gateFar?.link) {
            // El que entra al proyecto virando a la izquierda espera un hueco en el tránsito de frente.
            const at = this.sinkX[i] + half - 0.5;
            const accept = this.wait[i] < 20 ? LEFT_IN_GAP_S : this.wait[i] < 45 ? LEFT_IN_GAP_S / 2 : 0;
            if (at < wall && this.gateGap(plot.gate) < accept) {
              wall = at;
              why = 4;
              if (this.sinkX[i] - xi < 15) this.leftHeldAt = this.t;
            }
          }
          this.wall[i] = wall;

          // Euler: primero la velocidad, después la posición con la velocidad nueva.
          let vNew = vi + this.accel(i) * h;
          if (vNew < 0) vNew = 0;
          let xNew = xi + vNew * h;

          // Condiciones del paso. Nunca pasa al de adelante ni su línea de detención.
          let limit = wall - half;
          const j = this.lead[i];
          if (j >= 0) {
            const behind = x[j] + this.off[i] - GAP_MIN;
            if (behind < limit) limit = behind;
          }
          // Si en este paso su frente cruzaría la línea, no puede hacerlo con luz roja ni con el cruce ocupado.
          const lineX = xStop - half;
          const entering = xi <= lineX && xNew > lineX && limit > lineX;
          if (entering) {
            if (ctrl === CTRL_SIGNAL && state === RED) {
              limit = lineX;
              why = 1;
            } else if (boxed && this.busy(l)) {
              limit = lineX;
              why = 6;
            }
          }
          if (xNew > limit) {
            xNew = limit > xi ? limit : xi;
            vNew = (xNew - xi) / h;
            if (limit === wall - half || limit === lineX) this.stats.clamped++;
          }
          this.why[i] = why;
          this.brake[i] = vNew < 0.3 || (vNew - vi) / h < -0.6 ? 1 : 0;
          xp[i] = xi;
          x[i] = xNew;
          v[i] = vNew;

          this.wait[i] = vNew < 0.3 ? this.wait[i] + h : 0;
          if (this.lcT[i] < 1) this.lcT[i] = Math.min(1, this.lcT[i] + h / LANE_CHANGE_S);
          this.occupied[l] += h;
          this.travelled[l] += xNew - xi;
          const box = this.boxOf[i];
          if (box >= 0 && box !== l && xNew - half >= net.a[l] - 1) this.leaveBox(i);
          if (boxed && xi <= lineX && xNew > lineX) {
            this.leaveBox(i);
            this.boxOf[i] = l;
            this.boxCount[l]++;
          }
          if (xNew >= length) {
            // Pasa a la cuadra siguiente de inmediato, para que los demás ya lo vean ahí.
            this.cross(i);
            p--;
          } else if (xNew >= this.sinkX[i] || this.wait[i] > (this.boxOf[i] >= 0 ? BOX_STUCK_S : STUCK_S)) {
            this.leavers.push(i);
          }
        }
      }
    }
    for (const i of this.leavers) {
      if (!this.alive[i]) continue;
      const stuck = this.x[i] < this.sinkX[i];
      if (stuck) {
        this.stats.stuck++;
      } else {
        this.stats.arrived++;
        if (this.dest[i] === 0) {
          this.stats.projectIn++;
          this.doorDue = Math.max(this.doorDue - 1, DOOR_DUE_MIN);
        } else {
          this.stats.toGates++;
        }
        this.passes[this.link[i]]++;
      }
      this.detach(i);
      const plan = this.project;
      if (!stuck && this.dest[i] === 0 && plan?.driveIn && plan.laneIn) this.park(i, plan.driveIn, plan.laneIn);
      else this.retire(i, stuck ? 0 : this.sinkSide[i]);
    }

    const dem = this.dem;
    for (let k = 0; this.carsOn && k < dem.srcLinks.length; k++) {
      const l = dem.srcLinks[k];
      this.due[l] += dem.src[l] * h;
      while (this.due[l] >= this.need[l]) {
        if (!this.spawn(l)) {
          if (this.due[l] > this.need[l] + 2) {
            this.stats.lost += this.due[l] - this.need[l] - 2;
            this.due[l] = this.need[l] + 2;
          }
          break;
        }
        this.due[l] -= this.need[l];
        this.need[l] = -Math.log(1 - this.rand());
      }
    }
    for (let k = 0; this.carsOn && k < dem.gateLinks.length; k++) {
      const l = dem.gateLinks[k];
      this.gateDue[l] += dem.gate[l] * h;
      // De un portón sale un auto a la vez; los demás esperan adentro.
      if (this.gateDue[l] < this.gateNeed[l]) continue;
      if (this.spawnAtGate(l)) {
        this.gateDue[l] -= this.gateNeed[l];
        this.gateNeed[l] = -Math.log(1 - this.rand());
      } else if (this.gateDue[l] > this.gateNeed[l] + 3) {
        this.stats.lost += this.gateDue[l] - this.gateNeed[l] - 3;
        this.gateDue[l] = this.gateNeed[l] + 3;
      }
    }

    if (this.carsOn) this.spawnProject(h);
    else if (this.plotOn) this.spawnPlot(h);
    if (this.parkers.length) this.stepParkers(h);

    for (let r = 0; this.busesOn && r < this.runs.length; r++) {
      this.busDue[r] += this.busRate(r) * h;
      if (this.busDue[r] < 1) continue;
      if (this.spawnBus(r)) this.busDue[r] -= 1;
      else if (this.busDue[r] > 2) this.busDue[r] = 2;
    }

    const { order } = this;
    for (let q = 0; q < n; q++) {
      const i = order[q];
      if (this.alive[i] && this.lcNext[i] <= this.t) this.considerLaneChange(i);
    }

    while (this.ghosts.length && this.t - this.ghosts[0].t0 > FADE_S) this.ghosts.shift();
    this.t += h;
    if (this.t >= DAY_S) {
      this.t -= DAY_S;
      this.grantUntil.fill(0);
      for (let i = 0; i < this.top; i++) {
        this.born[i] -= DAY_S;
        this.lcNext[i] -= DAY_S;
      }
      for (const g of this.ghosts) g.t0 -= DAY_S;
    }
  }

  /** El auto llegó al final de su arco: pasa al siguiente o termina su viaje. */
  private cross(i: number) {
    const net = this.net;
    while (this.alive[i] && this.x[i] >= net.len[this.link[i]]) {
      const l = this.link[i];
      const nl = this.next[i];
      this.detach(i);
      this.passes[l]++;
      if (nl < 0) {
        this.stats.arrived++;
        this.retire(i, 0);
        return;
      }
      const lane = Math.min(this.nextLane[i], net.lanes[nl] - 1);
      let xNew = this.x[i] - net.len[l];
      const tail = this.laneVeh[net.laneBase[nl] + lane];
      if (tail.length) {
        const j = tail[tail.length - 1];
        xNew = Math.max(0, Math.min(xNew, this.x[j] - (this.len[j] + this.len[i]) / 2 - 0.3));
      }
      this.x[i] = xNew;
      this.prevLink[i] = l;
      this.prevLane[i] = this.lane[i];
      this.slowV[i] = this.turnV[i];
      this.slowTo[i] = net.a[nl] + this.len[i] / 2;
      if (this.route[i] >= 0) this.routePos[i]++;
      this.enter(i, nl, lane);
    }
  }

  private considerLaneChange(i: number) {
    const net = this.net;
    const { x, v, len } = this;
    const l = this.link[i];
    const lanes = net.lanes[l];
    if (lanes < 2) {
      this.lcNext[i] = this.t + 5;
      return;
    }
    this.lcNext[i] = this.t + 1.2 + 0.8 * this.rand();
    const xi = x[i];
    const xStop = net.len[l] - net.b[l];
    if (this.lcT[i] < 1 || xi < net.a[l] + 1 || xi > xStop - 6) return;
    const cur = this.lane[i];
    const base = net.laneBase[l];
    const nl = this.next[i];
    // Lejos del cruce todavía da lo mismo la pista.
    const bound = this.route[i] >= 0 || nl < 0 || xStop - xi < 160;
    const lo = bound ? this.wantLo[i] : 0;
    const hi = bound ? Math.min(this.wantHi[i], lanes - 1) : lanes - 1;
    const mandatory = cur < lo || cur > hi;
    const j = this.lead[i];
    const gapCur = j >= 0 && this.alive[j] && this.link[j] === l ? x[j] - xi - (len[j] + len[i]) / 2 : Infinity;
    if (!mandatory && (v[i] > 0.8 * this.vmax[i] || gapCur > 25 + 2 * v[i])) return;
    // El que tiene que cambiarse para virar insiste y acepta espacios más justos.
    if (mandatory) this.lcNext[i] = this.t + 0.4;
    const room = mandatory ? 1.5 : 2;

    let best = -1;
    let bestGap = mandatory ? -Infinity : gapCur + 8;
    let bestAt = 0;
    for (const c of mandatory ? [cur < lo ? cur + 1 : cur - 1] : [cur - 1, cur + 1]) {
      if (c < 0 || c >= lanes || (!mandatory && (c < lo || c > hi))) continue;
      const arr = this.laneVeh[base + c];
      let p = 0;
      while (p < arr.length && x[arr[p]] >= xi) p++;
      const front = p > 0 ? arr[p - 1] : NONE;
      const back = p < arr.length ? arr[p] : NONE;
      const gapF = front >= 0 ? x[front] - xi - (len[front] + len[i]) / 2 : 200;
      const gapB = back >= 0 ? xi - x[back] - (len[back] + len[i]) / 2 : Infinity;
      if (front >= 0 && gapF < room + (mandatory ? 1 : 1.5) * Math.max(0, v[i] - v[front])) continue;
      if (back >= 0 && gapB < room + (mandatory ? 0.3 : 0.4) * v[back] + (mandatory ? 1.5 : 2) * Math.max(0, v[back] - v[i])) continue;
      if (gapF > bestGap) {
        best = c;
        bestGap = gapF;
        bestAt = p;
      }
    }
    if (best < 0) return;
    const from = this.laneVeh[base + cur];
    from.splice(from.indexOf(i), 1);
    this.laneVeh[base + best].splice(bestAt, 0, i);
    this.lane[i] = best;
    this.lcFrom[i] = cur;
    this.lcT[i] = 0;
    this.lcNext[i] = this.t + (best >= lo && best <= hi ? 6 : 2.5);
    if (nl >= 0) this.nextLane[i] = this.laneFor(this.turnK[i], best, lanes, net.lanes[nl], false);
  }

  /**
   * Lleva la simulación a la hora del reloj. Tras un salto de hora parte de nuevo y calienta
   * unos cuadros antes de mostrarse. Devuelve true mientras necesita más cuadros.
   */
  advance(tClock: number, rate: number, playing: boolean, budgetMs = 9): boolean {
    const now = performance.now();
    const realDt = this.lastReal ? Math.min(now - this.lastReal, 100) : 16;
    this.lastReal = now;
    const moved = wrapDay(tClock - this.aim);
    this.aim = tClock;
    if (!this.seeded || moved < -0.01 || moved > Math.max(5, rate * 0.15)) {
      this.stale = true;
      this.staleAt = this.seeded ? now : -Infinity;
      this.ready = false;
    }
    if (this.stale) {
      this.alpha = Math.max(0, this.alpha - realDt / 120);
      if (now - this.staleAt < SETTLE_MS) return true;
      this.seed(tClock - (playing && rate > 60 ? 0 : WARM_S));
      this.stale = false;
      this.seeded = true;
      this.alpha = 0;
    }
    let lag = wrapDay(tClock - this.t);
    if (this.ready && lag > Math.max(20, rate * 0.5)) {
      // No alcanza a simular tan rápido: se salta el tiempo que falta.
      this.t = (((tClock - 1) % DAY_S) + DAY_S) % DAY_S;
      lag = 1;
    }
    if (lag > 1e-9) {
      const hMax = !this.ready ? WARM_STEP_S : rate <= 1 ? 0.25 : rate <= 60 ? 0.5 : 1;
      let steps = Math.ceil(lag / hMax - 1e-9);
      const h = lag / steps;
      while (steps-- > 0) {
        this.step(h);
        if (performance.now() - now > budgetMs) break;
      }
    }
    if (this.ready && this.demBin >= 0) demandSoon(this.net, (this.demBin + 1) % this.net.data.meta.bins, 1.5);
    if (!this.ready) {
      if (wrapDay(tClock - this.t) <= 0.26) this.ready = true;
    } else if (this.alpha < 1) {
      this.alpha = Math.min(1, this.alpha + realDt / 350);
    }
    return !this.ready || this.alpha < 1;
  }

  /** Opacidad de un auto: sube al entrar al tránsito. */
  fade(i: number): number {
    // El auto del proyecto que sale a la calle ya venía a la vista por dentro del terreno.
    if (this.dest[i] > 0 && this.project?.driveOut) return 1;
    const age = this.t - this.born[i];
    return age >= FADE_S ? 1 : Math.max(0, age / FADE_S);
  }

  /** Dónde va un auto que ya salió del tránsito mientras se desvanece; devuelve su opacidad. */
  ghostPose(g: Ghost, out: PointOnLine): number {
    const age = Math.min(Math.max(this.t - g.t0, 0), FADE_S);
    const f = age / FADE_S;
    // Sigue un poco más, frenando; el que llegó a su destino dobla hacia el portón.
    const along = (g.speed * age * (1 - f / 2)) / this.net.data.mpu;
    const side = (g.drift * GATE_DRIFT_M * f) / this.net.data.mpu;
    out.u = g.u + g.du * along - g.dv * side;
    out.v = g.v + g.dv * along + g.du * side;
    const lean = g.drift * 1.2 * f;
    const norm = Math.hypot(1, lean);
    out.du = (g.du - g.dv * lean) / norm;
    out.dv = (g.dv + g.du * lean) / norm;
    return 1 - f;
  }

  private alongPath(p: Parker, s: number, out: PointOnLine) {
    const { path, cum } = p;
    let k = 1;
    while (k < cum.length - 1 && cum[k] <= s) k++;
    const span = cum[k] - cum[k - 1];
    const f = span > 0 ? Math.min(Math.max((s - cum[k - 1]) / span, 0), 1) : 1;
    const a = 2 * (k - 1);
    out.u = path[a] + (path[a + 2] - path[a]) * f;
    out.v = path[a + 1] + (path[a + 3] - path[a + 1]) * f;
  }

  /** Dónde va un auto por dentro del terreno; devuelve su opacidad: el que llegó al edificio se pierde de vista y el que va a salir aparece desde ahí. */
  parkerPose(p: Parker, out: PointOnLine): number {
    const total = p.cum[p.cum.length - 1];
    const s = Math.min(Math.max(p.s, 0), total);
    // El rumbo mira un poco atrás y adelante, para que el auto doble de a poco en cada quiebre del camino.
    this.alongPath(p, Math.max(s - PARK_TURN_M, 0), poseA);
    this.alongPath(p, Math.min(s + PARK_TURN_M, total), poseB);
    const du = poseB.u - poseA.u;
    const dv = poseB.v - poseA.v;
    const norm = Math.hypot(du, dv) || 1;
    this.alongPath(p, s, out);
    out.du = du / norm;
    out.dv = dv / norm;
    if (p.dest < 0) return s < total ? 1 : Math.min(1, Math.max(p.rest, 0) / PARK_FADE_S);
    return Math.min(1, p.age / PARK_FADE_S);
  }

  /** Posición y rumbo del auto en el mapa: sobre su pista, o sobre la curva que cruza la intersección. */
  pose(i: number, out: PointOnLine): PointOnLine {
    const net = this.net;
    const segs = net.data.segments;
    const l = this.link[i];
    const xi = this.x[i];
    const lane = this.lane[i];
    const nl = this.next[i];
    const b = net.b[l];
    const pl = this.prevLink[i];
    if (nl >= 0 && xi > net.len[l] - b) {
      this.connector(l, lane, nl, this.nextLane[i], (xi - (net.len[l] - b)) / (b + net.a[nl]), out);
    } else if (pl >= 0 && xi < net.a[l]) {
      this.connector(pl, this.prevLane[i], l, lane, (net.b[pl] + xi) / (net.b[pl] + net.a[l]), out);
    } else {
      const lines = segs[net.seg[l]].laneLines;
      pointAt(lines[Math.min(lane, lines.length - 1)], net.s0[l] + xi, out);
      if (this.lcT[i] < 1) {
        pointAt(lines[Math.min(this.lcFrom[i], lines.length - 1)], net.s0[l] + xi, poseB);
        const f = this.lcT[i];
        const w = f * f * (3 - 2 * f);
        out.u = poseB.u + (out.u - poseB.u) * w;
        out.v = poseB.v + (out.v - poseB.v) * w;
      }
    }
    const side = this.side[i];
    const age = this.t - this.born[i];
    if (side && age < GATE_S) {
      // Sale del recinto en diagonal y se va enderezando al tomar la pista.
      const rest = 1 - age / GATE_S;
      const d = (side * rest * rest * GATE_DRIFT_M) / net.data.mpu;
      const lean = (side * 2 * rest * GATE_DRIFT_M) / (GATE_S * Math.max(this.v[i], 1.5));
      const norm = Math.hypot(1, lean);
      const { du, dv } = out;
      out.u -= dv * d;
      out.v += du * d;
      out.du = (du + dv * lean) / norm;
      out.dv = (dv - du * lean) / norm;
    }
    return out;
  }

  private connector(l1: number, lane1: number, l2: number, lane2: number, f: number, out: PointOnLine) {
    const net = this.net;
    const segs = net.data.segments;
    const lines1 = segs[net.seg[l1]].laneLines;
    const lines2 = segs[net.seg[l2]].laneLines;
    pointAt(lines1[Math.min(lane1, lines1.length - 1)], net.s0[l1] + net.len[l1] - net.b[l1], poseA);
    pointAt(lines2[Math.min(lane2, lines2.length - 1)], net.s0[l2] + net.a[l2], poseB);
    const t = f < 0 ? 0 : f > 1 ? 1 : f;
    const k = 0.4 * Math.hypot(poseB.u - poseA.u, poseB.v - poseA.v);
    const c1u = poseA.u + k * poseA.du;
    const c1v = poseA.v + k * poseA.dv;
    const c2u = poseB.u - k * poseB.du;
    const c2v = poseB.v - k * poseB.dv;
    const s = 1 - t;
    out.u = s * s * s * poseA.u + 3 * s * s * t * c1u + 3 * s * t * t * c2u + t * t * t * poseB.u;
    out.v = s * s * s * poseA.v + 3 * s * s * t * c1v + 3 * s * t * t * c2v + t * t * t * poseB.v;
    const du = 3 * s * s * (c1u - poseA.u) + 6 * s * t * (c2u - c1u) + 3 * t * t * (poseB.u - c2u);
    const dv = 3 * s * s * (c1v - poseA.v) + 6 * s * t * (c2v - c1v) + 3 * t * t * (poseB.v - c2v);
    const norm = Math.hypot(du, dv);
    if (norm > 0) {
      out.du = du / norm;
      out.dv = dv / norm;
    } else {
      out.du = poseA.du;
      out.dv = poseA.dv;
    }
  }

  /** Recorre los autos de los arcos que tocan el rectángulo dado. */
  forEachIn(u0: number, v0: number, u1: number, v1: number, visit: (i: number) => void) {
    const net = this.net;
    const { bbox } = net;
    for (let l = 0; l < net.nLinks; l++) {
      if (!this.linkCount[l]) continue;
      const k = l * 4;
      if (bbox[k + 2] < u0 || bbox[k] > u1 || bbox[k + 3] < v0 || bbox[k + 1] > v1) continue;
      for (let lane = 0; lane < net.lanes[l]; lane++) {
        const arr = this.laneVeh[net.laneBase[l] + lane];
        for (let p = 0; p < arr.length; p++) visit(arr[p]);
      }
    }
  }

  resetStats() {
    this.passes.fill(0);
    this.occupied.fill(0);
    this.travelled.fill(0);
    this.stats = { spawned: 0, fromGates: 0, toGates: 0, lost: 0, stuck: 0, arrived: 0, replanned: 0, clamped: 0, projectIn: 0, projectOut: 0 };
  }
}

const sims = new WeakMap<TwinData, MicroSim>();

/** Proyecto fijado por la última llamada a setSimProject; null si no hay ninguno. */
let currentProject: { net: MicroNet; data: TwinData; plan: TripPlan } | null = null;

export function simOf(data: TwinData): MicroSim {
  let sim = sims.get(data);
  if (!sim) {
    sim = new MicroSim(data);
    sims.set(data, sim);
  }
  return sim;
}

export function invalidateSim(data: TwinData) {
  sims.get(data)?.invalidate();
}

/** Descarta la simulación de `data`: la próxima se arma de nuevo, con la red como esté. */
export function resetSim(data: TwinData) {
  sims.delete(data);
  if (currentProject?.data === data) currentProject = null;
}

/** Fija el proyecto cuyos autos se simulan sobre la red de `data`, o ninguno. */
export function setSimProject(data: TwinData, trips: ProjectTrips | null) {
  const sim = simOf(data);
  sim.setProject(trips);
  currentProject = trips && sim.projectPlan ? { net: sim.net, data, plan: sim.projectPlan } : null;
}

// Barrera para que una ruta nunca recorra un arco más de lo que hay arcos en la red.
const MAX_HOPS = 1000;
const TOP_STREETS = 3;

export interface ProjectRoutesThrough {
  arrivals: { street: string; share: number }[];
  departures: { street: string; share: number }[];
  segmentIds: string[];
}

/**
 * Rutas de los autos del proyecto que pasan por el tramo dado.
 *
 * Args: `segmentId` es el id del tramo en data.segments.
 * Returns: Las calles desde las que llegan y hacia las que salen los autos del proyecto,
 * con su parte del total de autos, y los tramos de la red por los que recorren esas rutas.
 * Null si no hay proyecto simulado.
 */
export function projectRoutesThrough(segmentId: string): ProjectRoutesThrough | null {
  const current = currentProject;
  if (!current) return null;
  const { net, data, plan } = current;
  const segIndex = data.segments.findIndex((seg) => seg.id === segmentId);
  if (segIndex < 0) return { arrivals: [], departures: [], segmentIds: [] };
  const segIdOf = (l: number) => data.segments[net.seg[l]].id;
  const walk = (from: number, hops: Int32Array, dest: number): number[] => {
    const path: number[] = [];
    let l = from;
    for (let steps = 0; l !== NONE && steps < MAX_HOPS; steps++) {
      path.push(l);
      if (l === dest) break;
      l = hops[l];
    }
    return path;
  };
  const segmentIds = new Set<string>();
  const arrivalsByStreet = new Map<string, number>();
  for (let i = 0; i < plan.entries.length; i++) {
    const entry = plan.entries[i];
    const weight = plan.entryCum[i] - (i > 0 ? plan.entryCum[i - 1] : 0);
    const path = walk(entry, plan.hops[0], plan.gate.link);
    if (!path.some((l) => net.seg[l] === segIndex)) continue;
    const street = data.segments[net.seg[entry]].name;
    arrivalsByStreet.set(street, (arrivalsByStreet.get(street) ?? 0) + weight);
    for (const l of path) segmentIds.add(segIdOf(l));
  }
  const departuresByStreet = new Map<string, number>();
  for (let k = 0; k < plan.exits.length; k++) {
    const exit = plan.exits[k];
    const weight = plan.exitCum[k] - (k > 0 ? plan.exitCum[k - 1] : 0);
    const path = walk(plan.gateOut.link, plan.hops[k + 1], exit);
    if (!path.some((l) => net.seg[l] === segIndex)) continue;
    const street = data.segments[net.seg[exit]].name;
    departuresByStreet.set(street, (departuresByStreet.get(street) ?? 0) + weight);
    for (const l of path) segmentIds.add(segIdOf(l));
  }
  const top = (byStreet: Map<string, number>) =>
    [...byStreet.entries()]
      .map(([street, share]) => ({ street, share }))
      .sort((a, b) => b.share - a.share)
      .slice(0, TOP_STREETS);
  return { arrivals: top(arrivalsByStreet), departures: top(departuresByStreet), segmentIds: [...segmentIds] };
}
