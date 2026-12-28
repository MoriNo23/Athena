import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

/**
 * Vite builds Athena's client SPA: the library and reader plus the /login
 * gate used by the self-hosted server. The native Android app is Kotlin and
 * does not use this build.
 */
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "index.html"),
        login: path.resolve(__dirname, "login.html"),
      },
    },
  },
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      // In dev the Bun API runs on 3001; Vite only proxies /api to it.
      "/api": { target: "http://127.0.0.1:3001", changeOrigin: false },
    },
  },
});
