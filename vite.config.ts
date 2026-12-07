import { fileURLToPath, URL } from "node:url";

import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  base: "/hymy/",
  plugins: [vue()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src/client", import.meta.url))
    }
  },
  build: {
    outDir: "dist/client",
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      "/hymy/api": {
        target: "http://127.0.0.1:8787",
        rewrite: (path) => path.replace(/^\/hymy/, "")
      }
    }
  }
});
