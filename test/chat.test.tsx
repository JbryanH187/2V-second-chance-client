import { afterEach, describe, expect, it, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse, delay } from "msw";
import axe from "axe-core";
import { server } from "./server";
import { CONVERSATION_ID, conversation, detail, proposal, renderApp, signIn, text } from "./helpers";
import { setOnline } from "./online";
import { hasPhoto } from "../src/lib/image";
import type { Conversation, Meeting, Message } from "../src/api/types";

const URL_BASE = `/api/conversations/${CONVERSATION_ID}`;
const path = `/chat/${CONVERSATION_ID}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Post {
  /** The Idempotency-Key header of the request. */
  idem: string | null;
  body: unknown;
}

/** A fake conversation server: GET honours `after`, and records what was asked. */
function serve(initial: { conversation?: Partial<Conversation>; messages?: Message[]; meetings?: Meeting[] } = {}) {
  const state = {
    conversation: conversation(initial.conversation),
    messages: [...(initial.messages ?? [])],
    gets: [] as Array<string | null>,
    posts: [] as Post[],
    /** How each proposal stands; by default, what its own message says. */
    meetings: initial.meetings as Meeting[] | undefined,
  };
  server.use(
    http.get(`/api/items/${detail(1).id}`, () => HttpResponse.json(detail(1, { city: "Culiacán" }))),
    http.get(URL_BASE, ({ request }) => {
      const after = new URL(request.url).searchParams.get("after");
      state.gets.push(after);
      const start = after ? state.messages.findIndex((m) => m.id === after) + 1 : 0;
      return HttpResponse.json({ conversation: state.conversation, messages: state.messages.slice(start), meetings: state.meetings ?? state.messages.flatMap((m) => (m.meeting ? [state.conversation.meeting?.messageId === m.id ? state.conversation.meeting : m.meeting] : [])) });
    }),
  );
  return state;
}

afterEach(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
});

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

const FAKE_TIMERS = { shouldAdvanceTime: true, toFake: ["setInterval" as const, "clearInterval" as const, "Date" as const] };

describe("chat: reading", () => {
  it("opens the conversation with the item, the countdown and the messages (the seller in the serif voice)", async () => {
    signIn("comprador");
    serve({ messages: [text("Hola, ya te lo guardé. ¿Dónde y a qué hora te queda bien?"), text("Va", { mine: true })] });
    renderApp(path);
    expect(await screen.findByRole("heading", { level: 1, name: "Artículo 1" })).toBeInTheDocument();
    const theirs = await screen.findByText("Hola, ya te lo guardé. ¿Dónde y a qué hora te queda bien?");
    expect(theirs).toHaveClass("them", "voz");
    expect(screen.getByText("Va")).toHaveClass("me");
    expect(document.querySelector(".strip .t")).toHaveTextContent(/^1[45]:\d\d$/);
    expect(screen.getByText(/Es tuyo por/)).toBeInTheDocument();
  });

  it("is not reachable by someone else: 404 reads as a missing conversation", async () => {
    signIn("comprador");
    server.use(http.get(URL_BASE, () => HttpResponse.json({ error: "not_found" }, { status: 404 })));
    renderApp(path);
    expect(await screen.findByRole("heading", { level: 1, name: "Esta conversación no existe" })).toBeInTheDocument();
  });

  it("polls every 4 s asking only for what is after the last message", async () => {
    signIn("comprador");
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      const s = serve({ messages: [text("Uno"), text("Dos")] });
      renderApp(path);
      await screen.findByText("Dos");
      expect(s.gets).toEqual([null]);
      const last = s.messages.at(-1)!.id;

      s.messages.push(text("Tres, llegó después"));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_100);
      });
      expect(await screen.findByText("Tres, llegó después")).toBeInTheDocument();
      expect(s.gets).toEqual([null, last]);
      expect(screen.getAllByText("Uno")).toHaveLength(1); // incremental: nothing is duplicated
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops polling while the tab is hidden and when offline, and resumes when it is back", async () => {
    signIn("comprador");
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      const s = serve({ messages: [text("Uno")] });
      renderApp(path);
      await screen.findByText("Uno");
      const base = s.gets.length;

      setVisibility("hidden");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(s.gets).toHaveLength(base);

      setVisibility("visible");
      await waitFor(() => expect(s.gets.length).toBeGreaterThan(base));
      const resumed = s.gets.length;

      setOnline(false);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(s.gets).toHaveLength(resumed);

      setOnline(true);
      await waitFor(() => expect(s.gets.length).toBeGreaterThan(resumed));
    } finally {
      vi.useRealTimers();
    }
  });

  it("never reads two at once", async () => {
    signIn("comprador");
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      let inFlight = 0;
      let overlap = 0;
      server.use(
        http.get(URL_BASE, async () => {
          inFlight++;
          overlap = Math.max(overlap, inFlight);
          await delay(6_000);
          inFlight--;
          return HttpResponse.json({ conversation: conversation(), messages: [] });
        }),
      );
      renderApp(path);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(13_000);
      });
      expect(overlap).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("chat: the read cursor and the order", () => {
  const listed = () => within(screen.getByRole("list", { name: "Mensajes" })).getAllByRole("listitem").map((li) => li.textContent);

  it("does not skip a message the other person stored before mine: the cursor follows only what a poll returned", async () => {
    signIn("comprador");
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      const s = serve({ messages: [text("Primero", { id: "8" })] });
      server.use(
        http.post(`${URL_BASE}/messages`, async ({ request }) => {
          const body = (await request.json()) as { body: string };
          const sent = text(body.body, { mine: true, id: "11" });
          s.messages.push(sent);
          return HttpResponse.json(sent, { status: 201 });
        }),
      );
      const user = userEvent.setup();
      renderApp(path);
      await screen.findByText("Primero");

      // The other person's message 10 is stored; before the next poll I send mine and get 11.
      s.messages.push(text("Se me adelantó", { id: "10" }));
      await user.type(screen.getByLabelText("Mensaje"), "Mía{Enter}");
      await waitFor(() => expect(screen.getByText("Mía", { selector: "li" })).not.toHaveClass("sending"));
      expect(screen.queryByText("Se me adelantó")).not.toBeInTheDocument(); // no poll has run yet

      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_100);
      });
      expect(await screen.findByText("Se me adelantó")).toBeInTheDocument();
      expect(s.gets).toEqual([null, "8"]); // after the last POLLED id, not after my 11
      expect(listed()).toEqual(["Primero", "Se me adelantó", "Mía"]);
      expect(screen.getAllByText("Mía", { selector: "li" })).toHaveLength(1); // the poll brought mine again: still one copy
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the cursor where it was when a poll brings nothing new", async () => {
    signIn("comprador");
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      const s = serve({ messages: [text("Uno", { id: "3" })] });
      renderApp(path);
      await screen.findByText("Uno");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(8_300);
      });
      expect(s.gets).toEqual([null, "3", "3"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('orders by numeric id ("9" before "10"), not by timestamp or as text', async () => {
    signIn("comprador");
    serve({
      messages: [
        text("Nueve", { id: "9", createdAt: "2026-01-01T12:00:05.000Z" }),
        text("Diez", { id: "10", createdAt: "2026-01-01T12:00:01.000Z" }), // an earlier clock reading, a later id
      ],
    });
    renderApp(path);
    await screen.findByText("Diez");
    expect(listed()).toEqual(["Nueve", "Diez"]);
  });

  it("shows a proposal I made as accepted, with the Maps link, when the OTHER person accepts it (the old message does not come again)", async () => {
    signIn("comprador");
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      const hello = text("Hola");
      const mine = proposal({ mine: true, place: "Café Central" });
      const s = serve({ messages: [hello, mine] });
      renderApp(path);
      expect(await screen.findByText("Esperando respuesta")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "Abrir en Maps" })).not.toBeInTheDocument();

      // Only the conversation changes: `after` does not bring the old message back with its new status.
      s.conversation = {
        ...s.conversation,
        meeting: { ...mine.meeting!, status: "accepted" },
        holdUntil: new Date(Date.now() + 27 * 3600_000).toISOString(),
      };
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4_100);
      });
      const maps = await screen.findByRole("link", { name: "Abrir en Maps" });
      expect(s.gets.at(-1)).toBe(mine.id);
      expect(screen.queryByText("Esperando respuesta")).not.toBeInTheDocument();
      expect(screen.getByText(/Se ven /)).toBeInTheDocument();
      await waitFor(() => expect(decodeURIComponent(screen.getByRole("link", { name: "Abrir en Maps" }).getAttribute("href")!)).toContain("Café Central, Culiacán"));
      expect(maps).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("chat: sending", () => {
  it("sends optimistically with an Idempotency-Key, and keeps one copy when the server answers", async () => {
    signIn("comprador");
    const s = serve({ messages: [text("Hola")] });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.post(`${URL_BASE}/messages`, async ({ request }) => {
        const body = (await request.json()) as { body: string };
        s.posts.push({ idem: request.headers.get("idempotency-key"), body });
        await gate;
        const sent = text(body.body, { mine: true });
        s.messages.push(sent);
        return HttpResponse.json(sent, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    await screen.findByText("Hola");

    await user.type(screen.getByLabelText("Mensaje"), "¿Aceptas efectivo?{Enter}");
    const pending = await screen.findByText("¿Aceptas efectivo?", { selector: "li" });
    expect(pending).toHaveClass("sending"); // on screen before the server says anything
    expect(screen.getByLabelText("Mensaje")).toHaveValue("");
    await waitFor(() => expect(s.posts).toHaveLength(1));
    expect(s.posts[0]!.idem).toMatch(UUID);
    expect(s.posts[0]!.body).toEqual({ body: "¿Aceptas efectivo?" });

    release();
    await waitFor(() => expect(screen.getByText("¿Aceptas efectivo?", { selector: "li" })).not.toHaveClass("sending"));
    expect(screen.getAllByText("¿Aceptas efectivo?", { selector: "li" })).toHaveLength(1);
  });

  it("on failure keeps the message, offers to retry, and the retry sends the SAME Idempotency-Key", async () => {
    signIn("comprador");
    const s = serve();
    let attempts = 0;
    server.use(
      http.post(`${URL_BASE}/messages`, async ({ request }) => {
        attempts++;
        const body = (await request.json()) as { body: string };
        s.posts.push({ idem: request.headers.get("idempotency-key"), body });
        if (attempts === 1) return HttpResponse.json({ error: "boom" }, { status: 500 });
        const sent = text(body.body, { mine: true });
        s.messages.push(sent);
        return HttpResponse.json(sent, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    await user.type(await screen.findByLabelText("Mensaje"), "Hola{Enter}");

    const retry = await screen.findByRole("button", { name: "No se envió. Tocar para reintentar" });
    expect(screen.getByText("Hola", { selector: "li" })).toBeInTheDocument(); // not lost
    await user.click(retry);
    await waitFor(() => expect(screen.queryByRole("button", { name: /reintentar/ })).not.toBeInTheDocument());
    expect(s.posts).toHaveLength(2);
    expect(s.posts[1]!.idem).toMatch(UUID);
    expect(s.posts[1]!.idem).toBe(s.posts[0]!.idem);
    expect(screen.getAllByText("Hola", { selector: "li" })).toHaveLength(1);
  });

  it("the quick questions send a message", async () => {
    signIn("comprador");
    const s = serve();
    server.use(
      http.post(`${URL_BASE}/messages`, async ({ request }) => {
        const body = (await request.json()) as { body: string };
        s.posts.push({ idem: request.headers.get("idempotency-key"), body });
        return HttpResponse.json(text(body.body, { mine: true }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    await user.click(await screen.findByRole("button", { name: "¿Me mandas otra foto?" }));
    await waitFor(() => expect(s.posts[0]?.body).toEqual({ body: "¿Me mandas otra foto?" }));
  });
});

describe("chat: place and time", () => {
  it("proposes with a quick time, sending an Idempotency-Key and an ISO instant in the future", async () => {
    signIn("comprador");
    const s = serve();
    server.use(
      http.post(`${URL_BASE}/meetings`, async ({ request }) => {
        const body = (await request.json()) as { place: string; at: string };
        s.posts.push({ idem: request.headers.get("idempotency-key"), body });
        const sent = proposal({ mine: true, place: body.place, at: body.at });
        s.messages.push(sent);
        return HttpResponse.json(sent, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    await user.click(await screen.findByRole("button", { name: "Proponer lugar y hora" }));
    const sheet = await screen.findByRole("dialog", { name: "¿Dónde y cuándo?" });
    await user.type(within(sheet).getByLabelText(/Lugar público/), "Plaza Fiesta");
    const choices = within(sheet).getAllByRole("radio");
    expect(choices.length).toBeGreaterThanOrEqual(2); // quick times (fewer late in the day) and "Otro día u hora"
    await user.click(choices[choices.length - 2]!);
    await user.click(within(sheet).getByRole("button", { name: "Proponer" }));

    await waitFor(() => expect(s.posts).toHaveLength(1));
    const body = s.posts[0]!.body as { place: string; at: string };
    expect(body.place).toBe("Plaza Fiesta");
    expect(Date.parse(body.at)).toBeGreaterThan(Date.now());
    expect(s.posts[0]!.idem).toMatch(UUID);
    expect(await screen.findByText("Esperando respuesta")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir en Maps" })).not.toBeInTheDocument(); // not accepted yet
  });

  it("offers a native date and time input for another day", async () => {
    signIn("comprador");
    serve();
    const user = userEvent.setup();
    renderApp(path);
    await user.click(await screen.findByRole("button", { name: "Proponer lugar y hora" }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("radio", { name: "Otro día u hora" }));
    const input = within(sheet).getByLabelText("Fecha y hora");
    expect(input).toHaveAttribute("type", "datetime-local");
    expect(input).toHaveAttribute("min");
    expect(input).toHaveAttribute("max");
  });

  it("refuses a too-short place without calling the API", async () => {
    signIn("comprador");
    const s = serve();
    server.use(
      http.post(`${URL_BASE}/meetings`, () => {
        s.posts.push({ idem: null, body: null });
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    await user.click(await screen.findByRole("button", { name: "Proponer lugar y hora" }));
    const sheet = await screen.findByRole("dialog");
    await user.type(within(sheet).getByLabelText(/Lugar público/), "ab");
    await user.click(within(sheet).getByRole("button", { name: "Proponer" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Escribe el lugar");
    expect(s.posts).toHaveLength(0);
  });

  it("when the OTHER person proposed: shows Aceptar and Proponer otro, and accepting reveals the Maps link", async () => {
    signIn("comprador");
    const theirs = proposal({ mine: false, place: "Café Central" });
    const s = serve({ messages: [theirs] });
    let accepted = 0;
    server.use(
      http.post(`${URL_BASE}/meetings/${theirs.id}/accept`, () => {
        accepted++;
        const done = { ...theirs, meeting: { ...theirs.meeting!, status: "accepted" as const } };
        s.messages[0] = done;
        s.conversation = { ...s.conversation, meeting: done.meeting, holdUntil: new Date(Date.now() + 27 * 3600_000).toISOString() };
        return HttpResponse.json(done);
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    expect(await screen.findByText("Café Central")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir en Maps" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Proponer otro" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Aceptar" }));

    const maps = await screen.findByRole("link", { name: "Abrir en Maps" });
    expect(accepted).toBe(1);
    expect(maps).toHaveAttribute("href", expect.stringContaining("https://www.google.com/maps/search/?api=1&query="));
    await waitFor(() => expect(decodeURIComponent(screen.getByRole("link", { name: "Abrir en Maps" }).getAttribute("href")!)).toContain("Café Central, Culiacán"));
    expect(screen.queryByRole("button", { name: "Aceptar" })).not.toBeInTheDocument();
    expect(screen.getByText(/Se ven /)).toBeInTheDocument(); // the strip now says when
  });

  it("does not offer to accept your own proposal", async () => {
    signIn("comprador");
    serve({ messages: [proposal({ mine: true })] });
    renderApp(path);
    expect(await screen.findByText("Esperando respuesta")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Aceptar" })).not.toBeInTheDocument();
  });

  it("marks an older proposal as replaced once there is a newer one", async () => {
    signIn("comprador");
    const old = proposal({ mine: false, place: "Plaza vieja" });
    const newer = proposal({ mine: true, place: "Plaza nueva" });
    serve({ messages: [old, newer], meetings: [{ ...old.meeting!, status: "superseded" }, newer.meeting!] });
    renderApp(path);
    expect(await screen.findByText("Plaza nueva")).toBeInTheDocument();
    expect(screen.getByText("Propuesta reemplazada")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "Aceptar" })).toHaveLength(0);
  });

  it("says a proposal is no longer valid on 409 meeting_not_pending", async () => {
    signIn("comprador");
    const theirs = proposal({ mine: false });
    serve({ messages: [theirs] });
    server.use(http.post(`${URL_BASE}/meetings/${theirs.id}/accept`, () => HttpResponse.json({ error: "meeting_not_pending" }, { status: 409 })));
    const user = userEvent.setup();
    renderApp(path);
    await user.click(await screen.findByRole("button", { name: "Aceptar" }));
    expect(await screen.findByText("Esta propuesta ya no está vigente.")).toBeInTheDocument();
  });
});

describe("chat: closed", () => {
  it("can be read but not written: no form, no proposal, and says so", async () => {
    signIn("comprador");
    serve({ conversation: { closedAt: new Date().toISOString(), holdUntil: null }, messages: [text("Nos vemos")] });
    renderApp(path);
    expect(await screen.findByText("Nos vemos")).toBeInTheDocument();
    expect(screen.getByText("Esta conversación terminó. Ya no se pueden enviar mensajes.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Mensaje")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Proponer lugar y hora" })).not.toBeInTheDocument();
  });

  it("closes in front of you when the server answers 409 conversation_closed to a send", async () => {
    signIn("comprador");
    const s = serve({ messages: [text("Hola")] });
    server.use(
      http.post(`${URL_BASE}/messages`, () => {
        s.conversation = { ...s.conversation, closedAt: new Date().toISOString() };
        return HttpResponse.json({ error: "conversation_closed" }, { status: 409 });
      }),
    );
    const user = userEvent.setup();
    renderApp(path);
    await user.type(await screen.findByLabelText("Mensaje"), "¿Sigue?{Enter}");
    expect(await screen.findByText("Esta conversación terminó. Ya no se pueden enviar mensajes.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /reintentar/ })).not.toBeInTheDocument();
  });
});

describe("chat: nothing private reaches disk", () => {
  it("conversations and holds are never persisted", async () => {
    const { createPersistence } = await import("../src/offline/persistence");
    const { QueryClient, dehydrate } = await import("@tanstack/react-query");
    const client = new QueryClient();
    await client.prefetchQuery({ queryKey: ["me", "u-buyer", "conversations"], queryFn: () => ({ items: [conversation()] }) });
    await client.prefetchQuery({ queryKey: ["items", "detail", "abc", "u-buyer"], queryFn: () => ({ id: "abc", status: "published", conversationId: "c-1", holdUntil: new Date().toISOString() }) });
    await client.prefetchQuery({ queryKey: ["items", "detail", "abc", "u-seller"], queryFn: () => ({ id: "abc", status: "published", holdUntil: new Date().toISOString() }) });
    const persisted = dehydrate(client, createPersistence().cache.dehydrateOptions).queries;
    expect(persisted).toHaveLength(0);
  });

  it("holds the thread in memory only: nothing of it lands in IndexedDB or localStorage", async () => {
    signIn("comprador");
    serve({ messages: [text("Hola, esto es privado")] });
    const idb = await import("idb-keyval");
    renderApp(path);
    await screen.findByText("Hola, esto es privado");
    const stored = await idb.entries(idb.createStore("relevo-offline", "kv"));
    expect(JSON.stringify(stored)).not.toContain("privado");
    expect(JSON.stringify(Object.entries(localStorage))).not.toContain("privado");
  });
});

describe("chat: a11y", () => {
  it("has no axe violations and announces new messages politely", async () => {
    signIn("comprador");
    serve({ messages: [text("Hola"), proposal({ mine: false })] });
    renderApp(path);
    await screen.findByText("Hola");
    expect(document.querySelector('[aria-live="polite"]')).toBe(screen.getByRole("list", { name: "Mensajes" }));
    const result = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });
});

describe("chat: StrictMode (as main.tsx mounts it)", () => {
  it("reads at once, not 4 s later, even though StrictMode mounts the effects twice", async () => {
    signIn("comprador");
    serve({ messages: [text("Hola desde StrictMode")] });
    const { StrictMode } = await import("react");
    const { render } = await import("@testing-library/react");
    const { QueryClientProvider } = await import("@tanstack/react-query");
    const { createMemoryRouter, RouterProvider } = await import("react-router");
    const { routes } = await import("../src/app/routes");
    const { createQueryClient } = await import("../src/app/query-client");
    render(
      <StrictMode>
        <QueryClientProvider client={createQueryClient()}>
          <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
        </QueryClientProvider>
      </StrictMode>,
    );
    expect(await screen.findByText("Hola desde StrictMode", undefined, { timeout: 2_500 })).toBeInTheDocument();
  });
});

describe("chat: the seller's side", () => {
  it("does not offer the buyer's quick questions to the seller", async () => {
    signIn("vendedor");
    serve({ conversation: { role: "seller" } });
    renderApp(path);
    expect(await screen.findByRole("button", { name: "Proponer lugar y hora" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "¿Aceptas efectivo?" })).not.toBeInTheDocument();
  });
});

describe("chat: one conversation at a time", () => {
  it("starts clean when the route moves to another conversation", async () => {
    signIn("comprador");
    const other = "c0000000-0000-4000-8000-000000000002";
    const asked: Array<string | null> = [];
    serve({ messages: [text("De la primera", { id: "900" })] });
    server.use(
      http.get(`/api/conversations/${other}`, ({ request }) => {
        asked.push(new URL(request.url).searchParams.get("after"));
        return HttpResponse.json({ conversation: conversation({ id: other }), messages: [text("De la segunda", { id: "12" })], meetings: [] });
      }),
    );
    const { router } = renderApp(path);
    await screen.findByText("De la primera");
    await act(() => router.navigate(`/chat/${other}`));
    expect(await screen.findByText("De la segunda")).toBeInTheDocument();
    expect(screen.queryByText("De la primera")).not.toBeInTheDocument();
    expect(asked[0]).toBeNull();
  });

  it("keeps an accepted meeting accepted when a newer proposal arrives in the same read", async () => {
    signIn("comprador");
    const first = proposal({ mine: true, status: "proposed", place: "Plaza Uno" });
    const state = serve({ messages: [first], conversation: { meeting: first.meeting } });
    vi.useFakeTimers(FAKE_TIMERS);
    try {
      renderApp(path);
      await screen.findByText("Esperando respuesta");
      const accepted = { ...first.meeting!, status: "accepted" as const };
      const second = proposal({ mine: false, status: "proposed", place: "Plaza Dos" });
      state.messages.push(second);
      state.conversation = conversation({ meeting: accepted });
      state.meetings = [accepted, second.meeting!];
      await act(() => vi.advanceTimersByTimeAsync(4100));
      expect(await screen.findByText("Plaza Dos")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Maps/ })).toHaveAttribute("href", expect.stringContaining("Plaza%20Uno"));
      expect(screen.getByRole("button", { name: "Aceptar" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("pictures", () => {
  it("never renders a silhouette, however its path is spelled", () => {
    for (const p of ["placeholder/polo.svg", "items/../placeholder/shirt-long.svg?fill=%23ffffff", "./placeholder/polo.svg", "/placeholder/polo.svg", "items/%2e%2e/placeholder/polo.svg"]) {
      expect(hasPhoto(p), p).toBe(false);
    }
    for (const p of ["items/leica-q2-1-800.webp", "uploads/70e0266d-ac93-4866-af36-532e079cab65.webp"]) {
      expect(hasPhoto(p), p).toBe(true);
    }
  });
});
