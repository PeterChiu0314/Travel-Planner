import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { serveOverviewCover } from "./api/overview-cover.js";

export default defineConfig(({ mode }) => ({
  plugins: [react(), {
    name: "overview-cover-api",
    configureServer(server) {
      const { UNSPLASH_ACCESS_KEY: accessKey } = loadEnv(mode, server.config.root, "UNSPLASH_");
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?")[0] === "/api/overview-cover") return serveOverviewCover(request, response, accessKey);
        next();
      });
    },
  }],
  publicDir: "design",
  // Explicit Preview-only QA build; normal production output omits this page.
  build: process.env.BUDGET_QA === "1" ? { rollupOptions: { input: { main: resolve("index.html"), budgetQA: resolve("tests/live-budget/index.html") } } } : undefined,
}));
