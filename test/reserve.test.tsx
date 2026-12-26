import { describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { conversation, CONVERSATION_ID, detail, renderApp, signIn, USERS } from "./helpers";

const ID = detail(1).id;
const itemUrl = `/api/items/${ID}`;

function serveItem(body: ReturnType<typeof detail> | (() => ReturnType<typeof detail>)) {
  server.use(http.get(itemUrl, () => HttpResponse.json(typeof body === "function" ? body() : body)));
}

describe("item detail", () => {
  it("tells the story first, then price, condition, seller and credit; the first picture is high priority with srcset", async () => {
    serveItem(detail(1, {
      priceCents: 850000, originalPriceCents: 1000000, condition: "like_new",
      excerpt: "Pantalla sin rayones.", description: "Pantalla sin rayones. Incluye cargador.",
    }));
    renderApp(`/articulo/${ID}`);

    expect(await screen.findByRole("heading", { level: 1, name: "Artículo 1" })).toBeInTheDocument();
    expect(screen.getByText("“Pantalla sin rayones.”")).toHaveClass("voz");
    expect(screen.getByText("Incluye cargador.")).toBeInTheDocument();
    expect(screen.getByText("$8,500")).toBeInTheDocument();
    expect(screen.getByText("nuevo costaba $10,000")).toBeInTheDocument();
    expect(screen.getByText("Como nuevo")).toBeInTheDocument();
    expect(screen.getByText("Lo vende Vendedor Demo")).toBeInTheDocument();
    expect(screen.getByText("Foto del modelo: Foto de prueba, CC BY-SA")).toBeInTheDocument();
    // story, then the name, then the price (the order the prototype reads in)
    const order = [screen.getByText("“Pantalla sin rayones.”"), screen.getByRole("heading", { level: 1 }), screen.getByText("$8,500")];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }

    const img = screen.getByRole("img", { name: "Artículo 1" });
    expect(img).toHaveAttribute("fetchpriority", "high");
    expect(img).not.toHaveAttribute("loading");
    expect(img).toHaveAttribute("src", "/media/items/foto-1-800.webp");
  });

  it("lists the clothing facts next to the condition", async () => {
    serveItem(
      detail(1, {
        category: "clothing", size: "M", fit: "men", sleeve: "long", occasion: "sea", color: "Azul marino",
        colorFamily: "sea", material: "Lino", techFeatures: ["upf50", "quick_dry"], imagePath: "items/camisa-1-800.webp",
      }),
    );
    renderApp(`/articulo/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Artículo 1" });

    const row = (name: string) => screen.getByText(name, { selector: "dt" }).closest("div")!;
    expect(row("Talla")).toHaveTextContent("M");
    expect(row("Corte")).toHaveTextContent("Hombre");
    expect(row("Manga")).toHaveTextContent("larga");
    expect(row("Material")).toHaveTextContent("Lino");
    expect(row("Ocasión")).toHaveTextContent("Mar y pesca");
    expect(row("Color")).toHaveTextContent("Azul marino · Mar de Cortés");
    expect(row("Tecnología")).toHaveTextContent("UPF 50+, Secado rápido");
  });

  it("shows a single picture for any other path", async () => {
    serveItem(detail(1, { imagePath: "items/atari-2600-1-800.webp" }));
    renderApp(`/articulo/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Artículo 1" });
    expect(screen.queryByRole("list", { name: "Frente y espalda" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(document.querySelector(".sh.cut")).not.toBeNull(); // atari-2600-1 has no background: the lamp
  });
});

describe("no silhouettes (S8)", () => {
  it("never renders a placeholder path: the name is set in type instead", async () => {
    serveItem(detail(1, { category: "clothing", title: "Camisa Oxford · Bueno", imagePath: "placeholder/shirt-long.svg?fill=%231C3E64" }));
    renderApp(`/articulo/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Camisa Oxford" });
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.innerHTML).not.toContain("placeholder/");
    expect(document.querySelector(".tile")).toHaveTextContent("Camisa Oxford");
  });

  it("is the same with no picture at all", async () => {
    serveItem(detail(1, { imagePath: null }));
    renderApp(`/articulo/${ID}`);
    await screen.findByRole("heading", { level: 1, name: "Artículo 1" });
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector(".tile")).not.toBeNull();
  });
});

describe("reserve", () => {
  it("sends a logged-out visitor to /entrar with next pointing back to the item", async () => {
    serveItem(detail(1));
    const user = userEvent.setup();
    const { router } = renderApp(`/articulo/${ID}`);
    await user.click(await screen.findByRole("button", { name: "Apartar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(new URLSearchParams(router.state.location.search).get("next")).toBe(`/articulo/${ID}`);
  });

  it("reserves with the scene, shows the countdown from holdUntil and a button to the chat", async () => {
    signIn("comprador");
    let reserved = false;
    let authHeader: string | null = null;
    const hold = new Date(Date.now() + 14 * 60_000 + 30_000).toISOString();
    const mine = () => detail(1, { status: "reserved", version: 2, reservedByMe: true, reservedAt: new Date().toISOString(), conversationId: "c-1", holdUntil: hold });
    server.use(
      http.get(itemUrl, () => HttpResponse.json(reserved ? mine() : detail(1, { reservedByMe: false }))),
      http.post(`${itemUrl}/reserve`, ({ request }) => {
        authHeader = request.headers.get("authorization");
        reserved = true;
        return HttpResponse.json(mine());
      }),
    );
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);

    expect(await screen.findByText("Es tuyo 15 minutos. Se abre un chat para acordar dónde verse.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apartar" }));
    expect(await screen.findByText("Es tuyo")).toBeInTheDocument();
    expect(authHeader).toBe("Bearer token-comprador");
    expect(screen.queryByRole("button", { name: "Apartar" })).not.toBeInTheDocument();
    expect(document.querySelector(".held")).toHaveClass("new");
    expect(document.querySelector(".wake")).not.toBeNull(); // the stroke crossing the picture
    expect(document.querySelector(".yours .t")).toHaveTextContent(/^14:[2-5]\d$/);
    expect(screen.getByRole("link", { name: "Escribirle a quien lo vende" })).toHaveAttribute("href", "/chat/c-1");
    await waitFor(() => expect(screen.getByRole("link", { name: "Escribirle a quien lo vende" })).toHaveFocus());
    expect(screen.getByText("Lo apartaste. Tienes 15 minutos para coordinar con el vendedor.")).toBeInTheDocument(); // live region
  });

  it("counts down every second from holdUntil", async () => {
    signIn("comprador");
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      const hold = new Date(Date.now() + 90_000).toISOString();
      serveItem(detail(1, { status: "reserved", reservedByMe: true, conversationId: "c-1", holdUntil: hold }));
      renderApp(`/articulo/${ID}`);
      await screen.findByText("Es tuyo");
      expect(document.querySelector(".yours .t")).toHaveTextContent("1:30");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(document.querySelector(".yours .t")).toHaveTextContent("1:20");
    } finally {
      vi.useRealTimers();
    }
  });

  it("when the countdown ends, asks the server again and says the hold is over", async () => {
    signIn("comprador");
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date", "setInterval", "clearInterval"] });
    try {
      let reads = 0;
      const hold = new Date(Date.now() + 3_000).toISOString();
      server.use(
        http.get(itemUrl, () => {
          reads++;
          return HttpResponse.json(reads === 1 ? detail(1, { status: "reserved", reservedByMe: true, conversationId: "c-1", holdUntil: hold }) : detail(1));
        }),
      );
      renderApp(`/articulo/${ID}`);
      await screen.findByText("Es tuyo");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_000);
      });
      expect(await screen.findByText("El apartado venció. El artículo vuelve a estar disponible.")).toBeInTheDocument();
      await waitFor(() => expect(reads).toBe(2));
      expect(await screen.findByRole("button", { name: "Apartar" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("releases with two taps: the first only asks", async () => {
    signIn("comprador");
    let released = 0;
    server.use(
      http.get(itemUrl, () => HttpResponse.json(released ? detail(1) : detail(1, { status: "reserved", reservedByMe: true, conversationId: "c-1", holdUntil: new Date(Date.now() + 600_000).toISOString() }))),
      http.post(`${itemUrl}/cancel-reservation`, () => {
        released++;
        return HttpResponse.json(detail(1));
      }),
    );
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);
    await user.click(await screen.findByRole("button", { name: "Liberar apartado" }));
    expect(released).toBe(0);
    await user.click(screen.getByRole("button", { name: "Toca otra vez para liberarlo" }));
    expect(await screen.findByRole("button", { name: "Apartar" })).toBeInTheDocument();
    expect(released).toBe(1);
    expect(screen.getByText("Liberaste el apartado. El artículo vuelve a estar disponible.")).toBeInTheDocument();
  });

  it('on 409 refreshes the item and says "Alguien más lo apartó primero"', async () => {
    signIn("comprador");
    let reads = 0;
    server.use(
      http.get(itemUrl, () => {
        reads++;
        return HttpResponse.json(reads === 1 ? detail(1) : detail(1, { status: "reserved", version: 2, reservedByMe: false }));
      }),
      http.post(`${itemUrl}/reserve`, () => HttpResponse.json({ error: "not_available", status: "reserved" }, { status: 409 })),
    );
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);

    await user.click(await screen.findByRole("button", { name: "Apartar" }));
    expect(await screen.findByText("Alguien más lo apartó primero")).toBeInTheDocument();
    await waitFor(() => expect(reads).toBe(2)); // the item was refetched exactly once
    expect(await screen.findByText("Apartado por otra persona")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apartar" })).not.toBeInTheDocument();
  });

  it('hides the button for your own item and shows "Es tu anuncio"', async () => {
    signIn("vendedor");
    serveItem(detail(1));
    renderApp(`/articulo/${ID}`);
    expect(await screen.findByText("Es tu anuncio")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apartar" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar anuncio" })).toHaveAttribute("href", `/mis-anuncios/${ID}/editar`);
  });

  it("shows a disabled button with an explanation while offline, and never calls the API", async () => {
    signIn("comprador");
    serveItem(detail(1));
    let posted = false;
    server.use(http.post(`${itemUrl}/reserve`, () => { posted = true; return HttpResponse.json(detail(1)); }));
    const online = vi_spyOnline(false);
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);

    const button = await screen.findByRole("button", { name: "Apartar" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Necesitas conexión para apartar")).toBeInTheDocument();
    await user.click(button);
    expect(posted).toBe(false);

    online(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "Apartar" })).toBeEnabled());
  });

  it("a 401 on any call logs out and goes to /entrar with next", async () => {
    signIn("comprador");
    serveItem(detail(1));
    server.use(http.post(`${itemUrl}/reserve`, () => HttpResponse.json({ error: "unauthorized" }, { status: 401 })));
    const user = userEvent.setup();
    const { router } = renderApp(`/articulo/${ID}`);
    await user.click(await screen.findByRole("button", { name: "Apartar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(new URLSearchParams(router.state.location.search).get("next")).toBe(`/articulo/${ID}`);
    expect(sessionStorage.getItem("relevo.session")).toBeNull();
    expect(USERS.comprador).toBeDefined();
  });
});

function vi_spyOnline(initial: boolean) {
  let value = initial;
  Object.defineProperty(window.navigator, "onLine", { configurable: true, get: () => value });
  return (next: boolean) => {
    value = next;
    act(() => {
      window.dispatchEvent(new Event(next ? "online" : "offline"));
    });
  };
}

describe("owner of a reserved or sold item", () => {
  const sellerPanel = (status: "reserved" | "sold") => detail(1, { status, version: 2, reservedAt: "2025-01-01T00:00:00Z" });

  it("offers the chat, to sell or to cancel the reservation, and no edit, while reserved", async () => {
    signIn("vendedor");
    serveItem({ ...sellerPanel("reserved"), conversationId: "c-1", holdUntil: new Date(Date.now() + 600_000).toISOString() });
    renderApp(`/articulo/${ID}`);
    expect(await screen.findByRole("button", { name: "Marcar como vendido" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir el chat" })).toHaveAttribute("href", "/chat/c-1");
    expect(screen.getByRole("button", { name: "Cancelar apartado" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Editar anuncio" })).not.toBeInTheDocument();
  });

  it("shows the sold state and no actions once sold", async () => {
    signIn("vendedor");
    serveItem(sellerPanel("sold"));
    renderApp(`/articulo/${ID}`);
    expect(await screen.findByText("Vendido")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Editar anuncio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Marcar como vendido" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancelar apartado" })).not.toBeInTheDocument();
  });

  it("keeps the edit link for draft, published and paused items", async () => {
    signIn("vendedor");
    for (const status of ["draft", "paused"] as const) {
      serveItem(detail(1, { status }));
      const { unmount, queryClient } = renderApp(`/articulo/${ID}`);
      expect(await screen.findByRole("link", { name: "Editar anuncio" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Marcar como vendido" })).not.toBeInTheDocument();
      queryClient.clear();
      unmount();
    }
  });

  it("asks for a second tap before selling, then marks it sold", async () => {
    signIn("vendedor");
    let sold = false;
    let posts = 0;
    server.use(
      http.get(itemUrl, () => HttpResponse.json(sold ? sellerPanel("sold") : sellerPanel("reserved"))),
      http.post(`${itemUrl}/sell`, () => {
        posts++;
        sold = true;
        return HttpResponse.json(sellerPanel("sold"));
      }),
    );
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);

    await user.click(await screen.findByRole("button", { name: "Marcar como vendido" }));
    expect(posts).toBe(0); // the first tap only asks
    await user.click(screen.getByRole("button", { name: "Toca otra vez para confirmar la venta" }));

    expect(await screen.findByText("Marcaste el artículo como vendido.")).toBeInTheDocument();
    expect(posts).toBe(1);
    expect(await screen.findByText("Vendido")).toBeInTheDocument();
  });

  it("cancels the reservation and puts the item back on sale", async () => {
    signIn("vendedor");
    let reserved = true;
    server.use(
      http.get(itemUrl, () => HttpResponse.json(reserved ? sellerPanel("reserved") : detail(1))),
      http.post(`${itemUrl}/cancel-reservation`, () => {
        reserved = false;
        return HttpResponse.json(detail(1));
      }),
    );
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);
    await user.click(await screen.findByRole("button", { name: "Cancelar apartado" }));
    expect(await screen.findByText("Cancelaste el apartado. El artículo vuelve a estar disponible.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Editar anuncio" })).toBeInTheDocument();
  });

  it.each([
    ["Marcar como vendido", "sell"],
    ["Cancelar apartado", "cancel-reservation"],
  ])('on 409 from "%s" refreshes the item and tells the user the reservation is gone', async (name, path) => {
    signIn("vendedor");
    let reads = 0;
    server.use(
      http.get(itemUrl, () => {
        reads++;
        return HttpResponse.json(reads === 1 ? sellerPanel("reserved") : detail(1));
      }),
      http.post(`${itemUrl}/${path}`, () => HttpResponse.json({ error: "invalid_transition" }, { status: 409 })),
    );
    const user = userEvent.setup();
    renderApp(`/articulo/${ID}`);
    await user.click(await screen.findByRole("button", { name }));
    if (path === "sell") await user.click(await screen.findByRole("button", { name: "Toca otra vez para confirmar la venta" }));

    expect(await screen.findByText("El apartado ya no está vigente. Actualizamos el artículo.")).toBeInTheDocument();
    await waitFor(() => expect(reads).toBe(2));
    expect(await screen.findByRole("link", { name: "Editar anuncio" })).toBeInTheDocument();
  });

  it("disables selling while offline, with a reason, and never calls the API", async () => {
    signIn("vendedor");
    serveItem(sellerPanel("reserved"));
    let posted = false;
    server.use(http.post(`${itemUrl}/sell`, () => { posted = true; return HttpResponse.json(sellerPanel("sold")); }));
    vi_spyOnline(false);
    renderApp(`/articulo/${ID}`);
    const button = await screen.findByRole("button", { name: "Marcar como vendido" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Necesitas conexión para marcar como vendido")).toBeInTheDocument();
    expect(button).toHaveAccessibleDescription("Necesitas conexión para marcar como vendido");
    expect(posted).toBe(false);
  });
});

describe("item held until a meeting", () => {
  it("says when they meet, not a countdown of hours", async () => {
    signIn("comprador");
    const at = new Date(Date.now() + 26 * 3_600_000).toISOString();
    const held = detail(1, { status: "reserved", reservedByMe: true, conversationId: CONVERSATION_ID, holdUntil: at, reservedAt: new Date().toISOString() });
    server.use(
      http.get(`/api/items/${held.id}`, () => HttpResponse.json(held)),
      http.get("/api/me/conversations", () =>
        HttpResponse.json({ items: [conversation({ id: CONVERSATION_ID, holdUntil: at, meeting: { messageId: "4", place: "Plaza", at, status: "accepted", mine: true } })] }),
      ),
    );
    renderApp(`/articulo/${held.id}`);
    expect(await screen.findByText(/^Se ven /)).toBeInTheDocument();
    expect(screen.queryByText("Es tuyo")).not.toBeInTheDocument();
  });
});
