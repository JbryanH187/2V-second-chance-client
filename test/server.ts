import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";

/** One MSW server for every test file; each test installs its own handlers with server.use(...). */
export const server = setupServer(
  // The shell counts unread messages for anyone signed in.
  http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
);
