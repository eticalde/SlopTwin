import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import "./design-system.css";
import { DesignSystem } from "./DesignSystem";

createRoot(document.getElementById("ds-root")!).render(
  <StrictMode>
    <DesignSystem />
  </StrictMode>,
);
