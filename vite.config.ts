import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { description, names } from "./src/names.ts";

/**
 * Link previews need a full address for their image. Vercel gives one by itself;
 * anywhere else, build with SITE_URL=https://example.com.
 */
const { SITE_URL, VERCEL_PROJECT_PRODUCTION_URL: vercel } = process.env;
const site = (SITE_URL ?? (vercel ? `https://${vercel}` : "")).replace(/\/$/, "");

export default defineConfig({
  plugins: [
    react(),
    {
      name: "page-names",
      transformIndexHtml: (html) => html.replaceAll("%TITLE%", names.title).replaceAll("%DESCRIPTION%", description).replaceAll("%SITE%", site),
    },
  ],
  build: { chunkSizeWarningLimit: 1500 },
});
