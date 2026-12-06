import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    // Two pages: the public site and the student portal.
    rollupOptions: {
      input: {
        home: resolve(import.meta.dirname, "index.html"),
        portal: resolve(import.meta.dirname, "portal.html")
      }
    }
  },
  server: {
    // `npm run dev`: send /api to the running stack (docker compose up), like nginx does.
    proxy: { "/api": "http://localhost:8080" }
  }
});
