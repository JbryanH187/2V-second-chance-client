import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";
import { server } from "./server";
import { session } from "../src/auth/session";
import { resetOfflineStorage } from "../src/offline/storage";
import { resetOnline } from "./online";

// Routes are lazy modules: on a cold or busy machine, transforming one can exceed the 1 s default wait.
configure({ asyncUtilTimeout: 5_000 });

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(async () => {
  cleanup();
  server.resetHandlers();
  resetOnline();
  await resetOfflineStorage();
  sessionStorage.clear();
  session.clear();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

// jsdom lacks these. The shims mimic the native behavior the app relies on.
window.scrollTo = () => {};
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
  this.dispatchEvent(new Event("close"));
};

/** Viewport width used by matchMedia("(min-width: Npx)") in tests. Phones by default. */
export const viewport = { width: 360 };
window.matchMedia = (query: string) => {
  const min = /min-width:\s*(\d+)px/.exec(query);
  const matches = min ? viewport.width >= Number(min[1]) : false;
  return {
    matches,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  } as MediaQueryList;
};
