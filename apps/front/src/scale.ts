import { interpolateLab, scaleLinear } from "d3";

export const COLORS = {
  plano: "#F4F1EA",
  planoOut: "#E9E4D8",
  papel: "#FBFAF6",
  tinta: "#111B2B",
  grafito: "#4A5568",
  linea: "#DDD7CA",
  azul: "#2449C9",
  azulProfundo: "#1D3BA6",
  naranja: "#B9450E",
  lento: "#A8380C",
  medio: "#F08A3C",
  fluido: "#7C92DA",
  agua: "#D3DCF5",
  bordeCalle: "#C2CBEA",
  edificioBorde: "#A9B6E6",
  verdeBici: "#3F8F66",
  verde: "#1E7A4E",
  grilla: "rgba(36, 73, 201, 0.16)",
};

export const ratioColor = scaleLinear<string>()
  .domain([0.25, 0.55, 0.85])
  .range([COLORS.lento, COLORS.medio, COLORS.fluido])
  .interpolate(interpolateLab)
  .clamp(true);

export const DIFF_KMH = 8;

export const diffColor = scaleLinear<string>()
  .domain([-DIFF_KMH, 0, DIFF_KMH])
  .range([COLORS.lento, "#CFC8B8", COLORS.fluido])
  .interpolate(interpolateLab)
  .clamp(true);

export const CLASS_LABEL: Record<string, string> = {
  motorway: "Autopista",
  trunk: "Vía expresa",
  primary: "Vía troncal",
  secondary: "Vía colectora",
  tertiary: "Vía de servicio",
  residential: "Vía local",
  unclassified: "Vía local",
  link: "Enlace",
};

export const CLASS_RANK: Record<string, number> = {
  motorway: 6,
  trunk: 5,
  primary: 4,
  secondary: 3,
  link: 3,
  tertiary: 2,
  residential: 1,
  unclassified: 1,
};

export const number = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });
