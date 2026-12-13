import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  resolve: {
    alias: {
      "@data-source": path.resolve(__dirname, "src/core/data-source-fetch.js")
    }
  },
  build: {
    target: "es2020",
    outDir: "dist",
    assetsInlineLimit: 4096,
    cssCodeSplit: true,
    copyPublicDir: true,
    emptyOutDir: true
  }
});
