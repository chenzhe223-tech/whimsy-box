import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { publicFeed } from "./src/ops/public";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [
    react(),
    {
      name: "radar-public-picks",
      apply: "build",
      writeBundle({ dir }) {
        const base = dir + "/api/v1/";
        if (!existsSync(base + "radar.json")) return;
        const snapshot = JSON.parse(readFileSync(base + "radar.json", "utf8"));
        for (const [name, items] of Object.entries(
          publicFeed(snapshot.items.items),
        )) {
          writeFileSync(
            base + name + ".json",
            JSON.stringify({
              schema: "davylab.radar." + name + ".v1",
              generated_at: snapshot.generated_at,
              scope: "public-heuristic",
              items,
            }),
          );
        }
      },
    },
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) {
            return "vendor-react";
          }
          if (id.includes("node_modules/lucide-react")) {
            return "vendor-icons";
          }
          if (
            id.includes("roadbookMapRenderer") ||
            id.includes("VideoExportModal") ||
            id.includes("davylab-media-exporter")
          ) {
            return "publish-media";
          }
          if (
            id.includes("StoryboardInspectorPanel") ||
            id.includes("deepseekReviewer") ||
            id.includes("storyboardInspector") ||
            id.includes("aiBriefGenerator")
          ) {
            return "studio-ai";
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});
