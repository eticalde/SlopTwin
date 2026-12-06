import { COLORS } from "../scale";

// Vehículos vistos en planta. Una pose es [x, y, du, dv]: posición en pantalla y sentido de avance;
// los autos agregan un quinto valor, 1 si van frenados por congestión.
// Vertices como pares x, y consecutivos en metros.
type Shape = readonly number[];

export const CAR_L = 4.4;
export const CAR_W = 1.8;
const CAR_BODY: Shape = [
  CAR_L / 2 - 0.55, CAR_W / 2,
  CAR_L / 2, CAR_W / 2 - 0.45,
  CAR_L / 2, -CAR_W / 2 + 0.45,
  CAR_L / 2 - 0.55, -CAR_W / 2,
  -CAR_L / 2 + 0.3, -CAR_W / 2,
  -CAR_L / 2, -CAR_W / 2 + 0.3,
  -CAR_L / 2, CAR_W / 2 - 0.3,
  -CAR_L / 2 + 0.3, CAR_W / 2,
];
// Con poco zoom el auto mide pocos píxeles y no se le ven las esquinas: la caja tiene la mitad de vértices.
const CAR_BOX: Shape = [
  CAR_L / 2, CAR_W / 2,
  CAR_L / 2, -CAR_W / 2,
  -CAR_L / 2, -CAR_W / 2,
  -CAR_L / 2, CAR_W / 2,
];
const CAR_WINDSHIELD: Shape = [
  1.25, 0.62,
  1.25, -0.62,
  0.55, -0.74,
  0.55, 0.74,
];
const CAR_REAR: Shape = [
  -1.05, 0.7,
  -1.05, -0.7,
  -1.55, -0.62,
  -1.55, 0.62,
];

const CAR_BRAKES: Shape[] = [
  [
    -CAR_L / 2 + 0.2, CAR_W / 2 - 0.15,
    -CAR_L / 2 + 0.2, CAR_W / 2 - 0.65,
    -CAR_L / 2 - 0.45, CAR_W / 2 - 0.65,
    -CAR_L / 2 - 0.45, CAR_W / 2 - 0.15,
  ],
  [
    -CAR_L / 2 + 0.2, -CAR_W / 2 + 0.65,
    -CAR_L / 2 + 0.2, -CAR_W / 2 + 0.15,
    -CAR_L / 2 - 0.45, -CAR_W / 2 + 0.15,
    -CAR_L / 2 - 0.45, -CAR_W / 2 + 0.65,
  ],
];
// Con poco zoom no se ve el espacio entre las dos luces: una franja dibuja ambas.
const CAR_BRAKE_STRIP: Shape[] = [
  [
    -CAR_L / 2 + 0.2, CAR_W / 2 - 0.15,
    -CAR_L / 2 + 0.2, -CAR_W / 2 + 0.15,
    -CAR_L / 2 - 0.45, -CAR_W / 2 + 0.15,
    -CAR_L / 2 - 0.45, CAR_W / 2 - 0.15,
  ],
];
export const CAR_STRIDE = 5;
const BRAKE = COLORS.lento;

export const BUS_L = 12;
export const BUS_W = 2.55;
const BUS_BODY: Shape = [
  BUS_L / 2 - 0.5, BUS_W / 2,
  BUS_L / 2, BUS_W / 2 - 0.35,
  BUS_L / 2, -BUS_W / 2 + 0.35,
  BUS_L / 2 - 0.5, -BUS_W / 2,
  -BUS_L / 2 + 0.25, -BUS_W / 2,
  -BUS_L / 2, -BUS_W / 2 + 0.25,
  -BUS_L / 2, BUS_W / 2 - 0.25,
  -BUS_L / 2 + 0.25, BUS_W / 2,
];
const BUS_WINDSHIELD: Shape = [
  BUS_L / 2 - 0.15, 1.0,
  BUS_L / 2 - 0.15, -1.0,
  BUS_L / 2 - 0.75, -1.1,
  BUS_L / 2 - 0.75, 1.1,
];
const BUS_ROOF: Shape[] = [
  [
    3.6, 0.65,
    3.6, -0.65,
    1.8, -0.65,
    1.8, 0.65,
  ],
  [
    -1.2, 0.65,
    -1.2, -0.65,
    -3.0, -0.65,
    -3.0, 0.65,
  ],
];

/**
 * Agrega al path actual la figura girada y escalada en la pose i. La cierra volviendo a su primer punto: con miles de
 * figuras en un path, closePath de Chrome tarda en proporción al path entero.
 */
function addShape(ctx: CanvasRenderingContext2D, shape: Shape, poses: number[], i: number, s: number, dx = 0, dy = 0) {
  const x = poses[i] + dx;
  const y = poses[i + 1] + dy;
  const fx = poses[i + 2] * s;
  const fy = poses[i + 3] * s;
  const a0 = shape[0];
  const b0 = shape[1];
  const x0 = x + a0 * fx - b0 * fy;
  const y0 = y + a0 * fy + b0 * fx;
  ctx.moveTo(x0, y0);
  for (let k = 2; k < shape.length; k += 2) {
    const a = shape[k];
    const b = shape[k + 1];
    ctx.lineTo(x + a * fx - b * fy, y + a * fy + b * fx);
  }
  ctx.lineTo(x0, y0);
}

function fillAll(ctx: CanvasRenderingContext2D, shape: Shape, poses: number[], s: number, stride: number, dx = 0, dy = 0) {
  ctx.beginPath();
  for (let i = 0; i < poses.length; i += stride) addShape(ctx, shape, poses, i, s, dx, dy);
  ctx.fill();
}

/**
 * Autos: carrocería de tinta con parabrisas y luneta claros, y luces de freno si van frenando o detenidos.
 * Con `body` van de ese color y con borde de papel, para distinguirlos del resto.
 */
export function drawCars(ctx: CanvasRenderingContext2D, poses: number[], ppm: number, alpha = 1, body?: string) {
  if (!poses.length || alpha <= 0) return;
  // Bajo cierto zoom se exagera el tamaño para que el auto siga leyéndose.
  const s = Math.max(ppm, 0.95);
  const detailed = s * CAR_W >= 4.5;
  const outline = detailed ? CAR_BODY : CAR_BOX;
  const brakes = detailed ? CAR_BRAKES : CAR_BRAKE_STRIP;

  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(21, 24, 51, 0.16)";
  fillAll(ctx, outline, poses, s, CAR_STRIDE, 0.8, 1);

  if (body) {
    ctx.strokeStyle = COLORS.papel;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.beginPath();
    for (let i = 0; i < poses.length; i += CAR_STRIDE) addShape(ctx, outline, poses, i, s);
    ctx.stroke();
  }
  ctx.fillStyle = body ?? COLORS.tinta;
  ctx.globalAlpha = (body ? 1 : 0.9) * alpha;
  fillAll(ctx, outline, poses, s, CAR_STRIDE);
  ctx.globalAlpha = alpha;

  ctx.fillStyle = BRAKE;
  ctx.beginPath();
  for (let i = 0; i < poses.length; i += CAR_STRIDE) {
    if (poses[i + 4]) for (const light of brakes) addShape(ctx, light, poses, i, s);
  }
  ctx.fill();

  if (detailed) {
    ctx.fillStyle = "rgba(251, 251, 254, 0.82)";
    ctx.beginPath();
    for (let i = 0; i < poses.length; i += CAR_STRIDE) {
      addShape(ctx, CAR_WINDSHIELD, poses, i, s);
      addShape(ctx, CAR_REAR, poses, i, s);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** Buses: carrocería del color del recorrido, borde de papel, parabrisas oscuro y equipos en el techo. */
export function drawBuses(ctx: CanvasRenderingContext2D, byColor: Map<string, number[]>, ppm: number) {
  const s = Math.max(ppm, 0.85);
  const detailed = s * BUS_W >= 4;

  for (const poses of byColor.values()) {
    ctx.fillStyle = "rgba(21, 24, 51, 0.18)";
    fillAll(ctx, BUS_BODY, poses, s, 4, 1, 1.3);
  }
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = COLORS.papel;
  for (const [color, poses] of byColor) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < poses.length; i += 4) addShape(ctx, BUS_BODY, poses, i, s);
    ctx.stroke();
    ctx.fill();
  }
  if (!detailed) return;

  ctx.fillStyle = "rgba(21, 24, 51, 0.85)";
  ctx.beginPath();
  for (const poses of byColor.values()) for (let i = 0; i < poses.length; i += 4) addShape(ctx, BUS_WINDSHIELD, poses, i, s);
  ctx.fill();
  ctx.fillStyle = "rgba(251, 251, 254, 0.55)";
  ctx.beginPath();
  for (const poses of byColor.values()) for (let i = 0; i < poses.length; i += 4) for (const roof of BUS_ROOF) addShape(ctx, roof, poses, i, s);
  ctx.fill();
}
