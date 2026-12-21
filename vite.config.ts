import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Client lives in src/client; Anek fonts are bundled from npm packages
// by Vite, public/ holds only the OFL licence text and is copied as-is. Build output is dist/client, served by Express (src/server/api.ts).
// Dev: run `npm run dev` (API on :3000) and `npm run dev:client` (Vite on
// :5173, proxying /api and /mcp to the API) in two terminals.
export default defineConfig({
  root: "src/client",
  publicDir: "../../public",
  plugins: [react()],
  build: { outDir: "../../dist/client", emptyOutDir: true },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:3000",
      "/mcp": "http://localhost:3000",
    },
  },
});
