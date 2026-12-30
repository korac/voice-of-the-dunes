import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { description, names } from "./src/names.ts";

/**
 * Link previews need a full address for their image. Vercel gives one by itself;
 * anywhere else, build with SITE_URL=https://example.com.
 */
const { SITE_URL, VERCEL_PROJECT_PRODUCTION_URL: vercel } = process.env;
const site = (SITE_URL ?? (vercel ? `https://${vercel}` : "")).replace(/\/$/, "");

/**
 * For `npm run phone`. A phone tells how it is held only on https, so the development server
 * needs a certificate. It signs its own: the phone warns about it once.
 */
function certificate() {
  const folder = "node_modules/.phone";
  const [key, cert] = [`${folder}/key.pem`, `${folder}/cert.pem`];
  if (!existsSync(cert)) {
    mkdirSync(folder, { recursive: true });
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "365", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", key, "-out", cert], { stdio: "ignore" });
  }
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

export default defineConfig({
  server: process.env.PHONE ? { host: true, port: 5200, https: certificate() } : undefined,
  plugins: [
    react(),
    {
      name: "page-names",
      transformIndexHtml: (html) => html.replaceAll("%TITLE%", names.title).replaceAll("%DESCRIPTION%", description).replaceAll("%SITE%", site),
    },
  ],
  build: { chunkSizeWarningLimit: 1500 },
});
