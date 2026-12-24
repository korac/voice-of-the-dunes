import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { names } from "./src/names.ts";

export default defineConfig({
  plugins: [
    react(),
    { name: "page-names", transformIndexHtml: (html) => html.replaceAll("%TITLE%", names.title) },
  ],
  build: { chunkSizeWarningLimit: 1500 },
});
