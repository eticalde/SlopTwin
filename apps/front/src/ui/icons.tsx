import { ICON_SHAPES, type IconName } from "../iconShapes";

export function Icon({ name, className = "layer-icon" }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICON_SHAPES[name].map((stroke) => (
        <path
          key={stroke.d}
          d={stroke.d}
          fill={stroke.fill === "ink" ? "currentColor" : stroke.fill === "paper" ? "var(--papel)" : undefined}
          strokeWidth={stroke.width}
        />
      ))}
    </svg>
  );
}
