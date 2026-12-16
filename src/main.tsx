import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/figtree/latin-400.css";
import "@fontsource/figtree/latin-500.css";
import "@fontsource/figtree/latin-600.css";
import App from "./App";
import "./index.css";
import {
  initReducedMotion,
  isReducedMotion,
  subscribeReducedMotion,
} from "./lib/motion";
import { initTheme } from "./lib/theme";

/** Mirrors the effective motion preference onto `data-motion` for CSS. */
function syncMotionAttribute() {
  document.documentElement.dataset.motion = isReducedMotion()
    ? "reduced"
    : "full";
}

// Restore the saved appearance and motion preference before the first render,
// so the app never flashes the wrong look or movement on startup.
initTheme();
initReducedMotion();
syncMotionAttribute();
subscribeReducedMotion(syncMotionAttribute);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
