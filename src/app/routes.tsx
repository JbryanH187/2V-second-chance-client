import { redirect, type RouteObject } from "react-router";
import { Layout } from "./Layout";
import { RequireAuth } from "./RequireAuth";
import { RouteError } from "./RouteError";

/** Query keys of the old catalogue at `/`: a link that carries any of them now belongs to `/buscar`. */
const SEARCH_KEYS = [
  "q", "category", "condition", "brand", "city", "minPrice", "maxPrice", "size", "fit", "sleeve", "occasion",
  "colorFamily", "techFeatures", "sort",
];

/** Old links (`/?q=…`, `/?category=…`) keep working: same query string, new home. */
export function redirectOldCatalogue({ request }: { request: Request }): null {
  const url = new URL(request.url);
  if (SEARCH_KEYS.some((k) => url.searchParams.has(k))) throw redirect(`/buscar${url.search}`);
  return null;
}

/**
 * Every page is a lazy route module (`export function Component`): Vite emits one chunk per route,
 * so the home does not pay for the item form or the chat.
 */
export const routes: RouteObject[] = [
  {
    path: "/",
    Component: Layout,
    ErrorBoundary: RouteError,
    HydrateFallback: () => null, // the page background is already painted by index.html
    children: [
      { index: true, loader: redirectOldCatalogue, lazy: () => import("../routes/Home") },
      { path: "buscar", lazy: () => import("../routes/Search") },
      { path: "articulo/:id", lazy: () => import("../routes/ItemDetail") },
      { path: "instalar", lazy: () => import("../routes/Install") },
      { path: "entrar", lazy: () => import("../routes/Login") },
      {
        Component: RequireAuth,
        children: [
          { path: "vender", lazy: () => import("../routes/Sell") },
          { path: "mis-anuncios", lazy: () => import("../routes/MyItems") },
          { path: "mis-anuncios/:id/editar", lazy: () => import("../routes/ItemFormPage") },
          { path: "mis-apartados", loader: () => redirect("/mis-anuncios?ver=aparte") },
          { path: "chat/:conversationId", lazy: () => import("../routes/Chat") },
          { path: "cuenta", loader: () => redirect("/mis-anuncios") },
        ],
      },
      { path: "*", lazy: () => import("../routes/NotFound") },
    ],
  },
];
