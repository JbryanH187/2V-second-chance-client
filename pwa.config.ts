import type { ManifestOptions } from "vite-plugin-pwa";
import type { RuntimeCaching } from "workbox-build";

// Kept apart from vite.config.ts so a test can read exactly what the build will ship.

export const manifest: Partial<ManifestOptions> = {
  name: "2V · Second Chance",
  short_name: "2V",
  description: "Un lugar para comprar y vender cosas buenas que ya tuvieron una vida.",
  lang: "es-MX",
  dir: "ltr",
  start_url: "/",
  scope: "/",
  id: "/",
  display: "standalone",
  orientation: "portrait",
  theme_color: "#16100c",
  background_color: "#16100c",
  categories: ["shopping"],
  icons: [
    { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
  // Android shows them in the install dialog. Real screens of the app, with photos from the public catalogue.
  screenshots: [
    { src: "/screens/articulo.jpg", sizes: "824x1648", type: "image/jpeg", form_factor: "narrow", label: "Cada artículo cuenta lo que vivió" },
    { src: "/screens/buscar.jpg", sizes: "824x1648", type: "image/jpeg", form_factor: "narrow", label: "Busca entre cosas buenas" },
  ],
};

// ---------------------------------------------------------------------------------------------------------------
// Runtime caching. generateSW stringifies these functions into sw.js, so every matcher is self-contained (it cannot
// close over anything in this file).
//
// The primary offline read path is TanStack Query's persisted cache (src/offline/persistence.ts). The service worker
// adds the photos, and a network-first fallback for the *public* catalog reads. Nothing authenticated is cached here:
// /api/me/*, /api/auth/* and anything carrying a token or using a write method never matches a rule.
// ---------------------------------------------------------------------------------------------------------------

/** GET /api/items and GET /api/items/:id without credentials (the public catalog). */
export const catalogReadMatcher = ({ url, request, sameOrigin }: { url: URL; request: Request; sameOrigin: boolean }): boolean =>
  sameOrigin &&
  request.method === "GET" &&
  !request.headers.has("Authorization") &&
  (url.pathname === "/api/items" || /^\/api\/items\/[0-9a-f-]{36}$/i.test(url.pathname));

export const runtimeCaching: RuntimeCaching[] = [
  {
    urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) => sameOrigin && url.pathname.startsWith("/media/items/"),
    handler: "CacheFirst",
    options: {
      cacheName: "relevo-photos",
      expiration: { maxEntries: 300, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
      cacheableResponse: { statuses: [200] },
    },
  },
  {
    urlPattern: ({ url, sameOrigin }: { url: URL; sameOrigin: boolean }) => sameOrigin && url.pathname.startsWith("/media/placeholder/"),
    handler: "CacheFirst",
    options: {
      cacheName: "relevo-placeholders",
      expiration: { maxEntries: 120, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true },
      cacheableResponse: { statuses: [200] },
    },
  },
  {
    urlPattern: catalogReadMatcher,
    handler: "NetworkFirst",
    options: {
      cacheName: "relevo-catalog-fallback",
      networkTimeoutSeconds: 4,
      expiration: { maxEntries: 80, maxAgeSeconds: 24 * 60 * 60, purgeOnQuotaError: true },
      cacheableResponse: { statuses: [200] },
    },
  },
];
