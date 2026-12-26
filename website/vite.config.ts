import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Standalone marketing site for AtomicMC. Kept separate from the launcher's
// own Vite config so the two apps can be built and deployed independently.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 4300, strictPort: false },
  preview: { port: 4300, strictPort: false },
  build: {
    rolldownOptions: {
      output: {
        // Keep the big shared libraries in their own files so the startup
        // chunk stays small and the libraries can be cached across deploys.
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "motion-vendor",
              test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/,
            },
            {
              name: "gsap-vendor",
              test: /node_modules[\\/](gsap|@gsap)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
