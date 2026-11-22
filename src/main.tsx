import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/lato/latin-400.css";
import "@fontsource/lato/latin-700.css";
import App from "./App";
import "./index.css";
import { initTheme } from "./lib/theme";

// Restore the saved theme before the first render, so the app never flashes
// the wrong look on startup.
initTheme();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
