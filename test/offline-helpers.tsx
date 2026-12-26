import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { routes } from "../src/app/routes";
import { createQueryClient } from "../src/app/query-client";
import { AppProviders } from "../src/offline/AppProviders";
import { createPersistence } from "../src/offline/persistence";
import { viewport } from "./setup";

export { setOnline, resetOnline } from "./online";

/** The app as main.tsx mounts it: persisted query client + offline queue, on top of fake-indexeddb. */
export function renderPersistedApp(path = "/") {
  viewport.width = 360;
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false, refetchOnWindowFocus: false } });
  const persistence = createPersistence({ throttleTime: 0 });
  const utils = render(
    <AppProviders client={queryClient} persistence={persistence}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { router, queryClient, persistence, ...utils };
}

/** What the next page load would restore for the offline queue. */
export async function readPersistedQueue(persistence: ReturnType<typeof createPersistence>) {
  const raw = await persistence.queue.persister.restoreClient();
  return raw?.clientState.mutations ?? [];
}
