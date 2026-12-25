import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2020",
    cssTarget: "safari14",
    sourcemap: false,
    assetsInlineLimit: 2048,
    chunkSizeWarningLimit: 1500,
  },
});
