import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Build web app Nazarick: frontend yang sama, Tauri diganti shim HTTP/SSE.
// Build Android (vite.config.ts) tidak tersentuh.
export default defineConfig({
  clearScreen: false,
  resolve: {
    alias: [
      { find: "@tauri-apps/api/core", replacement: fileURLToPath(new URL("./web/tauri-core-shim.ts", import.meta.url)) },
      { find: "@tauri-apps/api/event", replacement: fileURLToPath(new URL("./web/tauri-event-shim.ts", import.meta.url)) },
    ],
  },
  define: { __NAZARICK_WEB__: "true" },
  build: { outDir: "dist-web" },
});
