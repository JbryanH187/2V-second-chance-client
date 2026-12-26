import { describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import axe from "axe-core";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { server } from "./server";
import { brandsHandler, card, detail, page, renderApp, searchOf, signIn } from "./helpers";
import { session } from "../src/auth/session";
import { api, ApiError } from "../src/api/client";

function serveCatalog(onSearch?: (p: URLSearchParams) => void) {
  server.use(
    brandsHandler,
    http.get("/api/featured", () => HttpResponse.json({ items: [] })),
    http.get("/api/items", ({ request }) => {
      onSearch?.(new URL(request.url).searchParams);
      return HttpResponse.json(page([card(1), card(2)], { total: 850 }));
    }),
    http.get("/api/items/:id", ({ params }) => HttpResponse.json(detail(Number(String(params.id).slice(-3))))),
  );
}

describe("Back from a detail page", () => {
  it("restores the filtered URL (and its results) and the scroll position", async () => {
    const searches: string[] = [];
    serveCatalog((p) => searches.push(p.toString()));
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    Object.defineProperty(window, "scrollY", { configurable: true, value: 1234 });
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?category=clothing&sleeve=long&condition=good&sort=price_asc", { wide: true });

    await user.click(await screen.findByRole("link", { name: /Artículo 2/ }));
    await screen.findByRole("heading", { level: 1, name: "Artículo 2" });
    expect(router.state.location.pathname).toBe(`/articulo/${card(2).id}`);

    scrollTo.mockClear();
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe("/buscar");
    expect(searchOf(router).get("category")).toBe("clothing");
    expect(searchOf(router).get("sleeve")).toBe("long");
    expect(searchOf(router).get("condition")).toBe("good");
    expect(searchOf(router).get("sort")).toBe("price_asc");
    expect(await screen.findByRole("link", { name: /Artículo 2/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Filtrar/ }));
    expect(await screen.findByRole("checkbox", { name: "Manga larga" })).toBeChecked();
    await waitFor(() => expect(scrollTo).toHaveBeenCalledWith(0, 1234));
    // The search was served from the query cache: same key, still fresh, so no extra request.
    expect(new Set(searches).size).toBe(1);
    Reflect.deleteProperty(window, "scrollY");
  });

  it("goes to the catalog when the detail page was opened directly", async () => {
    serveCatalog();
    const user = userEvent.setup();
    const { router } = renderApp(`/articulo/${card(1).id}`);
    await user.click(await screen.findByRole("button", { name: "Volver" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});

describe("session", () => {
  it("keeps the token in memory and sessionStorage, never localStorage", () => {
    signIn("comprador");
    expect(session.getToken()).toBe("token-comprador");
    expect(JSON.parse(sessionStorage.getItem("relevo.session")!).token).toBe("token-comprador");
    expect(localStorage.getItem("relevo.session")).toBeNull();
    session.reload(); // like a page reload: rehydrates from sessionStorage
    expect(session.getToken()).toBe("token-comprador");
  });

  it("drops an expired token on load", () => {
    const exp = Math.floor(Date.now() / 1000) - 60;
    const payload = btoa(JSON.stringify({ exp })).replace(/=+$/, "");
    sessionStorage.setItem(
      "relevo.session",
      JSON.stringify({ token: `h.${payload}.s`, user: { id: "1", username: "a", displayName: "A", role: "user" } }),
    );
    session.reload();
    expect(session.get()).toBeNull();
    expect(sessionStorage.getItem("relevo.session")).toBeNull();
  });

  it("logs out and notifies when any call returns 401", async () => {
    signIn("comprador");
    server.use(http.get("/api/auth/me", () => HttpResponse.json({ error: "unauthorized" }, { status: 401 })));
    const expired = vi.fn();
    const off = session.onExpired(expired);
    await expect(api("/api/auth/me")).rejects.toMatchObject({ status: 401, code: "unauthorized" });
    expect(expired).toHaveBeenCalledOnce();
    expect(session.get()).toBeNull();
    off();
  });

  it("does not treat a wrong password as an expired session", async () => {
    const expired = vi.fn();
    const off = session.onExpired(expired);
    server.use(http.post("/api/auth/login", () => HttpResponse.json({ error: "invalid_credentials" }, { status: 401 })));
    await expect(api("/api/auth/login", { method: "POST", body: {}, auth: false })).rejects.toBeInstanceOf(ApiError);
    expect(expired).not.toHaveBeenCalled();
    off();
  });

  it("turns a network failure into a typed error", async () => {
    server.use(http.get("/api/ping", () => HttpResponse.error()));
    await expect(api("/api/ping")).rejects.toMatchObject({ status: 0, code: "network" });
  });
});

describe("layout", () => {
  it("has the 2V mark, a skip link, four tabs that are real links, lang es-MX (index.html) and a single h1", async () => {
    serveCatalog();
    renderApp("/buscar?q=a", { wide: true });
    await screen.findByText("Artículo 1");
    expect(screen.getByRole("link", { name: "2V Second Chance, inicio" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Ir al contenido" })).toHaveAttribute("href", "#contenido");
    const tabs = screen.getByRole("navigation", { name: "Atajos" });
    expect(within(tabs).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Inicio", "/"], ["Buscar", "/buscar"], ["Vender", "/vender"], ["Lo mío", "/mis-anuncios"],
    ]);
    expect(within(tabs).getByRole("link", { name: "Buscar" })).toHaveAttribute("aria-current", "page");
    expect(readFileSync(resolve(process.cwd(), "index.html"), "utf8")).toMatch(/<html lang="es-MX"/);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/Relevo/);
  });

  it('shows "Second Chance" only on the home, and a back button only on inner screens', async () => {
    serveCatalog();
    const { router } = renderApp("/", { wide: true });
    await screen.findByRole("heading", { level: 1, name: "Lo bueno merece otra vida." });
    expect(document.querySelector(".bar")).toHaveClass("home");
    expect(screen.queryByRole("button", { name: "Volver" })).not.toBeInTheDocument();

    await act(async () => {
      await router.navigate(`/articulo/${card(1).id}`);
    });
    await screen.findByRole("heading", { level: 1, name: "Artículo 1" });
    expect(document.querySelector(".bar")).not.toHaveClass("home");
    expect(screen.getByRole("button", { name: "Volver" })).toBeInTheDocument();
  });

  it("slides the stroke to the tab you are on", async () => {
    serveCatalog();
    const { router } = renderApp("/", { wide: true });
    await screen.findByRole("heading", { level: 1 });
    const stroke = () => document.querySelector<HTMLElement>(".ind")!.style.transform;
    expect(stroke()).toBe("translateX(0%)");
    await act(async () => {
      await router.navigate("/buscar");
    });
    await waitFor(() => expect(stroke()).toBe("translateX(100%)"));
  });
});

describe("old catalogue links", () => {
  it.each([
    ["/?q=iphone", "?q=iphone"],
    ["/?category=clothing&sleeve=long", "?category=clothing&sleeve=long"],
  ])("%s lands on /buscar with the same query", async (from, search) => {
    serveCatalog();
    const { router } = renderApp(from, { wide: true });
    await waitFor(() => expect(router.state.location.pathname).toBe("/buscar"));
    expect(router.state.location.search).toBe(search);
    await screen.findByText("Artículo 1");
  });

  it("keeps / as the home when there is no search in it", async () => {
    serveCatalog();
    const { router } = renderApp("/");
    await screen.findByRole("heading", { level: 1, name: "Lo bueno merece otra vida." });
    expect(router.state.location.pathname).toBe("/");
  });

  it("keeps the old private URLs working", async () => {
    signIn("comprador");
    server.use(
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
      http.get("/api/me/reservations", () => HttpResponse.json({ items: [] })),
    );
    const { router } = renderApp("/mis-apartados");
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe("/mis-anuncios?ver=aparte"));
    expect(await screen.findByRole("heading", { level: 1, name: "Lo mío" })).toBeInTheDocument();
  });
});

describe("a11y smoke (axe-core, contrast rule off: jsdom has no layout/CSS)", () => {
  async function violations() {
    const result = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  }

  it("home", async () => {
    serveCatalog();
    renderApp("/", { wide: true });
    await screen.findByRole("heading", { level: 1, name: "Lo bueno merece otra vida." });
    expect(await violations()).toEqual([]);
  });

  it("search", async () => {
    serveCatalog();
    renderApp("/buscar?category=clothing", { wide: true });
    await screen.findByText("Artículo 1");
    expect(await violations()).toEqual([]);
  });

  it("detail", async () => {
    serveCatalog();
    renderApp(`/articulo/${card(1).id}`);
    await screen.findByRole("heading", { level: 1, name: "Artículo 1" });
    expect(await violations()).toEqual([]);
  });

  it("login", async () => {
    renderApp("/entrar");
    await screen.findByLabelText("Usuario");
    expect(await violations()).toEqual([]);
  });

  it("sell (photo step)", async () => {
    signIn("vendedor");
    renderApp("/vender");
    await screen.findByRole("heading", { level: 1, name: "Empieza con una foto" });
    expect(await violations()).toEqual([]);
  });

  it("filters sheet", async () => {
    serveCatalog();
    const user = userEvent.setup();
    renderApp("/buscar?category=clothing", { wide: true });
    await user.click(await screen.findByRole("button", { name: /Filtrar/ }));
    await screen.findByRole("dialog", { name: "Filtrar" });
    expect(await violations()).toEqual([]);
  });
});
