import { interpolateLab, scaleLinear } from "d3";

export const COLORS = {
  plano: "#F3F3F8",
  planoOut: "#E6E6EF",
  papel: "#FBFBFE",
  tinta: "#151833",
  grafito: "#4B4F66",
  linea: "#DCDCE8",
  marca: "#4338CA",
  marcaProfunda: "#3730A3",
  marcaClara: "#A5A0F5",
  proyecto: "#4338CA",
  lento: "#C8321F",
  medio: "#E5A50A",
  fluido: "#2F9E64",
  agua: "#D2D6F4",
  bordeCalle: "#C6C8EC",
  edificioBorde: "#ABACE6",
  verdeBici: "#3F8F66",
  verde: "#1E7A4E",
  gris: "#8B8EA6",
  grilla: "rgba(67, 56, 202, 0.16)",
};

export const ratioColor = scaleLinear<string>()
  .domain([0.25, 0.55, 0.85])
  .range([COLORS.lento, COLORS.medio, COLORS.fluido])
  .interpolate(interpolateLab)
  .clamp(true);

export const DIFF_KMH = 8;

export const diffColor = scaleLinear<string>()
  .domain([-DIFF_KMH, 0, DIFF_KMH])
  .range([COLORS.lento, "#C9C9D6", COLORS.fluido])
  .interpolate(interpolateLab)
  .clamp(true);

// Paletas precalculadas en 64 tonos: evitan interpolar color por calle en cada redibujo.
const STEPS = 64;

function quantize(scale: (x: number) => string, lo: number, hi: number) {
  const table = Array.from({ length: STEPS }, (_, i) => scale(lo + ((hi - lo) * i) / (STEPS - 1)));
  return (x: number) => {
    const i = Math.round(((x - lo) / (hi - lo)) * (STEPS - 1));
    return table[i < 0 ? 0 : i >= STEPS ? STEPS - 1 : i];
  };
}

export const ratioColorQ = quantize(ratioColor, 0.25, 0.85);

export const diffColorQ = quantize(diffColor, -DIFF_KMH, DIFF_KMH);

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
