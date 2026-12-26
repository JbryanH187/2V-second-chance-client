import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { createQueryClient } from "./app/query-client";
import { routes } from "./app/routes";
import { feelLikeAnApp } from "./lib/app-feel";
import { watchInstall } from "./lib/install";
import { AppProviders } from "./offline/AppProviders";
import { createPersistence } from "./offline/persistence";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";

watchInstall();
feelLikeAnApp();
const queryClient = createQueryClient();
const persistence = createPersistence();
const router = createBrowserRouter(routes);

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");

createRoot(root).render(
  <StrictMode>
    <AppProviders client={queryClient} persistence={persistence}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
