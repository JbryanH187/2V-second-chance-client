import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { watchInstall } from "../src/lib/install";
import { isStandalone } from "../src/lib/standalone";
import { renderApp } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

const current = () => document.querySelector(".stage")!.getAttribute("data-step");
/** jsdom has no AnimationEvent, so React listens to the prefixed name there. */
const finish = () =>
  act(() => void fireEvent(document.querySelector(".segs .run")!, new Event("webkitAnimationEnd", { bubbles: true })));

function matching(query: string) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: q.includes(query), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  }));
}

it("plays the five steps with the phone's own labels (jsdom speaks English), stops at the end and can be seen again", async () => {
  renderApp("/instalar");
  await screen.findByRole("heading", { level: 1, name: "Instala 2V fácil y rápido" });
  expect(screen.getAllByRole("listitem").map((li) => li.querySelector("h2")!.textContent)).toEqual([
    "Toca Compartir", "Toca View More", "Elige Add to Home Screen", "Toca Add", "Listo, ya tienes 2V",
  ]);
  for (const at of ["0", "1", "2", "3"]) {
    expect(current()).toBe(at);
    finish();
  }
  expect(current()).toBe("4");
  finish();
  await userEvent.click(screen.getByRole("button", { name: "Ver otra vez" }));
  expect(current()).toBe("0");
  expect((await axe.run(document.body, { rules: { "color-contrast": { enabled: false } } })).violations).toEqual([]);
});

it("can be paused, and choosing a step plays it from there", async () => {
  renderApp("/instalar");
  await userEvent.click(await screen.findByRole("button", { name: "Pausar" }));
  expect(document.querySelector(".segs .run")).toBeNull();
  expect(screen.getByRole("button", { name: "Seguir" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /^Paso 3/ }));
  expect(current()).toBe("2");
  finish();
  expect(current()).toBe("3");
});

it("with reduced motion nothing runs alone: one button walks the steps", async () => {
  matching("prefers-reduced-motion");
  renderApp("/instalar");
  await userEvent.click(await screen.findByRole("button", { name: "Siguiente" }));
  expect(current()).toBe("1");
  expect(document.querySelector(".segs .run")).toBeNull();
});

describe("is it open from the home screen?", () => {
  const phone = (innerHeight: number) => {
    matching("standalone");
    vi.stubGlobal("navigator", { standalone: true });
    vi.stubGlobal("screen", { width: 390, height: 844 });
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("innerHeight", innerHeight);
  };
  it("yes when the page has the whole screen", () => {
    phone(797);
    expect(isStandalone()).toBe(true);
  });
  it("no inside another app's browser, even though iOS reports standalone there", () => {
    phone(668);
    expect(isStandalone()).toBe(false);
  });
  it("elsewhere the display mode is enough", () => {
    expect(isStandalone()).toBe(false);
    matching("standalone");
    expect(isStandalone()).toBe(true);
  });
});

describe("Android", () => {
  const CHROME = "Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
  const on = (userAgent: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  const offer = (outcome: "accepted" | "dismissed") => {
    const prompt = vi.fn(() => Promise.resolve());
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome }) });
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    return prompt;
  };
  beforeAll(() => watchInstall());
  afterEach(() => vi.restoreAllMocks());

  it("shows one button that opens the system dialog, and nothing about iPhone", async () => {
    on(CHROME);
    renderApp("/instalar");
    expect(await screen.findByRole("button", { name: "Un momento…" })).toBeDisabled();
    const prompt = offer("dismissed");
    expect(screen.queryByText(/Compartir|Safari/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Instalar 2V" }));
    expect(prompt).toHaveBeenCalledOnce();
    // A "no" uses the offer up; Chrome may make another one.
    expect(await screen.findByRole("button", { name: "Un momento…" })).toBeDisabled();
    offer("accepted");
    await userEvent.click(screen.getByRole("button", { name: "Instalar 2V" }));
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Instalando 2V…");
    act(() => void window.dispatchEvent(new Event("appinstalled")));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Listo, ya tienes 2V");
  });

  it("the home installs with one tap when it can", async () => {
    on(CHROME);
    const prompt = offer("dismissed");
    renderApp("/");
    await userEvent.click(await screen.findByRole("button", { name: "Instalar 2V" }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(await screen.findByRole("link", { name: "Instala la app" })).toHaveAttribute("href", "/instalar");
  });

  it("another browser offers to open the page in Chrome", async () => {
    on("Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0");
    renderApp("/instalar");
    expect(await screen.findByRole("link", { name: "Abrir en Chrome" })).toHaveAttribute(
      "href", "intent://localhost:5173/instalar#Intent;scheme=http;package=com.android.chrome;end",
    );
  });

  it("the iPhone tutorial says nothing about Android", async () => {
    renderApp("/instalar");
    await screen.findByRole("button", { name: "Pausar" });
    expect(document.body).not.toHaveTextContent("Android");
    expect(screen.queryByRole("button", { name: /Instalar/ })).toBeNull();
  });
});
