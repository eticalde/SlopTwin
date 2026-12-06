export interface IconStroke {
  d: string;
  fill?: "ink" | "paper";
  width?: number;
}

export type IconName = "speed" | "car" | "bus" | "route" | "metro" | "signal" | "stop" | "building" | "count" | "filter" | "school" | "health" | "zones";

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}` +
  `h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

/** Trazos de cada ícono en una grilla de 18×18, compartidos por la interfaz y el mapa. */
export const ICON_SHAPES: Record<IconName, IconStroke[]> = {
  speed: [{ d: "M3 13.5a6 6 0 1 1 12 0" }, { d: "M9 13.5l3.2-4" }, { d: circle(9, 13.5, 0.9), fill: "ink" }],
  car: [
    { d: "M2.5 12.5v-2.2l1.6-3.6h9.8l1.6 3.6v2.2z" },
    { d: "M4.6 10.3h8.8" },
    { d: circle(5.5, 13.2, 1.2), fill: "paper" },
    { d: circle(12.5, 13.2, 1.2), fill: "paper" },
  ],
  bus: [
    { d: rect(3.5, 2.5, 11, 11.5, 1.5) },
    { d: "M3.5 9h11M7 4.8h4" },
    { d: circle(6.2, 11.4, 0.7), fill: "ink" },
    { d: circle(11.8, 11.4, 0.7), fill: "ink" },
    { d: "M5.5 14v1.5M12.5 14v1.5" },
  ],
  route: [
    { d: circle(4, 13.5, 1.6) },
    { d: circle(14, 4.5, 1.6) },
    { d: "M5.6 13.5h4.4a2.5 2.5 0 0 0 0-5H8a2.5 2.5 0 0 1 0-5h4.4" },
  ],
  metro: [
    { d: rect(4, 2.5, 10, 10.5, 2.5) },
    { d: "M4 7.5h10" },
    { d: circle(6.8, 10.3, 0.7), fill: "ink" },
    { d: circle(11.2, 10.3, 0.7), fill: "ink" },
    { d: "M6.5 13l-1.8 2.8M11.5 13l1.8 2.8" },
  ],
  signal: [
    { d: rect(5.25, 1.25, 7.5, 15.5, 2.75), fill: "ink" },
    { d: circle(9, 4.85, 1.75), fill: "paper", width: 0.3 },
    { d: circle(9, 9, 1.75), fill: "paper", width: 0.3 },
    { d: circle(9, 13.15, 1.75), fill: "paper", width: 0.3 },
  ],
  stop: [{ d: "M6 16V2.5" }, { d: rect(6, 2.5, 8, 5.5, 0.5), fill: "paper" }, { d: "M8.2 5.2h3.6" }, { d: "M4 16h4" }],
  building: [
    { d: "M3 15.5V3.5h7.5v12M10.5 7.5H15v8" },
    { d: "M2 15.5h14" },
    { d: "M5.3 6h.1M8.2 6h.1M5.3 9h.1M8.2 9h.1M5.3 12h.1M8.2 12h.1M12.7 10.5h.1M12.7 13h.1", width: 1.8 },
  ],
  count: [
    { d: rect(3.5, 3, 11, 13, 1), fill: "paper" },
    { d: "M7 3V2h4v1" },
    { d: "M6.2 7.5v5M8.2 7.5v5M10.2 7.5v5M5.4 11.6l6-3.2" },
  ],
  filter: [{ d: "M2.5 3.5h13l-5 6v5l-3 1.5v-6.5z" }],
  zones: [{ d: rect(2.5, 2.5, 5.5, 5.5, 1) + rect(10, 2.5, 5.5, 5.5, 1) + rect(2.5, 10, 5.5, 5.5, 1) + rect(10, 10, 5.5, 5.5, 1) }],
  school: [{ d: "M2.5 8.5l6.5-5 6.5 5" }, { d: "M4 7.5v7.5h10V7.5" }, { d: "M7.5 15v-4h3v4" }],
  health: [{ d: "M7 3h4v4h4v4h-4v4H7v-4H3V7h4z" }],
};

const cache = new Map<string, Path2D>();

/** Dibuja un ícono centrado en (x, y) con `size` px de lado. */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  name: IconName,
  x: number,
  y: number,
  size: number,
  ink: string,
  paper: string,
) {
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 18, size / 18);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ink;
  for (const stroke of ICON_SHAPES[name]) {
    let path = cache.get(stroke.d);
    if (!path) {
      path = new Path2D(stroke.d);
      cache.set(stroke.d, path);
    }
    if (stroke.fill) {
      ctx.fillStyle = stroke.fill === "ink" ? ink : paper;
      ctx.fill(path);
    }
    ctx.lineWidth = stroke.width ?? 1.5;
    ctx.stroke(path);
  }
  ctx.restore();
}
