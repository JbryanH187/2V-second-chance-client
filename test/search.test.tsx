import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, delay } from "msw";
import { server } from "./server";
import { brandsHandler, card, page, renderApp, searchOf } from "./helpers";

/** Records the query string of every GET /api/items. */
function recordSearches(respond: (params: URLSearchParams) => ReturnType<typeof page> = () => page([card(1)])) {
  const seen: URLSearchParams[] = [];
  server.use(
    brandsHandler,
    http.get("/api/items", ({ request }) => {
      const params = new URL(request.url).searchParams;
      seen.push(params);
      return HttpResponse.json(respond(params));
    }),
  );
  return seen;
}

const openFilters = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: /^Filtrar/ }));
  return screen.findByRole("dialog", { name: "Filtrar" });
};

describe("search: category list", () => {
  it("shows the categories (and asks the API nothing) until there is something to search", async () => {
    const seen = recordSearches();
    renderApp("/buscar");
    const list = await screen.findByRole("link", { name: "Ropa" });
    expect(list).toHaveAttribute("href", "/buscar?category=clothing");
    expect(screen.getByRole("link", { name: "Consolas" })).toBeInTheDocument();
    expect(seen).toHaveLength(0);
  });
});

describe("search: URL <-> filters", () => {
  it("hydrates filters from the URL and sends them to the API", async () => {
    const seen = recordSearches();
    const user = userEvent.setup();
    renderApp("/buscar?q=camisa&category=clothing&sleeve=long&occasion=sea&colorFamily=sea&condition=good&minPrice=100&sort=price_asc");

    await screen.findByText("Artículo 1");
    expect(Object.fromEntries(seen.at(-1)!)).toMatchObject({
      q: "camisa", category: "clothing", sleeve: "long", occasion: "sea", colorFamily: "sea",
      condition: "good", minPrice: "100", sort: "price_asc", limit: "24",
    });

    expect(screen.getByRole("searchbox", { name: "Buscar en Ropa" })).toHaveValue("camisa");
    const sheet = await openFilters(user);
    expect(within(sheet).getByLabelText("Ordenar por")).toHaveValue("price_asc");
    expect(within(sheet).getByRole("checkbox", { name: "Manga larga" })).toBeChecked();
    expect(within(sheet).getByRole("checkbox", { name: "Manga corta" })).not.toBeChecked();
    expect(within(sheet).getByRole("checkbox", { name: "Mar y pesca" })).toBeChecked();
    expect(within(sheet).getByRole("checkbox", { name: "Bueno" })).toBeChecked();
    expect(within(sheet).getByLabelText("Mínimo")).toHaveValue(100);
  });

  it("sorts by relevance when there is text and no explicit sort", async () => {
    const seen = recordSearches();
    renderApp("/buscar?q=iphone");
    await screen.findByText("Artículo 1");
    expect(seen.at(-1)!.get("sort")).toBe("relevance");
  });

  it("writes every filter change to the URL, with every filter that exists today", async () => {
    recordSearches();
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?category=clothing");
    await screen.findByText("Artículo 1");

    const sheet = await openFilters(user);
    await user.click(within(sheet).getByRole("checkbox", { name: "Manga larga" }));
    await user.click(within(sheet).getByRole("checkbox", { name: "Como nuevo" }));
    await user.selectOptions(within(sheet).getByLabelText("Ordenar por"), "price_desc");
    await user.selectOptions(within(sheet).getByRole("combobox", { name: "Ciudad" }), "Mazatlán");
    await user.type(within(sheet).getByLabelText("Mínimo"), "500");
    await user.tab();

    await waitFor(() => {
      const s = searchOf(router);
      expect(s.get("sleeve")).toBe("long");
      expect(s.get("condition")).toBe("like_new");
      expect(s.get("sort")).toBe("price_desc");
      expect(s.get("city")).toBe("Mazatlán");
      expect(s.get("minPrice")).toBe("500");
    });
    for (const name of ["Talla", "Corte", "Manga", "Ocasión", "Familia de color", "Tecnología", "Estado", "Precio (MXN)"]) {
      expect(within(sheet).getByRole("group", { name })).toBeInTheDocument();
    }
  });

  it("shows the clothing filters only for Ropa, and drops them from the URL when it is cleared", async () => {
    recordSearches();
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?category=phones&size=M&sleeve=long");
    await screen.findByText("Artículo 1");

    let sheet = await openFilters(user);
    expect(within(sheet).queryByRole("group", { name: "Talla" })).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("group", { name: "Tecnología" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("link", { name: "2V Second Chance, inicio" }));
    await user.click(screen.getByRole("link", { name: "Buscar" }));
    await user.click(await screen.findByRole("link", { name: "Ropa" }));
    await screen.findByText("Artículo 1");
    sheet = await openFilters(user);
    expect(await within(sheet).findByRole("group", { name: "Talla" })).toBeInTheDocument();
    await user.click(within(sheet).getByRole("checkbox", { name: /UPF 50\+/ }));
    await waitFor(() => expect(searchOf(router).get("techFeatures")).toBe("upf50"));
  });

  it("shows the garment color swatches with the real hex", async () => {
    recordSearches();
    const user = userEvent.setup();
    renderApp("/buscar?category=clothing");
    await screen.findByText("Artículo 1");
    const sheet = await openFilters(user);
    const family = within(sheet).getByRole("checkbox", { name: /Mar de Cortés/ }).closest("label")!;
    expect([...family.querySelectorAll<HTMLElement>(".swatch")].map((s) => s.style.backgroundColor)).toEqual([
      "rgb(28, 62, 100)", "rgb(2, 94, 145)", "rgb(177, 212, 230)", "rgb(20, 59, 56)",
    ]);
  });

  it("counts the active filters on the button and clears them", async () => {
    recordSearches();
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?q=a&condition=good");
    await screen.findByText("Artículo 1");
    expect(screen.getByRole("button", { name: "Filtrar (1)" })).toBeInTheDocument();
    const sheet = await openFilters(user);
    await user.click(within(sheet).getByRole("button", { name: "Limpiar filtros" }));
    await waitFor(() => expect(searchOf(router).has("condition")).toBe(false));
    expect(searchOf(router).get("q")).toBe("a");
  });
});

describe("search: text, hints and known names", () => {
  it("debounces typing so only the last query reaches the API", async () => {
    const seen = recordSearches();
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?category=phones");
    await screen.findByText("Artículo 1");
    expect(seen).toHaveLength(1);

    await user.type(screen.getByRole("searchbox"), "iphone");
    await waitFor(() => expect(searchOf(router).get("q")).toBe("iphone"), { timeout: 2000 });
    await waitFor(() => expect(seen).toHaveLength(2));
    expect(seen.map((p) => p.get("q")).filter((q) => q !== null)).toEqual(["iphone"]);
  });

  it("aborts the in-flight request when the query changes", async () => {
    const signals: AbortSignal[] = [];
    const realFetch = window.fetch.bind(window);
    vi.spyOn(window, "fetch").mockImplementation((input, init) => {
      if (String(input).includes("/api/items?") && init?.signal) signals.push(init.signal);
      return realFetch(input, init);
    });
    server.use(
      brandsHandler,
      http.get("/api/items", async ({ request }) => {
        const q = new URL(request.url).searchParams.get("q");
        if (q === "primera") await delay(1500);
        return HttpResponse.json(page([card(q === "segunda" ? 2 : 1)]));
      }),
    );
    const user = userEvent.setup();
    renderApp("/buscar?category=phones");
    await screen.findByText("Artículo 1");

    const box = screen.getByRole("searchbox");
    await user.type(box, "primera");
    await waitFor(() => expect(signals).toHaveLength(2), { timeout: 2000 });
    expect(signals[1]!.aborted).toBe(false);

    await user.clear(box);
    await user.type(box, "segunda");
    await screen.findByText("Artículo 2", undefined, { timeout: 3000 });
    expect(signals[1]!.aborted).toBe(true);
  });

  it("says «Quizá quisiste decir …» with the other names it knows, and searching one of them updates the URL", async () => {
    recordSearches(() => page([card(1)], {
      matchMode: "fuzzy",
      didYouMean: { query: "MacBook", similarity: 0.9 },
      suggestions: ["MacBook", "MacBook Air M2", "MacBook Air M1"],
    }));
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?q=mac");
    const hint = await screen.findByText("Quizá quisiste decir MacBook");
    const box = hint.closest(".dym") as HTMLElement;
    // the corrected word is the sentence itself: only the other names are offered as buttons
    expect(within(box).queryByRole("button", { name: "MacBook" })).not.toBeInTheDocument();
    await user.click(within(box).getByRole("button", { name: "MacBook Air M2" }));
    await waitFor(() => expect(searchOf(router).get("q")).toBe("MacBook Air M2"));
    expect(screen.getByRole("searchbox")).toHaveValue("MacBook Air M2");
  });

  it("says «No tenemos “ps6”» with what is closest when nothing matches", async () => {
    recordSearches(() => page([], { total: 0, matchMode: "none", didYouMean: null, suggestions: ["Sony PlayStation 5", "Sony PlayStation 4 Pro"] }));
    renderApp("/buscar?q=ps6");
    expect(await screen.findByText("No tenemos “ps6”.")).toBeInTheDocument();
    expect(screen.getByText("Lo más parecido que hay:")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sony PlayStation 5" })).toBeInTheDocument();
  });

  it("offers to wipe the search when nothing matches and nothing is close", async () => {
    recordSearches(() => page([], { total: 0, matchMode: "none", didYouMean: null, suggestions: [] }));
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?q=zzzz&category=phones&condition=good");
    await user.click(await screen.findByRole("button", { name: "Borrar y ver todo" }));
    await waitFor(() => expect(router.state.location.search).toBe("?category=phones"));
  });

  it("shows the known names of the category and searches one on tap", async () => {
    recordSearches();
    const user = userEvent.setup();
    const { router } = renderApp("/buscar?category=consoles");
    const group = await screen.findByRole("group", { name: "Lo más conocido" });
    expect(within(group).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "PlayStation 5", "Nintendo Switch", "Xbox", "PlayStation 4", "Wii U",
    ]);
    await user.click(within(group).getByRole("button", { name: "Nintendo Switch" }));
    await waitFor(() => expect(searchOf(router).get("q")).toBe("Nintendo Switch"));
    expect(within(await screen.findByRole("group", { name: "Lo más conocido" })).getByRole("button", { name: "Nintendo Switch" })).toHaveAttribute("aria-pressed", "true");
  });

  it("shows no hints for an ordinary answer", async () => {
    recordSearches();
    renderApp("/buscar?q=iphone");
    await screen.findByText("Artículo 1");
    expect(screen.queryByText(/Quizá quisiste decir/)).not.toBeInTheDocument();
    expect(screen.queryByText(/No tenemos/)).not.toBeInTheDocument();
  });
});

describe("search: results", () => {
  const PAGE_ONE = Array.from({ length: 24 }, (_, i) => card(i + 1));
  const PAGE_TWO = [card(25), card(26)];

  it('appends the next page on "Ver más" and keeps the first one', async () => {
    const seen = recordSearches((p) =>
      p.get("cursor") === "cursor-2" ? page(PAGE_TWO, { total: 26 }) : page(PAGE_ONE, { total: 26, nextCursor: "cursor-2" }),
    );
    const user = userEvent.setup();
    renderApp("/buscar?category=phones");

    expect(await screen.findByText("26 artículos")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Artículo/ })).toHaveLength(24);

    await user.click(screen.getByRole("button", { name: "Ver más" }));
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Artículo/ })).toHaveLength(26));
    expect(screen.getByText("Artículo 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver más" })).not.toBeInTheDocument();
    expect(seen.at(-1)!.get("cursor")).toBe("cursor-2");
  });

  it("shows the name and price of each item, never the old badges", async () => {
    recordSearches(() => page([card(1, { category: "clothing", techFeatures: ["upf50"], priceCents: 85000, title: "Camisa de lino · Como nuevo" })]));
    renderApp("/buscar?q=camisa");
    const link = await screen.findByRole("link", { name: /Camisa de lino/ });
    expect(within(link).getByText("Camisa de lino")).toBeInTheDocument();
    expect(within(link).getByText("$850")).toBeInTheDocument();
    expect(within(link).queryByText("UPF 50+")).not.toBeInTheDocument();
  });

  it("shows an error state and retries", async () => {
    let calls = 0;
    server.use(
      brandsHandler,
      http.get("/api/items", () => {
        calls++;
        return calls === 1 ? HttpResponse.json({ error: "boom" }, { status: 500 }) : HttpResponse.json(page([card(1)]));
      }),
    );
    const user = userEvent.setup();
    renderApp("/buscar?q=a");
    expect(await screen.findByRole("alert")).toHaveTextContent("Algo salió mal de nuestro lado");
    await user.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Artículo 1")).toBeInTheDocument();
  });
});

describe("search: found by the end-to-end audit", () => {
  it("never sends a query longer than the API takes, typed or in the link", async () => {
    const seen: string[] = [];
    recordSearches((params) => { seen.push(params.get("q") ?? ""); return page([card(1)]); });
    renderApp(`/buscar?q=${"a".repeat(500)}`);
    await screen.findByText(/artículo/);
    expect(seen[0]).toHaveLength(100);
    expect(screen.getByRole("searchbox")).toHaveAttribute("maxlength", "100");
  });

  it("the filters close with their own button, and a count still on its way is not shown as final", async () => {
    let slow = false;
    server.use(
      brandsHandler,
      http.get("/api/items", async () => {
        if (slow) await delay("infinite");
        return HttpResponse.json(page([card(1)], { total: 66 }));
      }),
    );
    const user = userEvent.setup();
    renderApp("/buscar?category=phones");
    await screen.findByText("66 artículos");
    const sheet = await openFilters(user);
    expect(within(sheet).getByRole("button", { name: "Ver 66 artículos" })).toBeInTheDocument();
    slow = true;
    await user.click(within(sheet).getByRole("checkbox", { name: /Como nuevo/ }));
    expect(await within(sheet).findByRole("button", { name: "Ver artículos" })).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Filtrar" })).toBeNull());
  });
});
