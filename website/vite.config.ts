import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Standalone marketing site for AtomicMC. Kept separate from the launcher's
// own Vite config so the two apps can be built and deployed independently.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 4300, strictPort: false },
  preview: { port: 4300, strictPort: false },
});
