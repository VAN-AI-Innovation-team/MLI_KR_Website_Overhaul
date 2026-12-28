import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Keep the integrated build separate from an already-running older preview.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist/site" },
});
