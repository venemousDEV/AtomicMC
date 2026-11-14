import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { initAppearance } from "./lib/theme";

// Restore the saved theme and accent color before the first render, so the
// app never flashes the wrong look on startup.
initAppearance();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
