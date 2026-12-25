import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// A single HTML file with fonts and scripts inlined. It is an offline fallback,
// not the Cloudflare Pages artifact (which stays split, hashed and cacheable).
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  build: {
    outDir: "offline",
    emptyOutDir: true,
    target: "es2020",
    cssTarget: "safari14",
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000,
    sourcemap: false,
  },
});
