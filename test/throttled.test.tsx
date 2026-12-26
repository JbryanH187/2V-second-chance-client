import { describe, expect, it, vi } from "vitest";
import { Blob as NodeBlob } from "node:buffer";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "./server";
import { CONVERSATION_ID, conversation, detail, proposal, renderApp, signIn, text } from "./helpers";
import { answer } from "./sell-helpers";
import { setOnline } from "./online";
import { readPersistedQueue, renderPersistedApp } from "./offline-helpers";
import { problems } from "../src/offline/problems";

// jsdom has neither canvas nor object URLs: the resize is covered elsewhere, here it is a stand-in.
vi.mock("../src/lib/photo", async (original) => ({
  ...(await original<typeof import("../src/lib/photo")>()),
  preparePhoto: vi.fn(async () => new NodeBlob([new Uint8Array(1024)], { type: "image/webp" }) as unknown as Blob),
}));
URL.createObjectURL = () => "blob:foto";
URL.revokeObjectURL = () => undefined;

// The API limits the pace of some requests (S5): a 429 {"error":"too_many_requests"} with Retry-After.
// The person must read what happened, in Spanish and in tú, and nothing they wrote may be lost.

const TOO_MANY = { error: "too_many_requests" };
const slowDown = (seconds = 30) => HttpResponse.json(TOO_MANY, { status: 429, headers: { "Retry-After": String(seconds) } });
const URL_BASE = `/api/conversations/${CONVERSATION_ID}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function serveChat() {
  server.use(
    http.get(`/api/items/${detail(1).id}`, () => HttpResponse.json(detail(1, { city: "Culiacán" }))),
    http.get(URL_BASE, () => HttpResponse.json({ conversation: conversation(), messages: [text("Hola")], meetings: [] })),
  );
}

describe("429 on login", () => {
  it("says to wait, in Spanish, with the time the server asked, and keeps the person on the form", async () => {
    server.use(http.post("/api/auth/login", () => slowDown(90)));
    const user = userEvent.setup();
    const { router } = renderApp("/entrar");
    await user.type(await screen.findByLabelText("Usuario"), "admin");
    await user.type(screen.getByLabelText("Contraseña"), "admin");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Hiciste demasiados intentos para entrar. Espera 2 minutos e inténtalo de nuevo.");
    expect(router.state.location.pathname).toBe("/entrar");
    expect(sessionStorage.getItem("relevo.session")).toBeNull();
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();
  });

  it("without Retry-After it still says something understandable", async () => {
    server.use(http.post("/api/auth/login", () => HttpResponse.json(TOO_MANY, { status: 429 })));
    const user = userEvent.setup();
    renderApp("/entrar");
    await user.type(await screen.findByLabelText("Usuario"), "admin");
    await user.type(screen.getByLabelText("Contraseña"), "admin");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Espera un momento e inténtalo de nuevo.");
  });
});

describe("429 on chat", () => {
  it("keeps the message, says why, and the retry sends the SAME Idempotency-Key", async () => {
    signIn("comprador");
    serveChat();
    const posts: Array<string | null> = [];
    server.use(
      http.post(`${URL_BASE}/messages`, async ({ request }) => {
        posts.push(request.headers.get("idempotency-key"));
        if (posts.length === 1) return slowDown(5);
        return HttpResponse.json(text("Hola otra vez", { mine: true }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/chat/${CONVERSATION_ID}`);
    await user.type(await screen.findByLabelText("Mensaje"), "Hola otra vez{Enter}");

    const retry = await screen.findByRole("button", { name: "No se envió. Tocar para reintentar" });
    expect(screen.getByText("Hola otra vez", { selector: "li" })).toBeInTheDocument();
    expect(screen.getByText(/Mandaste muchos mensajes seguidos\. Espera 5 segundos y toca para reintentar\./)).toBeInTheDocument();

    await user.click(retry);
    await waitFor(() => expect(screen.queryByRole("button", { name: /reintentar/ })).not.toBeInTheDocument());
    expect(posts).toHaveLength(2);
    expect(posts[0]).toMatch(UUID);
    expect(posts[1]).toBe(posts[0]);
    expect(screen.queryByText(/Mandaste muchos mensajes/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Hola otra vez", { selector: "li" })).toHaveLength(1);
  });
});

describe("429 on a meeting proposal", () => {
  it("tells the person to wait, keeps the sheet and the same Idempotency-Key on the next try", async () => {
    signIn("comprador");
    serveChat();
    const keys: Array<string | null> = [];
    server.use(
      http.post(`${URL_BASE}/meetings`, async ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        if (keys.length === 1) return slowDown(45);
        const body = (await request.json()) as { place: string; at: string };
        return HttpResponse.json(proposal({ mine: true, place: body.place, at: body.at }), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderApp(`/chat/${CONVERSATION_ID}`);
    await user.click(await screen.findByRole("button", { name: "Proponer lugar y hora" }));
    const sheet = await screen.findByRole("dialog", { name: "¿Dónde y cuándo?" });
    await user.type(within(sheet).getByLabelText(/Lugar público/), "Plaza Fiesta");
    const choices = within(sheet).getAllByRole("radio");
    await user.click(choices[choices.length - 2]!);
    await user.click(within(sheet).getByRole("button", { name: "Proponer" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Hiciste muchas propuestas seguidas. Espera 45 segundos e inténtalo de nuevo.");
    expect(within(sheet).getByLabelText(/Lugar público/)).toHaveValue("Plaza Fiesta");

    await user.click(within(sheet).getByRole("button", { name: "Proponer" }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).toBe(keys[0]);
  });
});

describe("429 when selling", () => {
  it("on Publicar: a banner in Spanish, the form stays, and the next try reuses the Idempotency-Key", async () => {
    signIn("vendedor");
    const keys: Array<string | null> = [];
    server.use(
      http.post("/api/items", ({ request }) => {
        keys.push(request.headers.get("idempotency-key"));
        return keys.length === 1 ? slowDown(60) : HttpResponse.json(detail(1), { status: 201 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/vender");
    await answer(user, { category: "phones", publish: true });

    expect(await screen.findByText("Estás publicando muy rápido. Espera 1 minuto e inténtalo de nuevo; tu anuncio no se pierde.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/vender");
    await user.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mis-anuncios"));
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
  });

  it("on the photo upload: says so and does not publish without it", async () => {
    signIn("vendedor");
    let created = 0;
    server.use(
      http.post("/api/uploads", () => slowDown(20)),
      http.post("/api/items", () => {
        created++;
        return HttpResponse.json(detail(1), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { router } = renderApp("/vender");
    await answer(user, { category: "phones", photo: new File([new Uint8Array(2048)], "foto.jpg", { type: "image/jpeg" }), publish: true });
    expect(await screen.findByText("Subiste muchas fotos seguidas. Espera 20 segundos e inténtalo de nuevo.")).toBeInTheDocument();
    expect(created).toBe(0);
    expect(router.state.location.pathname).toBe("/vender");
  });
});

describe("429 in the offline queue", () => {
  it("is 'retry later': the entry stays queued, is never reported as refused, and goes out by itself with the same key", async () => {
    signIn("vendedor");
    const posted: Array<string | null> = [];
    server.use(
      http.post("/api/items", ({ request }) => {
        posted.push(request.headers.get("idempotency-key"));
        return posted.length === 1 ? slowDown(1) : HttpResponse.json(detail(1, { title: "Camisa de lino azul" }), { status: 201 });
      }),
      http.get("/api/me/items", () => HttpResponse.json({ items: [], nextCursor: null })),
      http.get("/api/me/conversations", () => HttpResponse.json({ items: [] })),
    );
    const user = userEvent.setup();
    setOnline(false);
    const app = renderPersistedApp("/vender");
    await answer(user, { category: "phones", publish: true });
    expect(await screen.findByText("Guardado. Se enviará cuando vuelva la conexión.")).toBeInTheDocument();

    setOnline(true);
    await waitFor(() => expect(posted).toHaveLength(1));
    const row = (await screen.findByText("Camisa de lino azul")).closest("li")!;
    await waitFor(() => expect(within(row).getByText("En espera")).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "Pendientes con problema" })).not.toBeInTheDocument();
    expect(problems.get()).toHaveLength(0);
    expect(await readPersistedQueue(app.persistence)).toHaveLength(1);

    // No reconnect, no tab change: the wait Retry-After asked for is enough.
    await waitFor(() => expect(posted).toHaveLength(2), { timeout: 4000 });
    expect(posted[1]).toBe(posted[0]);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Pendientes" })).not.toBeInTheDocument());
    await sleep(100);
    expect(posted).toHaveLength(2);
  });
});
