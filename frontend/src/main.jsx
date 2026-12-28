import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { NOT_FOUND, normalizeLocation } from "./site/routes.js";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/layout.css";
import "./styles/home-sections.css";
import "./styles/integration.css";
import "./styles/site.css";

const initial = normalizeLocation(new URL(location.href));
initial.autoPlay = location.pathname === "/" && !location.hash && !initial.modal;
// Keep an unknown address as it was typed.
if (initial.hash !== NOT_FOUND && (initial.modal || location.pathname !== "/" || location.search)) {
  history.replaceState(null, "", "/" + (initial.hash ? "#" + initial.hash : ""));
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App initial={initial} />
  </StrictMode>,
);
