import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { feelLikeAnApp } from "../src/lib/app-feel";

const pinch = () => {
  const e = new Event("gesturestart", { cancelable: true });
  document.dispatchEvent(e);
  return e.defaultPrevented;
};
const viewport = () => document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!.content;

beforeEach(() => {
  document.head.innerHTML = '<meta name="viewport" content="width=device-width, initial-scale=1">';
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("app");
});

it("in a browser tab zooming stays", () => {
  feelLikeAnApp();
  expect(viewport()).toBe("width=device-width, initial-scale=1");
  expect(document.documentElement).not.toHaveClass("app");
  expect(pinch()).toBe(false);
});

it("installed, neither a pinch nor a double tap zooms", () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone") }));
  feelLikeAnApp();
  expect(viewport()).toContain("user-scalable=no");
  expect(document.documentElement).toHaveClass("app");
  expect(pinch()).toBe(true);
});
