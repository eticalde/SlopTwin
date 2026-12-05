import { interpolateLab, scaleLinear } from "d3";

export const COLORS = {
  plano: "#EEF1F4",
  planoOut: "#E3E7EC",
  papel: "#F7F8FA",
  tinta: "#1C2430",
  grafito: "#5B6675",
  linea: "#CBD2DA",
  lento: "#B3261E",
  medio: "#E09A2C",
  fluido: "#2F6DA3",
  verde: "#DCE7D8",
  agua: "#CADDEC",
  edificio: "#DEE3E9",
  edificioBorde: "#CDD4DC",
};

export const ratioColor = scaleLinear<string>()
  .domain([0.25, 0.55, 0.85])
  .range([COLORS.lento, COLORS.medio, COLORS.fluido])
  .interpolate(interpolateLab)
  .clamp(true);

export const DIFF_KMH = 8;

export const diffColor = scaleLinear<string>()
  .domain([-DIFF_KMH, 0, DIFF_KMH])
  .range([COLORS.lento, "#C3CAD3", COLORS.fluido])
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
