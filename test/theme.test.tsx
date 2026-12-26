import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { renderApp } from "./helpers";
import { THEME_COLOR, THEME_KEY, applyTheme } from "../src/lib/theme";

const html = document.documentElement;

function meta(name: string) {
  let m = document.querySelector<HTMLMetaElement>(`meta[name=${name}]`);
  if (!m) {
    m = document.createElement("meta");
    m.name = name;
    document.head.append(m);
  }
  return m;
}

beforeEach(() => {
  meta("theme-color").content = THEME_COLOR.noche;
  meta("color-scheme").content = "dark";
  html.dataset.luz = "noche";
  localStorage.clear();
  server.use(http.get("/api/featured", () => HttpResponse.json({ items: [] })), http.get("/api/items", () => HttpResponse.json({ items: [], nextCursor: null, total: 0, matchMode: "none" })));
});
afterEach(() => {
  html.dataset.luz = "noche";
  localStorage.clear();
});

describe("theme", () => {
  it("is night by default", async () => {
    renderApp("/");
    await screen.findByRole("heading", { level: 1 });
    expect(html.dataset.luz).toBe("noche");
    expect(screen.getByRole("button", { name: "Cambiar entre noche y día" })).toHaveAttribute("aria-pressed", "false");
  });

  it("the header toggle switches to sand day, remembers it, and updates theme-color and color-scheme", async () => {
    const user = userEvent.setup();
    renderApp("/");
    await user.click(await screen.findByRole("button", { name: "Cambiar entre noche y día" }));
    expect(html.dataset.luz).toBe("dia");
    expect(localStorage.getItem(THEME_KEY)).toBe("dia");
    expect(meta("theme-color").content).toBe("#e9dccb");
    expect(meta("color-scheme").content).toBe("light");
    expect(screen.getByRole("button", { name: "Cambiar entre noche y día" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Cambiar entre noche y día" }));
    expect(html.dataset.luz).toBe("noche");
    expect(localStorage.getItem(THEME_KEY)).toBe("noche");
    expect(meta("theme-color").content).toBe("#16100c");
    expect(meta("color-scheme").content).toBe("dark");
  });

  it("starts from the theme the pre-paint script already applied", async () => {
    applyTheme("dia");
    renderApp("/");
    await screen.findByRole("heading", { level: 1 });
    expect(html.dataset.luz).toBe("dia");
    expect(screen.getByRole("button", { name: "Cambiar entre noche y día" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("theme before the first paint", () => {
  const index = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
  const script = /<script>([\s\S]*?)<\/script>/.exec(index)![1]!;

  it("has an inline script in <head> (so it runs before the body is painted), with night as the markup default", () => {
    const head = index.slice(0, index.indexOf("</head>"));
    expect(head).toContain(script);
    expect(index).toMatch(/<html lang="es-MX" data-luz="noche">/);
    expect(index).toContain('name="color-scheme" content="dark"');
  });

  it.each([
    ["dia", "#e9dccb", "light"],
    ["noche", "#16100c", "dark"],
  ])("applies a remembered %s before React exists", (choice, color, scheme) => {
    localStorage.setItem(THEME_KEY, choice);
    meta("theme-color").content = "#000";
    meta("color-scheme").content = "x";
    new Function(script)();
    expect(html.dataset.luz).toBe(choice);
    expect(meta("theme-color").content).toBe(color);
    expect(meta("color-scheme").content).toBe(scheme);
  });

  it("ignores a garbage value and keeps night", () => {
    localStorage.setItem(THEME_KEY, "<script>");
    new Function(script)();
    expect(html.dataset.luz).toBe("noche");
  });

  it("does not throw when storage is blocked", () => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = () => {
      throw new Error("blocked");
    };
    try {
      expect(() => new Function(script)()).not.toThrow();
    } finally {
      Storage.prototype.getItem = real;
    }
  });
});
