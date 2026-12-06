export interface IconStroke {
  d: string;
  fill?: "ink" | "paper";
  width?: number;
}

export type IconName =
  | "speed"
  | "car"
  | "bus"
  | "route"
  | "metro"
  | "signal"
  | "stop"
  | "building"
  | "count"
  | "imiv"
  | "filter"
  | "parking"
  | "shop"
  | "factory"
  | "school"
  | "health"
  | "fuel"
  | "sport"
  | "house"
  | "zones";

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
  stop: [
    { d: "M9 11.5v5.5", width: 1.9 },
    { d: rect(2.75, 1.25, 12.5, 10.25, 2), fill: "ink" },
    { d: rect(5.5, 3, 7, 6.6, 1.3), fill: "paper", width: 0.3 },
    { d: rect(6.4, 3.85, 5.2, 2.5, 0.5), fill: "ink", width: 0.3 },
    { d: circle(7.25, 8.1, 0.6), fill: "ink", width: 0.2 },
    { d: circle(10.75, 8.1, 0.6), fill: "ink", width: 0.2 },
  ],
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
  imiv: [
    { d: "M4 2.5h6.5l3.5 3.5v9.5H4z", fill: "paper" },
    { d: "M10.5 2.5V6H14" },
    { d: "M6.5 9h5M6.5 11.5h5M6.5 14h2.5" },
  ],
  filter: [{ d: "M2.5 3.5h13l-5 6v5l-3 1.5v-6.5z" }],
  parking: [{ d: rect(2.5, 2.5, 13, 13, 2.5) }, { d: "M7 13.2V5.4h2.6a2.4 2.4 0 0 1 0 4.8H7" }],
  shop: [{ d: "M3.8 6.5h10.4l-.9 9H4.7z" }, { d: "M6.5 8.6V5.2a2.5 2.5 0 0 1 5 0v3.4" }],
  factory: [{ d: "M2.5 15.5V8.5l4 2.4V8.5l4 2.4V3.5h3l1 12z" }],
  school: [
    { d: "M1.8 7.2L9 3.8l7.2 3.4L9 10.6z" },
    { d: "M4.8 8.8v3.3c0 1 1.9 2.1 4.2 2.1s4.2-1.1 4.2-2.1V8.8" },
    { d: "M16.2 7.2v4" },
  ],
  health: [{ d: "M7 2.8h4V7h4.2v4H11v4.2H7V11H2.8V7H7z" }],
  fuel: [
    { d: rect(3, 2.8, 7.5, 12.7, 1.2) },
    { d: "M5 5.3h3.5v3H5z" },
    { d: "M10.5 8.5h1.2a1.3 1.3 0 0 1 1.3 1.3v3a1.1 1.1 0 0 0 2.2 0V6.8l-1.9-1.9" },
  ],
  sport: [{ d: circle(9, 9, 6.2) }, { d: "M9 2.8v12.4" }, { d: "M4.2 5a7 7 0 0 1 0 8M13.8 5a7 7 0 0 0 0 8" }],
  house: [{ d: "M2.5 9.2L9 3.2l6.5 6" }, { d: "M4.3 8v7.3h9.4V8" }, { d: "M7.6 15.3v-3.8h2.8v3.8" }],
  zones: [{ d: rect(2.5, 2.5, 5.5, 5.5, 1) + rect(10, 2.5, 5.5, 5.5, 1) + rect(2.5, 10, 5.5, 5.5, 1) + rect(10, 10, 5.5, 5.5, 1) }],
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
