import type { ReactNode } from "react";

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      className="layer-icon"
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
      {children}
    </svg>
  );
}

export const SpeedIcon = () => (
  <Icon>
    <path d="M3 13.5a6 6 0 1 1 12 0" />
    <path d="M9 13.5l3.2-4" />
    <circle cx="9" cy="13.5" r="0.9" fill="currentColor" />
  </Icon>
);

export const CarIcon = () => (
  <Icon>
    <path d="M2.5 12.5v-2.2l1.6-3.6h9.8l1.6 3.6v2.2z" />
    <path d="M4.6 10.3h8.8" />
    <circle cx="5.5" cy="13.2" r="1.2" fill="var(--papel)" />
    <circle cx="12.5" cy="13.2" r="1.2" fill="var(--papel)" />
  </Icon>
);

export const BusIcon = () => (
  <Icon>
    <rect x="3.5" y="2.5" width="11" height="11.5" rx="1.5" />
    <path d="M3.5 9h11M7 4.8h4" />
    <circle cx="6.2" cy="11.4" r="0.7" fill="currentColor" />
    <circle cx="11.8" cy="11.4" r="0.7" fill="currentColor" />
    <path d="M5.5 14v1.5M12.5 14v1.5" />
  </Icon>
);

export const RouteIcon = () => (
  <Icon>
    <circle cx="4" cy="13.5" r="1.6" />
    <circle cx="14" cy="4.5" r="1.6" />
    <path d="M5.6 13.5h4.4a2.5 2.5 0 0 0 0-5H8a2.5 2.5 0 0 1 0-5h4.4" strokeDasharray="2 2" />
  </Icon>
);

export const StopIcon = () => (
  <Icon>
    <path d="M6 16V2.5" />
    <rect x="6" y="2.5" width="8" height="5.5" rx="0.5" />
    <path d="M8.2 5.2h3.6" />
    <path d="M4 16h4" />
  </Icon>
);

export const BuildingIcon = () => (
  <Icon>
    <path d="M3 15.5V3.5h7.5v12M10.5 7.5H15v8" />
    <path d="M2 15.5h14" />
    <path d="M5.3 6h.1M8.2 6h.1M5.3 9h.1M8.2 9h.1M5.3 12h.1M8.2 12h.1M12.7 10.5h.1M12.7 13h.1" strokeWidth="1.8" />
  </Icon>
);

export const CountIcon = () => (
  <Icon>
    <rect x="3.5" y="3" width="11" height="13" rx="1" />
    <path d="M7 3V2h4v1" />
    <path d="M6.2 7.5v5M8.2 7.5v5M10.2 7.5v5M5.4 11.6l6-3.2" />
  </Icon>
);

export const FilterIcon = () => (
  <Icon>
    <path d="M2.5 3.5h13l-5 6v5l-3 1.5v-6.5z" />
  </Icon>
);
