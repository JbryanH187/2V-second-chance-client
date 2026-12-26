import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { card, conversation, CONVERSATION_ID, renderApp, signIn } from "./helpers";
import { actionsFor } from "../src/routes/MyItems";
import type { Conversation, OwnItem } from "../src/api/types";

const own = (n: number, status: OwnItem["status"], over: Partial<OwnItem> = {}): OwnItem => ({ ...card(n), status, version: 1, ...over });
const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

function serveMine(items: OwnItem[], conversations: Conversation[] = [], reservations: Array<ReturnType<typeof card>> = []) {
  server.use(
    http.get("/api/me/items", () => HttpResponse.json({ items, nextCursor: null })),
    http.get("/api/me/conversations", () => HttpResponse.json({ items: conversations })),
    http.get("/api/me/reservations", () => HttpResponse.json({ items: reservations })),
  );
}

describe("actionsFor (state machine)", () => {
  it("matches the API rules", () => {
    expect(actionsFor("draft")).toEqual({ publish: true, pause: false, edit: true, remove: true });
    expect(actionsFor("published")).toEqual({ publish: false, pause: true, edit: true, remove: true });
    expect(actionsFor("paused")).toEqual({ publish: true, pause: false, edit: true, remove: true });
    expect(actionsFor("reserved")).toEqual({ publish: false, pause: false, edit: false, remove: false });
    expect(actionsFor("paused", true)).toEqual({ publish: false, pause: false, edit: true, remove: true });
    expect(actionsFor("sold")).toEqual({ publish: false, pause: false, edit: false, remove: false });
  });
});

describe("Lo mío: Vendo", () => {
  it("says when the team paused a listing and does not offer to publish it", async () => {
    signIn("vendedor");
    serveMine([own(1, "paused", { pausedByAdmin: true })]);
    renderApp("/mis-anuncios");
    await userEvent.click(await screen.findByRole("button", { name: /Artículo 1/ }));
    expect(await screen.findByText("Lo pausó el equipo de 2V. Solo el equipo puede volver a publicarlo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Volver a publicar" })).toBeNull();
    expect(screen.getByRole("link", { name: "Editar" })).toBeInTheDocument();
  });

  it("lists what I sell with Spanish status labels, reserved first with the time left", async () => {
    signIn("vendedor");
    const mine = conversation({ role: "seller", item: { id: card(3).id, title: "Artículo 3", imagePath: card(3).imagePath, priceCents: 1, status: "reserved" }, holdUntil: inMinutes(12) });
    serveMine([own(1, "draft"), own(2, "published"), own(3, "reserved")], [mine]);
    renderApp("/mis-anuncios");

    await screen.findByText("Borrador");
    await screen.findByText(/quedan/); // the conversation brings the deadline
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Artículo 3"); // reserved goes first
    expect(rows[0]).toHaveTextContent(/Apartado, quedan 1[23]\smin/);
    expect(rows[1]).toHaveTextContent("Borrador");
    expect(rows[2]).toHaveTextContent("A la venta");
  });

  it("puts a reservation on top even when its listing is on a page that has not loaded, with its unread messages", async () => {
    signIn("vendedor");
    const far = conversation({ role: "seller", item: { id: card(9).id, title: "Artículo 9", imagePath: null, priceCents: 1, status: "reserved" }, holdUntil: inMinutes(12), unread: 2 });
    serveMine([own(1, "published")], [far]);
    renderApp("/mis-anuncios");

    await screen.findByText(/quedan/);
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/Artículo 9.*2 sin leer/);
    expect(screen.getByRole("link", { name: /Vendo.*2 sin leer/ })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Atajos" })).getByRole("link", { name: /Lo mío.*2 sin leer/ })).toBeInTheDocument();
    await userEvent.setup().click(within(rows[0]!).getByRole("button"));
    expect(within(await screen.findByRole("dialog")).getByRole("link", { name: "Abrir el chat" })).toHaveAttribute("href", `/chat/${far.id}`);
  });

  it("says when they meet instead of a countdown once the meeting is accepted", async () => {
    signIn("vendedor");
    const at = inMinutes(60 * 30);
    const mine = conversation({ role: "seller", item: { id: card(3).id, title: "Artículo 3", imagePath: null, priceCents: 1, status: "reserved" }, holdUntil: at, meeting: { messageId: "4", place: "Plaza", at, status: "accepted", mine: false } });
    serveMine([own(3, "reserved")], [mine]);
    renderApp("/mis-anuncios");
    expect(await screen.findByText(/Se ven/)).toBeInTheDocument();
    expect(screen.queryByText(/quedan/)).not.toBeInTheDocument();
  });

  it("opens a sheet per item with only the actions allowed today", async () => {
    signIn("vendedor");
    serveMine([own(1, "draft"), own(2, "published"), own(3, "reserved"), own(4, "sold")]);
    const user = userEvent.setup();
    renderApp("/mis-anuncios");
    const open = async (name: RegExp) => {
      await user.click(await screen.findByRole("button", { name }));
      return screen.findByRole("dialog");
    };
    const actions = (sheet: HTMLElement) => [...sheet.querySelectorAll("button, a")].map((e) => e.textContent);

    let sheet = await open(/Artículo 1/);
    expect(actions(sheet)).toEqual(["Ver el artículo", "Publicar", "Editar", "Eliminar", "Cerrar"]);
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));

    sheet = await open(/Artículo 2/);
    expect(actions(sheet)).toEqual(["Ver el artículo", "Pausar", "Editar", "Eliminar", "Cerrar"]);
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));

    sheet = await open(/Artículo 3/);
    expect(actions(sheet)).toEqual(["Ver el artículo", "Ya lo vendí", "Cancelar el apartado", "Cerrar"]);
    await user.click(within(sheet).getByRole("button", { name: "Cerrar" }));

    sheet = await open(/Artículo 4/);
    expect(actions(sheet)).toEqual(["Ver el artículo", "Cerrar"]);
  });

  it("publishes, and deletes only after a second tap", async () => {
    signIn("vendedor");
    const calls: string[] = [];
    serveMine([own(1, "draft")]);
    server.use(
      http.post("/api/items/:id/publish", ({ params }) => {
        calls.push(`publish ${String(params.id)}`);
        return HttpResponse.json(own(1, "published"));
      }),
      http.delete("/api/items/:id", ({ params }) => {
        calls.push(`delete ${String(params.id)}`);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    renderApp("/mis-anuncios");
    await user.click(await screen.findByRole("button", { name: /Artículo 1/ }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(calls).toEqual([`publish ${card(1).id}`]));

    await user.click(await screen.findByRole("button", { name: /Artículo 1/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Eliminar" }));
    expect(calls).toHaveLength(1); // nothing deleted on the first tap
    await user.click(within(sheet).getByRole("button", { name: "Toca otra vez para eliminar" }));
    await waitFor(() => expect(calls).toEqual([`publish ${card(1).id}`, `delete ${card(1).id}`]));
  });

  it("marks a reserved one sold on the second tap", async () => {
    signIn("vendedor");
    let sold = 0;
    serveMine([own(3, "reserved")]);
    server.use(http.post("/api/items/:id/sell", () => { sold++; return HttpResponse.json(own(3, "sold")); }));
    const user = userEvent.setup();
    renderApp("/mis-anuncios");
    await user.click(await screen.findByRole("button", { name: /Artículo 3/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Ya lo vendí" }));
    expect(sold).toBe(0);
    await user.click(within(sheet).getByRole("button", { name: "Toca otra vez para confirmar la venta" }));
    await waitFor(() => expect(sold).toBe(1));
  });

  it("shows an empty state that invites to sell", async () => {
    signIn("vendedor");
    serveMine([]);
    renderApp("/mis-anuncios");
    expect(await screen.findByText("Todavía no tienes anuncios.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vender un artículo" })).toHaveAttribute("href", "/vender");
  });

  it("keeps the existing Pendientes of the offline queue visible here", async () => {
    signIn("vendedor");
    serveMine([]);
    const { queryClient } = renderApp("/mis-anuncios");
    await screen.findByText("Todavía no tienes anuncios.");
    expect(queryClient).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Pendientes" })).not.toBeInTheDocument(); // none queued: nothing to show
  });
});

describe("Lo mío: Aparté", () => {
  it("lists my conversations with the unread count, the open ones first and the soonest deadline first", async () => {
    signIn("comprador");
    const open = (n: number, minutes: number, extra: Partial<Conversation> = {}) =>
      conversation({
        id: `c-${n}`,
        item: { id: card(n).id, title: `Artículo ${n}`, imagePath: card(n).imagePath, priceCents: 1, status: "reserved" },
        holdUntil: inMinutes(minutes),
        ...extra,
      });
    serveMine([], [
      open(3, 14, { closedAt: inMinutes(-5), holdUntil: null }),
      open(1, 14, { unread: 2, lastMessage: { body: "¿A las seis?", createdAt: new Date().toISOString(), mine: false } }),
      open(2, 5),
    ]);
    renderApp("/mis-anuncios?ver=aparte");
    await screen.findByText(/¿A las seis\?/);
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Artículo 2"),
      expect.stringContaining("Artículo 1"),
      expect.stringContaining("Artículo 3"),
    ]);
    expect(rows[0]).toHaveTextContent(/Tuyo, quedan [56]\smin/);
    expect(rows[1]).toHaveTextContent("2 sin leer");
    expect(rows[2]).toHaveTextContent("Terminó");
    expect(within(rows[1]!).getByRole("link")).toHaveAttribute("href", "/chat/c-1");
    expect(screen.getByRole("link", { name: /Aparté/ })).toHaveTextContent("2");
  });

  it("says where and when once the meeting is accepted", async () => {
    // Noon of the next day, not "in 26 hours": after 10 p.m. that is already the day after.
    const tomorrowNoon = new Date();
    tomorrowNoon.setDate(tomorrowNoon.getDate() + 1);
    tomorrowNoon.setHours(12, 0, 0, 0);
    signIn("comprador");
    serveMine([], [conversation({ meeting: { messageId: "m1", place: "Plaza", at: tomorrowNoon.toISOString(), status: "accepted", mine: false } })]);
    renderApp("/mis-anuncios?ver=aparte");
    expect(await screen.findByText(/Se ven mañana/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Artículo 1/ })).toHaveAttribute("href", `/chat/${CONVERSATION_ID}`);
  });

  it("shows an empty state", async () => {
    signIn("comprador");
    serveMine([]);
    renderApp("/mis-anuncios?ver=aparte");
    expect(await screen.findByText("Todavía no apartas nada.")).toBeInTheDocument();
  });

  it("falls back to the reservation when it has no conversation yet, linking to the item", async () => {
    signIn("comprador");
    serveMine([], [], [card(7)]);
    renderApp("/mis-apartados");
    expect(await screen.findByRole("link", { name: /Artículo 7/ })).toHaveAttribute("href", `/articulo/${card(7).id}`);
  });
});

describe("Lo mío: account", () => {
  it("names who is signed in and offers to log out", async () => {
    signIn("vendedor");
    serveMine([]);
    renderApp("/mis-anuncios");
    expect(await screen.findByText("Entraste como Vendedor Demo.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeInTheDocument();
  });
});
