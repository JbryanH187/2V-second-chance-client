import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { manifest, runtimeCaching } from "./pwa.config.ts";

// The API (and its /media static files) lives on :3000 in dev; nginx does the same job in Docker.
const target = process.env.VITE_API_PROXY ?? "http://localhost:3000";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

export default defineConfig(({ mode }) => ({
  // The app version is the persisted read cache buster: bump web/package.json "version" when the shape of cached
  // data changes and every device starts with a clean cache. Deterministic on purpose (no build timestamp), so the
  // same source always produces the same hashed filenames.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    ...(mode === "test"
      ? []
      : [
          // generateSW: everything the worker has to do (precache the shell and fonts, three runtime routes,
          // navigation fallback) is declarative, so there is no custom worker code to write or test.
          VitePWA({
            strategies: "generateSW",
            // "prompt": the new worker waits until the user taps "Actualizar" (UpdateToast), so an open form is
            // never reloaded under their hands.
            registerType: "prompt",
            injectRegister: false, // registered by useRegisterSW in UpdateToast
            manifest,
            manifestFilename: "manifest.webmanifest",
            includeAssets: ["favicon.svg", "icons/apple-touch-icon.png"],
            workbox: {
              globPatterns: ["**/*.{js,css,html,woff2,svg,png,webmanifest}"],
              navigateFallback: "/index.html",
              // /acceso belongs to an access gate in front of the app, when there is one: never answered from the cache.
              navigateFallbackDenylist: [/^\/api\//, /^\/media\//, /^\/acceso/],
              cleanupOutdatedCaches: true,
              clientsClaim: true,
              runtimeCaching,
            },
          }),
        ]),
  ],
  resolve: {
    alias: mode === "test" ? { "virtual:pwa-register/react": fileURLToPath(new URL("./test/stubs/pwa-register-react.ts", import.meta.url)) } : [],
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target, changeOrigin: true },
      "/media": { target, changeOrigin: true },
    },
  },
  build: {
    target: "es2022",
    sourcemap: false,
  },
  test: {
    environment: "jsdom",
    environmentOptions: { jsdom: { url: "http://localhost:5173/" } },
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/setup.ts"],
    css: false,
    testTimeout: 15_000,
  },
}));
